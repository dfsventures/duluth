/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["@anthropic-ai/sdk", "openai", "bcryptjs", "sharp"],
  // Part 51 (Q195): keep Next 14's 30-second reuse of visited pages on back/forward.
  experimental: { staleTimes: { dynamic: 30 } },
  // Molly does not use next/image (logos are PNGs served by /api/logo), so the image
  // optimiser stays off and no remote image hosts are configured.
  images: { unoptimized: true },
  // Part 40 (WS128.5): share pages and their APIs are never indexed and never leak a referrer. This
  // covers Investor Links too (invisible to recipients). Memo pages are also never cached.
  async headers() {
    const noindex = [
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ];
    return [
      // F177: no other site may frame Molly (clickjacking). X-Frame-Options is for older browsers.
      // The CSP rule skips routes that send their own CSP (memo share page: frame-ancestors 'none';
      // logo files: default-src 'none'; sandbox; the printable update page), so no response
      // carries two policies. nosniff: browsers keep to the declared content type.
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/((?!share/m/|api/logo/|api/updates/[^/]+/pdf).*)",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
      },
      { source: "/share/:path*", headers: noindex },
      { source: "/api/share/:path*", headers: noindex },
      { source: "/share/m/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
  async redirects() {
    return [
      // Domain migration: molly.dfslab.net -> molly.dfs.vc. Keeps every
      // already-sent LP/investor/founder link (share tokens, set-password
      // links, etc.) working — path and query string are preserved.
      {
        source: "/:path*",
        has: [{ type: "host", value: "molly.dfslab.net" }],
        destination: "https://molly.dfs.vc/:path*",
        permanent: true,
      },
    ];
  },
};

module.exports = nextConfig;
