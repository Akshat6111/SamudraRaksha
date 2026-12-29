import type { Protocol } from "pmtiles";

let loaded: Promise<Protocol> | undefined;

/** The one reader of the map files; a screen may give it its own source for a file. */
export function mapProtocol(): Promise<Protocol> {
  loaded ??= import("pmtiles").then(({ Protocol }) => new Protocol());
  return loaded;
}
