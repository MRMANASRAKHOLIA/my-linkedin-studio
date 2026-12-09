import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        // Dashboard and API routes are account-private; only the public
        // landing and auth pages should be indexed.
        userAgent: "*",
        allow: "/",
        disallow: ["/dashboard", "/api/"],
      },
    ],
    sitemap: "https://my-linkedin-studio.vercel.app/sitemap.xml",
  };
}
