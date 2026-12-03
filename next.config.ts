import type { NextConfig } from "next";

// Behind a reverse proxy or tunnel the app must see the public hostname (Host or
// X-Forwarded-Host). Next.js refuses form posts whose Origin does not match it
// ("Invalid Server Actions request"). See the Deployment page in the wiki.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pictures and logos are accepted up to MAX_UPLOAD_BYTES (10 MB) before they are re-encoded;
  // the form adds a little on top, so our own "too large" message is the one people see.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  // The dev-tools badge covers buttons at the bottom of the screen at phone width.
  devIndicators: false,
  // A calendar link's address contains its secret token: never write those requests to the log.
  logging: { incomingRequests: { ignore: [/^\/cal\//] } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
