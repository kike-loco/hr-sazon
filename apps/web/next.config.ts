import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

/** Empty in Vercel Development so `next dev` keeps TS route handlers (ficha, invite, …). */
const pythonApi = (process.env.PYTHON_API_URL || "").trim().replace(/\/$/, "");

const nextConfig: NextConfig = {
  transpilePackages: ["@sazon/screening"],
  serverExternalPackages: ["firebase-admin"],
  async rewrites() {
    const graphql = [
      { source: "/graphql", destination: "/api/graphql" },
      { source: "/graphql/subscribe", destination: "/api/graphql/subscribe" },
    ];
    if (!pythonApi) return graphql;
    return [
      ...graphql,
      // CV bytes live in Firebase Storage; Next owns upload/download even when FastAPI is on.
      { source: "/api/candidates/:id/cv", destination: "/api/candidates/:id/cv" },
      { source: "/api/candidates/:id/auto-sim", destination: "/api/candidates/:id/auto-sim" },
      { source: "/api/candidates/:id/in-app-message", destination: "/api/candidates/:id/in-app-message" },
      { source: "/api/candidates/:id/whatsapp", destination: "/api/candidates/:id/whatsapp" },
      { source: "/api/candidates", destination: `${pythonApi}/api/candidates` },
      { source: "/api/candidates/:path*", destination: `${pythonApi}/api/candidates/:path*` },
      { source: "/api/invite", destination: `${pythonApi}/api/invite` },
      { source: "/api/perfil", destination: `${pythonApi}/api/perfil` },
      { source: "/api/jobs", destination: `${pythonApi}/api/jobs` },
      { source: "/api/jobs/:path*", destination: `${pythonApi}/api/jobs/:path*` },
      { source: "/api/prefills", destination: `${pythonApi}/api/prefills` },
      { source: "/api/prefills/:path*", destination: `${pythonApi}/api/prefills/:path*` },
      { source: "/api/chat", destination: `${pythonApi}/api/chat` },
    ];
  },
  async redirects() {
    return [{ source: "/workflow", destination: "/graph", permanent: true }];
  },
};

export default withNextIntl(nextConfig);
