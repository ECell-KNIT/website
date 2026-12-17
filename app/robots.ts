import { origin } from "../lib/core";
export const dynamic = "force-dynamic";
export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/dashboard",
        "/signin",
        "/connect",
        "/newsletter",
        "/verify",
        "/download",
        "/healthz",
      ],
    },
    sitemap: origin() + "/sitemap.xml",
  };
}
