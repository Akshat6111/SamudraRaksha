/** The map library's worker: the map asks for it, and a phone saving the map must keep it. */
export const mapWorkerUrl = () =>
  new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString();
