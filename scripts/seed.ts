// Test data for development: a "Test Poster" user and a sample NYC sublet,
// so features like messaging can be tried without real users.
//
//   npm run seed                      create (or update) the test user + sample sublet
//   npm run seed -- --reply "Hi!"     reply AS the test poster in the newest conversation
//                                     about the sample sublet (watch it arrive live)
//   npm run seed -- --reset           delete the test user and everything they own
//
// Safe to run again: it finds the existing user and updates the same listing.
// Uses the SECRET key, so it only runs on your machine, never in the app.
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createAdminClient } from "@/lib/supabase/admin";
import { broadcastAreaChanged } from "@/lib/broadcast";

// ".test" is a reserved domain: this address can never reach a real inbox.
const TEST_EMAIL = "test-poster@apartmentinsider.test";
const TEST_NAME = "Test Poster (seed)";
// Fixed id, so re-running updates the same listing instead of adding copies.
const SAMPLE_LISTING_ID = "5eed0000-0000-4000-8000-000000000001";
const SAMPLE = {
  address: "200 W 15th St, New York, New York 10011, United States",
  city: "New York",
  state: "NY",
  zip: "10011",
  lat: 40.7392,
  lng: -73.9996,
};

const { values } = parseArgs({
  options: {
    reply: { type: "string" },
    reset: { type: "boolean", default: false },
  },
});

const admin = createAdminClient();

async function findTestUser() {
  // Small project: one page of users is plenty.
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(`listUsers: ${error.message}`);
  return data.users.find((u) => u.email === TEST_EMAIL) ?? null;
}

// The password is generated once and stored ONLY in .env.local (git-ignored),
// so you can log in as the test user if you want. It's never printed.
function testPassword() {
  if (process.env.SEED_TEST_PASSWORD) return process.env.SEED_TEST_PASSWORD;
  const pw = randomBytes(18).toString("base64url");
  appendFileSync(".env.local", `\n# Test user from npm run seed (${TEST_EMAIL}). Dev only.\nSEED_TEST_PASSWORD=${pw}\n`);
  console.log("Saved a new test password to .env.local (SEED_TEST_PASSWORD).");
  return pw;
}

async function seed() {
  let user = await findTestUser();
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: TEST_EMAIL,
      password: testPassword(),
      email_confirm: true, // no confirmation email: the address isn't real
      user_metadata: { full_name: TEST_NAME }, // the profile trigger copies this name
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    user = data.user;
    console.log(`Created test user ${TEST_EMAIL}`);
  } else {
    console.log(`Test user already exists: ${TEST_EMAIL}`);
  }

  const today = new Date();
  const from = new Date(today.getFullYear(), today.getMonth() + 1, 1); // first of next month
  const to = new Date(from.getFullYear(), from.getMonth() + 3, 0); // about 3 months later
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  const { error } = await admin.from("listings").upsert({
    id: SAMPLE_LISTING_ID,
    source: "user",
    owner_id: user.id,
    address: SAMPLE.address,
    city: SAMPLE.city,
    state: SAMPLE.state,
    zip: SAMPLE.zip,
    // lat/lng are generated from location by the database: never write them directly.
    location: `SRID=4326;POINT(${SAMPLE.lng} ${SAMPLE.lat})`,
    price_monthly: 2800,
    bedrooms: 1,
    bathrooms: 1,
    furnished: true,
    available_from: iso(from),
    available_to: iso(to),
    min_stay_months: 2,
    description:
      "SAMPLE LISTING (test data from npm run seed).\n\nFurnished 1BR in Chelsea, 5 min walk to the A/C/E at 14th St. " +
      "Laundry in building, roommate-free. Great for a summer internship.",
    landlord_approved_sublet: true,
    property_type: "Sublet",
    status: "active",
  });
  if (error) throw new Error(`listing upsert: ${error.message}`);
  console.log(`Sample sublet ready: http://localhost:3000/listings/${SAMPLE_LISTING_ID}`);

  await broadcastAreaChanged({ lat: SAMPLE.lat, lng: SAMPLE.lng, radiusM: 300 }); // open maps update
}

async function reply(text: string) {
  const user = await findTestUser();
  if (!user) throw new Error("No test user yet. Run: npm run seed");

  const { data: convo } = await admin
    .from("conversations")
    .select("id")
    .eq("listing_id", SAMPLE_LISTING_ID)
    .order("last_message_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!convo) throw new Error("Nobody has messaged the sample sublet yet. Open it and click 'Message the poster' first.");

  const { error } = await admin.from("messages").insert({ conversation_id: convo.id, sender_id: user.id, body: text });
  if (error) throw new Error(`reply: ${error.message}`);
  console.log(`Replied as ${TEST_NAME}: "${text}"`);
}

async function reset() {
  const user = await findTestUser();
  if (!user) return console.log("No test user to delete.");
  // Deleting the auth user cascades: profile -> their listings -> photos rows,
  // conversations, messages, read markers.
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) throw new Error(`deleteUser: ${error.message}`);
  console.log(`Deleted ${TEST_EMAIL} and everything they owned.`);
  await broadcastAreaChanged({ lat: SAMPLE.lat, lng: SAMPLE.lng, radiusM: 300 });
}

async function main() {
  if (values.reset) await reset();
  else if (values.reply) await reply(values.reply);
  else await seed();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
