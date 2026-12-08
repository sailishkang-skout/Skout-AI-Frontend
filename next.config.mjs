import { createRequire } from "module";
/** @type {import('next').NextConfig} */
import { withSentryConfig } from "@sentry/nextjs";

const require = createRequire(import.meta.url);

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL ??
  (process.env.NODE_ENV === "production" ? "https://www.skoutai.io/app" : "http://localhost:3000/app");

const nextConfig = {
  output: process.platform === "win32" ? undefined : "standalone",
  reactStrictMode: true,
  basePath: "/app",
  // The app uses no next/image. Turning the optimiser off closes the /_next/image endpoint, where Next 14 has remote
  // code execution advisories (docs/security/next-14-advisories.md). Remove this only with a patched Next.
  images: { unoptimized: true },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  async redirects() {
    return [
      // Dev convenience only: with basePath="/app" configured, Next 404s on the bare root by
      // design — `basePath: false` here matches the literal "/" outside that basePath so
      // localhost:3000 alone lands on /app instead of a 404. Not applied in production, where
      // the root domain may be served by something other than this app.
      ...(process.env.NODE_ENV === "production"
        ? []
        : [{ source: "/", destination: "/app", basePath: false, permanent: false }]),
      // The app's own start page (/app). A redirect() in a page answers 200 and redirects in the browser, where
      // Next 14.2 crashes ("Rendered more hooks", React #310); the server answers here instead. Signed-in people
      // are sent on from the sign-in page.
      { source: "/", destination: process.env.E2E_AUTH_BYPASS === "true" ? "/dashboard" : "/sign-in", permanent: false },
      // Pages that moved. A query string is kept, so HubSpot's sign-in (?hubspot=…) still reports its result.
      { source: "/settings/crm", destination: "/settings/integrations?open=hubspot", permanent: false },
      { source: "/admin/competitive", destination: "/crm#win-loss", permanent: false },
      { source: "/settings", destination: "/settings/workspace", permanent: false },
      { source: "/settings/sending", destination: "/deliverability", permanent: false },
      { source: "/prospects", destination: "/prospects/search", permanent: false },
      // The email tools open in place on one page now.
      { source: "/intelligence/email/verify", destination: "/intelligence/email?tool=verify", permanent: false },
      { source: "/intelligence/email/discover", destination: "/intelligence/email?tool=find", permanent: false },
      { source: "/intelligence/email/patterns", destination: "/intelligence/email?tool=patterns", permanent: false },
    ];
  },
  async rewrites() {
    // Rewrites (not redirects) so /app/signin serves the sign-in page without a 307 — avoids a
    // proxy loop on www.skoutai.io when the marketing site maps /app/sign-in ↔ /app/signin in
    // Location.
    return [
      { source: "/signin", destination: "/sign-in" },
      { source: "/signin/:path*", destination: "/sign-in/:path*" },
      { source: "/login", destination: "/sign-in" },
      { source: "/login/:path*", destination: "/sign-in/:path*" },
    ];
  },
  env: {
    // Exposed to client so E2E can skip the sign-in + onboarding gates (see icp-enforcement.tsx).
    E2E_AUTH_BYPASS: process.env.E2E_AUTH_BYPASS ?? "",
    // Production behind the shared ALB uses relative /api/* (same origin, no CORS).
    NEXT_PUBLIC_API_URL:
      process.env.NEXT_PUBLIC_API_URL ??
      (process.env.NODE_ENV === "production" ? "" : "http://localhost:3001"),
    NEXT_PUBLIC_APP_URL: appUrl,
  },
  experimental: {
    // Fewer build workers on a machine short of memory (local only: NEXT_BUILD_CPUS=1 pnpm build).
    ...(process.env.NEXT_BUILD_CPUS ? { cpus: Number(process.env.NEXT_BUILD_CPUS) } : {}),
  },
  webpack: (config) => {
    // pnpm can fail to resolve Next.js internal flight loaders from the project root.
    const loaderDir = "next/dist/build/webpack/loaders";
    config.resolveLoader = {
      ...config.resolveLoader,
      alias: {
        ...(config.resolveLoader?.alias ?? {}),
        "next-flight-client-entry-loader": require.resolve(`${loaderDir}/next-flight-client-entry-loader`),
        "next-flight-action-entry-loader": require.resolve(`${loaderDir}/next-flight-action-entry-loader`),
        "next-flight-client-module-loader": require.resolve(`${loaderDir}/next-flight-client-module-loader`),
      },
    };
    return config;
  },
};

// Sentry's build plugin only matters for real builds; skipping it keeps dev compiles lighter.
export default process.env.NODE_ENV === "production"
  ? withSentryConfig(nextConfig, {
      silent: true,
      disableLogger: true,
    })
  : nextConfig;