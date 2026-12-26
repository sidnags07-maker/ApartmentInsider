// Run a RentCast sync from the terminal.
//
// From a saved file (FREE, no API request):
//   npm run sync -- --file .data/rentcast_nyc.json --lat 40.7549 --lng=-73.9840 --radius 5
//
// Live from RentCast (costs 1 request per page):
//   npm run sync -- --lat 40.7549 --lng=-73.9840 --radius 5 --pages 1
//
// Use --lng=-73.98 (with "="): a bare negative number looks like a flag.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { syncArea } from "@/lib/rentcast/sync";
import { createAdminClient } from "@/lib/supabase/admin";
import type { RentCastListing } from "@/lib/rentcast/types";

const { values } = parseArgs({
  options: {
    file: { type: "string" },
    lat: { type: "string" },
    lng: { type: "string" },
    radius: { type: "string", default: "5" },
    pages: { type: "string", default: "1" },
  },
});

if (!values.lat || !values.lng) {
  console.error("Usage: npm run sync -- --lat <lat> --lng <lng> [--radius miles] [--pages n] [--file path]");
  process.exit(1);
}

const preloaded = values.file
  ? (JSON.parse(readFileSync(values.file, "utf8")) as RentCastListing[])
  : undefined;

async function main() {
  console.log(
    preloaded
      ? `Syncing ${preloaded.length} listings from ${values.file} (0 API requests)...`
      : `Fetching from RentCast (up to ${values.pages} request(s))...`
  );

  const result = await syncArea({
    lat: Number(values.lat),
    lng: Number(values.lng),
    radiusMiles: Number(values.radius),
    maxPages: Number(values.pages),
    preloaded,
    // Count manual requests in the same monthly budget the app uses (hard stop at the
    // plan's 50, so a manual sync can still run after the app's own limit of 40).
    beforeRequest: async () => {
      const { data, error } = await createAdminClient().rpc("claim_api_request", {
        p_provider: "rentcast",
        p_monthly_limit: 50,
      });
      if (error) throw new Error(`claim_api_request: ${error.message}`);
      if (!data) console.log("Monthly RentCast limit reached: not sending the request.");
      return Boolean(data);
    },
  });

  console.log(result);
  if (!result.complete) {
    console.log("Note: hit the page limit, so more listings exist. Stale-listing cleanup was skipped.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
