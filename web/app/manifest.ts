import type { MetadataRoute } from "next";

/** What makes "Add to Home Screen" open the site as an app; iPhones only send push to that. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SamudraRaksha",
    short_name: "SamudraRaksha",
    description: "Find a late fishing boat: drift forecast and search plan.",
    start_url: "/home",
    display: "standalone",
    icons: [192, 512].map((size) => ({
      src: `/icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
  };
}
