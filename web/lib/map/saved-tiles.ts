// Saves the parts of the two map files that cover one search zone, so the map can be drawn with
// no signal. The files are tens of megabytes; only the byte ranges a zone needs are kept.

import { FetchSource, PMTiles, type RangeResponse, type Source } from "pmtiles";

import { teamDb } from "@/lib/team/db";

import { corners, type LngLat } from "./geometry";

export type Ranges = {
  get: (key: string) => Promise<ArrayBuffer | undefined>;
  put: (key: string, data: ArrayBuffer) => Promise<void>;
  keys: () => Promise<string[]>;
  delete: (key: string) => Promise<void>;
};

export const savedRanges: Ranges = {
  get: async (key) => (await teamDb()).get("ranges", key),
  put: async (key, data) => void (await (await teamDb()).put("ranges", data, key)),
  keys: async () => (await (await teamDb()).getAllKeys("ranges")) as string[],
  delete: async (key) => (await teamDb()).delete("ranges", key),
};

/** The zooms a phone needs between the widest and closest view of a zone. */
export const SAVED_FILES = [
  { name: "coast-v1.pmtiles", from: 6, to: 9 },
  { name: "depth-v1.pmtiles", from: 6, to: 8 },
];

/** The widest the saved map may be zoomed out to. */
export const SAVED_MIN_ZOOM = 7;

/** Reads a saved piece if there is one, else the network; `keep` also saves what it reads. */
export class SavedSource implements Source {
  readonly used = new Map<string, number>();

  constructor(
    private url: string,
    private ranges: Ranges = savedRanges,
    private network: Source = new FetchSource(url),
    private keep = false,
  ) {}

  getKey = () => this.url;

  async getBytes(offset: number, length: number, signal?: AbortSignal): Promise<RangeResponse> {
    const key = `${this.url} ${offset} ${length}`;
    const saved = await this.ranges.get(key).catch(() => undefined);
    if (saved) {
      this.used.set(key, saved.byteLength);
      return { data: saved };
    }
    const got = await this.network.getBytes(offset, length, signal);
    if (this.keep) {
      await this.ranges.put(key, got.data);
      this.used.set(key, got.data.byteLength);
    }
    return got;
  }
}

/** The area saved around a zone, south-west and north-east. The map cannot be moved past it. */
export function savedBox(zone: LngLat[]): [LngLat, LngLat] {
  const [[west, south], [east, north]] = corners(zone);
  const margin = Math.max(0.6, east - west, north - south);
  return [
    [west - margin, south - margin],
    [east + margin, north + margin],
  ];
}

/** Every tile touching the box at this zoom, and one more all round. */
export function tilesIn([[west, south], [east, north]]: [LngLat, LngLat], zoom: number) {
  const side = 2 ** zoom;
  const within = (n: number) => Math.min(side - 1, Math.max(0, n));
  const x = (lon: number) => Math.floor(((lon + 180) / 360) * side);
  const y = (lat: number) =>
    Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * side);
  const tiles: [number, number][] = [];
  for (let i = within(x(west) - 1); i <= within(x(east) + 1); i++) {
    for (let j = within(y(north) - 1); j <= within(y(south) + 1); j++) tiles.push([i, j]);
  }
  return tiles;
}

/**
 * Saves the map for one box and returns its size in bytes. Pieces of an earlier zone are removed
 * only after everything new is in, so a failure leaves the old map whole.
 */
export async function saveMap(
  base: string,
  box: [LngLat, LngLat],
  ranges: Ranges = savedRanges,
  network: (url: string) => Source = (url) => new FetchSource(url),
): Promise<number> {
  const used = new Map<string, number>();
  for (const file of SAVED_FILES) {
    const url = `${base}/${file.name}`;
    const source = new SavedSource(url, ranges, network(url), true);
    // a reader of its own: one that has read the index before would not ask for it again
    const archive = new PMTiles(source);
    for (let zoom = file.from; zoom <= file.to; zoom++) {
      const waiting = tilesIn(box, zoom);
      const next = async () => {
        for (let tile = waiting.pop(); tile; tile = waiting.pop()) {
          await archive.getZxy(zoom, ...tile);
        }
      };
      await Promise.all(Array.from({ length: 6 }, next));
    }
    source.used.forEach((size, key) => used.set(key, size));
  }
  for (const key of await ranges.keys()) if (!used.has(key)) await ranges.delete(key);
  return [...used.values()].reduce((sum, size) => sum + size, 0);
}
