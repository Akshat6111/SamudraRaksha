// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** Files that may name a colour by value: the token sheet and the map's canvas colours. */
const MAY_HOLD_HEX = ["app/globals.css", "lib/map/colours.ts"];

function files(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(join(ROOT, dir));
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(ROOT, path)).isDirectory() ? files(path) : [path];
  });
}

describe("design tokens", () => {
  it("has every colour of the approved mockups, with the same value", () => {
    const mockup = read("../design/final/style.css");
    const root = mockup.slice(mockup.indexOf(":root {"));
    const colours = [...root.slice(0, root.indexOf("\n}")).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)];
    expect(colours.length).toBeGreaterThan(80);
    const globals = read("app/globals.css");
    const missing = colours.filter(([, name, value]) => {
      return !globals.includes(`--color-${name}: ${value.trim()};`);
    });
    expect(missing.map(([, name]) => name)).toEqual([]);
  });

  it("names no raw colour anywhere else", () => {
    const raw = ["app", "components", "lib"]
      .flatMap(files)
      .filter((path) => /\.(tsx?|css)$/.test(path) && !MAY_HOLD_HEX.includes(path))
      .filter((path) => /#[0-9a-fA-F]{6}\b|\brgba?\(/.test(read(path)));
    expect(raw).toEqual([]);
  });
});
