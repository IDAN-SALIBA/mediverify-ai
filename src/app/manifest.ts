import type { MetadataRoute } from "next";

/** Web app manifest: lets users add MediVerify to their home screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MediVerify AI",
    short_name: "MediVerify",
    description: "Check your medicine for signs of being fake before you take it.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f6f8",
    theme_color: "#0b5cad",
    lang: "en-NG",
    categories: ["health", "medical", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
