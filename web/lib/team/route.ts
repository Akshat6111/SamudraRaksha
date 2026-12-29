// The suggested sweep: parallel lanes across the zone, along its longer side, as many as the
// team has time for, and never closer together than its sweep width.

import { corners, type LngLat } from "@/lib/map/geometry";

export type Effort = { speedKmh: number; hours: number; widthKm: number };

const MAX_LANES = 60;

export function sweepRoute(zone: LngLat[], { speedKmh, hours, widthKm }: Effort): LngLat[] {
  const [[west, south], [east, north]] = corners(zone);
  const across = (east - west) * 111.32 * Math.cos((((south + north) / 2) * Math.PI) / 180);
  const up = (north - south) * 110.57;
  const eastWest = across >= up;
  const [long, short] = eastWest ? [across, up] : [up, across];
  const wanted = Math.round((speedKmh * hours) / long);
  const lanes = Math.max(1, Math.min(MAX_LANES, Math.ceil(short / widthKm), wanted));
  return Array.from({ length: lanes }, (_, i) => {
    const at = (i + 0.5) / lanes;
    const ends: [LngLat, LngLat] = eastWest
      ? [
          [west, south + at * (north - south)],
          [east, south + at * (north - south)],
        ]
      : [
          [west + at * (east - west), south],
          [west + at * (east - west), north],
        ];
    return i % 2 ? ends.reverse() : ends;
  }).flat();
}
