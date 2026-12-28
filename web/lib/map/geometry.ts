// Shapes and camera maths, ported from design/final/map-kit.js and room.js.
// No imports: the demo data script runs this file directly with Node.

export type LngLat = [number, number];

/** Points kept in a smoothed loop. */
export const LOOP_POINTS = 96;

const signedArea = (loop: LngLat[]) =>
  loop.slice(1).reduce((sum, p, i) => sum + loop[i][0] * p[1] - p[0] * loop[i][1], 0) / 2;

/**
 * The largest loop only, evenly resampled, then blurred along its length. Every result starts at
 * its easternmost point, so the shapes of neighbouring hours blend point to point.
 */
export function smooth(loops: LngLat[][]): LngLat[] {
  let loop = loops.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
  if (signedArea(loop) < 0) loop = [...loop].reverse();
  const along = [0];
  for (let i = 1; i < loop.length; i++) {
    const step = Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]);
    along.push(along[i - 1] + step);
  }
  const total = along[along.length - 1];
  let segment = 1;
  const even = Array.from({ length: LOOP_POINTS }, (_, k): LngLat => {
    const s = (total * k) / LOOP_POINTS;
    while (along[segment] < s) segment++;
    const t = (s - along[segment - 1]) / (along[segment] - along[segment - 1] || 1);
    const from = loop[segment - 1];
    const to = loop[segment];
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  });
  const soft = even.map((_, k): LngLat => {
    let x = 0;
    let y = 0;
    let weight = 0;
    for (let j = -9; j <= 9; j++) {
      const w = Math.exp((-j * j) / 32);
      const p = even[(k + j + LOOP_POINTS) % LOOP_POINTS];
      x += p[0] * w;
      y += p[1] * w;
      weight += w;
    }
    return [x / weight, y / weight];
  });
  const east = soft.reduce((best, p, i) => (p[0] > soft[best][0] ? i : best), 0);
  return [...soft.slice(east), ...soft.slice(0, east)];
}

/** The shape part of the way between two smoothed loops. */
export function blend(from: LngLat[], to: LngLat[], t: number): LngLat[] {
  return from.map((p, i) => [p[0] + (to[i][0] - p[0]) * t, p[1] + (to[i][1] - p[1]) * t]);
}

export const middle = (ring: LngLat[]): LngLat => [
  ring.reduce((sum, p) => sum + p[0], 0) / ring.length,
  ring.reduce((sum, p) => sum + p[1], 0) / ring.length,
];

const mercatorX = (lon: number) => (lon + 180) / 360;
const mercatorY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

export type Padding = { top: number; bottom: number; side: number };

/** A camera that keeps every point inside the margins of a map this size. */
export function fit(
  size: { width: number; height: number },
  points: LngLat[],
  { top, bottom, side }: Padding,
  maxZoom = 9,
): { center: LngLat; zoom: number } {
  const xs = points.map((p) => mercatorX(p[0]));
  const ys = points.map((p) => mercatorY(p[1]));
  const west = Math.min(...xs);
  const east = Math.max(...xs);
  const north = Math.min(...ys);
  const south = Math.max(...ys);
  // a map that is not laid out yet, or margins larger than the map, must not give NaN
  const height = Math.max(1, size.height - top - bottom);
  const width = Math.max(1, size.width - 2 * side);
  const zoom = Math.min(
    maxZoom,
    Math.log2(Math.min(width / ((east - west) * 512), height / ((south - north) * 512))),
  );
  const world = 512 * 2 ** zoom;
  const y = (north + south) / 2 - (top + height / 2 - size.height / 2) / world;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
  return { center: [((west + east) / 2) * 360 - 180, lat], zoom };
}

/**
 * Is a point on land? Edges are sorted into thin latitude bands once, so each test reads a few of
 * them instead of the whole coastline.
 */
export function landTest(rings: LngLat[][]): (point: LngLat) => boolean {
  const STEP = 0.05;
  const band = (lat: number) => Math.floor(lat / STEP);
  const sorted = rings.map((ring) => {
    const bands = new Map<number, [LngLat, LngLat][]>();
    ring.forEach((a, i) => {
      const b = ring[(i + ring.length - 1) % ring.length];
      for (let k = band(Math.min(a[1], b[1])); k <= band(Math.max(a[1], b[1])); k++) {
        const edges = bands.get(k);
        if (edges) edges.push([a, b]);
        else bands.set(k, [[a, b]]);
      }
    });
    return bands;
  });
  return (p) =>
    sorted.some((bands) => {
      let inside = false;
      for (const [a, b] of bands.get(band(p[1])) ?? []) {
        const crosses = a[1] > p[1] !== b[1] > p[1];
        if (crosses && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) {
          inside = !inside;
        }
      }
      return inside;
    });
}

/** The point on the coast, among those the outline crosses, nearest to the part that is ashore. */
export function shore(
  loops: LngLat[][],
  hits: LngLat[],
  onLand: (point: LngLat) => boolean,
): LngLat {
  const centre = middle(hits);
  const crossings = loops.flatMap((loop) =>
    loop.flatMap((p, i) => {
      const q = loop[(i + 1) % loop.length];
      if (onLand(p) === onLand(q)) return [];
      let [sea, ground] = onLand(p) ? [q, p] : [p, q];
      for (let k = 0; k < 12; k++) {
        const half: LngLat = [(sea[0] + ground[0]) / 2, (sea[1] + ground[1]) / 2];
        if (onLand(half)) ground = half;
        else sea = half;
      }
      return [sea];
    }),
  );
  const far = (p: LngLat) => Math.hypot(p[0] - centre[0], p[1] - centre[1]);
  return crossings.sort((a, b) => far(a) - far(b))[0] ?? centre;
}
