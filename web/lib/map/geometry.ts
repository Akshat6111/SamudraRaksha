// Shapes and camera maths, ported from design/final/map-kit.js and room.js.
// No imports: the demo data script runs this file directly with Node.

export type LngLat = [number, number];

/** Points kept in a smoothed loop. */
export const LOOP_POINTS = 96;

const signedArea = (loop: LngLat[]) =>
  loop.reduce((sum, p, i) => {
    const q = loop[(i + 1) % loop.length]; // the closing edge too: smoothed loops are not repeated
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;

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
  // a wide blur: narrow hooks and spikes of the grid contour are rounded away
  const soft = even.map((_, k): LngLat => {
    let x = 0;
    let y = 0;
    let weight = 0;
    for (let j = -15; j <= 15; j++) {
      const w = Math.exp((-j * j) / 72);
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

/**
 * The same loop, started at the point that best matches `reference`, ignoring how far the two have
 * moved apart. Blending then pairs neighbouring parts of the two shapes; without this, point 1 can
 * be at opposite ends of them and the outline twists on the way.
 */
export function align(loop: LngLat[], reference: LngLat[]): LngLat[] {
  const from = middle(loop);
  const to = middle(reference);
  let best = 0;
  let least = Infinity;
  for (let shift = 0; shift < loop.length; shift++) {
    let cost = 0;
    for (let i = 0; i < loop.length; i++) {
      const p = loop[(i + shift) % loop.length];
      const q = reference[i];
      cost += (p[0] - from[0] - q[0] + to[0]) ** 2 + (p[1] - from[1] - q[1] + to[1]) ** 2;
    }
    if (cost < least) {
      least = cost;
      best = shift;
    }
  }
  return [...loop.slice(best), ...loop.slice(0, best)];
}

/**
 * Steady the outlines of consecutive hours: each shape becomes a weighted average of its
 * neighbours' shapes, so a hook or point that the grid makes for one hour does not come and go.
 * Each keeps its own centre, so nothing lags behind. The loops must already be aligned.
 */
export function steady(loops: LngLat[][], sigma: number): LngLat[][] {
  const centres = loops.map(middle);
  const reach = Math.ceil(2.5 * sigma);
  return loops.map((loop, hour) =>
    loop.map((_, i): LngLat => {
      let x = 0;
      let y = 0;
      let weight = 0;
      for (let j = Math.max(0, hour - reach); j <= Math.min(loops.length - 1, hour + reach); j++) {
        const w = Math.exp(-((j - hour) ** 2) / (2 * sigma * sigma));
        x += (loops[j][i][0] - centres[j][0]) * w;
        y += (loops[j][i][1] - centres[j][1]) * w;
        weight += w;
      }
      return [centres[hour][0] + x / weight, centres[hour][1] + y / weight];
    }),
  );
}

/**
 * Scale a smoothed loop about its centre until it covers as much as the largest of the loops it
 * came from: smoothing shrinks a shape, and the drawn area should match the km² shown beside it.
 */
export function sizedLike(loop: LngLat[], source: LngLat[][]): LngLat[] {
  const target = Math.max(...source.map((ring) => Math.abs(signedArea(ring))));
  const by = Math.sqrt(target / (Math.abs(signedArea(loop)) || 1));
  const [cx, cy] = middle(loop);
  return loop.map((p): LngLat => [cx + (p[0] - cx) * by, cy + (p[1] - cy) * by]);
}

/** Is the point inside this closed loop? */
export function inLoop(point: LngLat, loop: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [a, b] = [loop[i], loop[j]];
    if (a[1] > point[1] === b[1] > point[1]) continue;
    if (point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Every point of an anticlockwise loop moved `by` degrees outwards, at right angles to it. */
export function widen(loop: LngLat[], by: number): LngLat[] {
  const n = loop.length;
  return loop.map((p, i): LngLat => {
    const a = loop[(i + n - 4) % n];
    const b = loop[(i + 4) % n];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / length) * by, p[1] - ((b[0] - a[0]) / length) * by];
  });
}

/**
 * Blurring a curved shape pulls it inwards, which can leave part of the 50% area outside the 90%
 * one. Widen each 90% outline until it holds its 50% area. The amount changes gradually from hour
 * to hour and is never less than that hour needs: the 90% area only ever grows.
 */
export function contain(outers: LngLat[][], inners: LngLat[][], margin = 0.006): LngLat[][] {
  const needed = outers.map((outer, hour) => {
    let by = 0;
    while (by < 1 && !inners[hour].every((p) => inLoop(p, widen(outer, by)))) by += 0.002;
    return by + margin;
  });
  const window = (values: number[], i: number) => values.slice(Math.max(0, i - 4), i + 5);
  const highest = needed.map((_, i) => Math.max(...window(needed, i)));
  return outers.map((outer, i) => {
    const near = window(highest, i);
    return widen(outer, near.reduce((sum, v) => sum + v, 0) / near.length);
  });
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

/** Two opposite corners holding every point: all the camera needs. */
export function corners(points: LngLat[]): [LngLat, LngLat] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}
