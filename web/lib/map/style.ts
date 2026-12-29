import type { StyleSpecification } from "maplibre-gl";

import { MAP } from "./colours";

/** Where coast-v1.pmtiles and depth-v1.pmtiles are served from. */
export function tilesBase(): string {
  const override = process.env.NEXT_PUBLIC_TILES_URL;
  if (override) return new URL(override, window.location.origin).toString().replace(/\/$/, "");
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/map`;
}

/** The approved map: sea coloured by depth, warm land, a thin coast. No roads, no buildings. */
export function seaStyle(base: string, globe: boolean): StyleSpecification {
  return {
    version: 8,
    projection: { type: globe ? "globe" : "mercator" },
    sky: { "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 5, 0] },
    sources: {
      coast: {
        type: "vector",
        url: `pmtiles://${base}/coast-v1.pmtiles`,
        attribution:
          '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · ' +
          '<a href="https://protomaps.com">Protomaps</a>',
      },
      depth: {
        type: "raster-dem",
        url: `pmtiles://${base}/depth-v1.pmtiles`,
        encoding: "terrarium",
        tileSize: 256,
        attribution: '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>',
      },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": MAP.land } },
      {
        id: "relief",
        type: "color-relief",
        source: "depth",
        paint: {
          "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...MAP.relief.flat()],
        },
      },
      {
        // not drawn: it lets a screen ask whether a point is sea or land
        id: "ocean",
        type: "fill",
        source: "coast",
        "source-layer": "water",
        filter: ["==", ["get", "kind"], "ocean"],
        paint: { "fill-opacity": 0 },
      },
      {
        id: "coast",
        type: "line",
        source: "coast",
        "source-layer": "water",
        filter: ["==", ["get", "kind"], "ocean"],
        paint: { "line-color": MAP.coast, "line-width": 1.1 },
      },
    ],
  };
}
