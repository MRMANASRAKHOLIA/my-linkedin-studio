import type { MetadataRoute } from "next";

const BASE = "https://my-linkedin-studio.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: BASE, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/auth/login`, lastModified: now, changeFrequency: "yearly", priority: 0.6 },
    { url: `${BASE}/auth/signup`, lastModified: now, changeFrequency: "yearly", priority: 0.6 },
  ];
}
