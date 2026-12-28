import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

// Sent with every page. They tell the browser what other sites may do with ours.
const securityHeaders = [
  // No other site may show our pages inside a frame ("clickjacking": an invisible copy
  // of our site under a fake button). The second line is for older browsers.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  // Trust the file type we declare; don't guess (a fake "image" can't run as a script).
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites see only our domain, not the full URL (searches contain office addresses).
  // The domain must still be sent: Google checks it for the browser key.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // We never use these, so no script on our pages can ask for them.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  images: {
    // Only allow <Image> to load listing photos from OUR Supabase bucket, nothing else.
    remotePatterns: supabaseUrl
      ? [new URL(`${supabaseUrl}/storage/v1/object/public/listing-photos/**`)]
      : [],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
