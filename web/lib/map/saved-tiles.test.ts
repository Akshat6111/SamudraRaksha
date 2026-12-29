// @vitest-environment node
import type { Source } from "pmtiles";
import { describe, expect, it } from "vitest";

import { type Ranges, savedBox, SavedSource, tilesIn } from "./saved-tiles";

function memory() {
  const held = new Map<string, ArrayBuffer>();
  const ranges: Ranges = {
    get: async (key) => held.get(key),
    put: async (key, data) => void held.set(key, data),
    keys: async () => [...held.keys()],
    delete: async (key) => void held.delete(key),
  };
  return { held, ranges };
}

const network = (online: { yes: boolean }): Source => ({
  getKey: () => "map",
  getBytes: async (_, length) => {
    if (!online.yes) throw new TypeError("Failed to fetch");
    return { data: new ArrayBuffer(length), etag: "x" };
  },
});

describe("SavedSource", () => {
  it("answers from what was saved when there is no network", async () => {
    const { ranges } = memory();
    const online = { yes: true };
    await new SavedSource("map", ranges, network(online), true).getBytes(0, 8);
    online.yes = false;
    const reader = new SavedSource("map", ranges, network(online));
    expect((await reader.getBytes(0, 8)).data.byteLength).toBe(8);
    await expect(reader.getBytes(8, 8)).rejects.toThrow("Failed to fetch");
  });

  it("saves nothing while only reading", async () => {
    const { held, ranges } = memory();
    await new SavedSource("map", ranges, network({ yes: true })).getBytes(0, 8);
    expect(held.size).toBe(0);
  });
});

describe("the saved area", () => {
  const zone: [number, number][] = [
    [85, 15],
    [85.2, 15.2],
  ];

  it("holds the zone with room around it", () => {
    const [[west, south], [east, north]] = savedBox(zone);
    expect([west, south]).toEqual([84.4, 14.4]);
    expect(east).toBeCloseTo(85.8);
    expect(north).toBeCloseTo(15.8);
  });

  it("is a small number of tiles at the closest zoom", () => {
    const tiles = tilesIn(savedBox(zone), 9);
    expect(tiles.length).toBeGreaterThanOrEqual(9);
    expect(tiles.length).toBeLessThan(60);
  });
});
