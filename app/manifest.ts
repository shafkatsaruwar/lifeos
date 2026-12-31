import type { MetadataRoute } from "next";

/** Lets phones add LifeOS to the Home Screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "LifeOS",
    short_name: "LifeOS",
    description: "Plan your day, keep your tasks and notes, and protect your focus.",
    start_url: "/",
    display: "standalone",
    background_color: "#F3F9FA",
    theme_color: "#F3F9FA",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
