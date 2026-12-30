"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, Map as MapLibreMap, Marker, PositionAnchor } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { AREA } from "@/lib/map/colours";
import { addDriftCanvas, type DriftView } from "@/lib/map/drift-layer";
import { fit, type LngLat, type Padding } from "@/lib/map/geometry";
import { mapProtocol } from "@/lib/map/protocol";
import { seaStyle, tilesBase } from "@/lib/map/style";
import { whenMapWanted } from "@/lib/map/when-wanted";
import { mapWorkerUrl } from "@/lib/map/worker";

export type MapMarker = {
  /** the class in globals.css */
  kind: "town" | "region" | "water" | "boat" | "tag" | "beach" | "me";
  text?: string;
  at: LngLat;
  anchor?: PositionAnchor;
  offset?: [number, number];
};

type Props = {
  /** what the map shows, for people who cannot see it */
  label: string;
  unavailableLabel: string;
  /** the camera frames these points */
  points: LngLat[];
  padding?: Padding;
  markers?: MapMarker[];
  drift?: DriftView;
  /** a filled area, such as a chosen fishing ground */
  area?: LngLat[];
  /** where the person tapped the map */
  onTap?: (at: LngLat) => void;
  globe?: boolean;
  /** open on the turning globe and fly to the points; decided when the map is made */
  flyIn?: boolean;
  onArrive?: () => void;
  /**
   * Points of an area that may reach land. If two or more are on land, ``text`` is shown at the
   * one nearest to ``from``.
   */
  beach?: { points: LngLat[]; from: LngLat; text: string };
  interactive?: boolean;
  /** the map cannot be moved or zoomed past this: there is nothing saved beyond it */
  limit?: { bounds: [LngLat, LngLat]; minZoom: number };
  /** draw once, keep the picture, give up the graphics context */
  still?: boolean;
  /** on a phone, leave the map until the first touch or scroll; decided when the map is made */
  waitOnPhone?: boolean;
  /** the first picture is on screen; ``whole`` is false if any map tiles could not be had */
  onDrawn?: (whole: boolean) => void;
  className?: string;
};

/** the opening globe, as in design/final: where it starts, how long it turns, then flies */
const SPIN = { from: 70, lat: 8, zoom: 2, turnMs: 2500, degPerS: 5, flyMs: 3600 };
const NO_PADDING: Padding = { top: 40, bottom: 40, side: 40 };
let liveMaps = 0;
let protocolAdded = false;

async function loadMapLibre() {
  const [maplibre, protocol] = await Promise.all([import("maplibre-gl"), mapProtocol()]);
  if (!protocolAdded) {
    maplibre.setWorkerUrl(mapWorkerUrl());
    maplibre.addProtocol("pmtiles", protocol.tile);
    protocolAdded = true;
  }
  return maplibre;
}

const areaData = (ring?: LngLat[]): FeatureCollection => ({
  type: "FeatureCollection",
  features: ring
    ? [
        {
          type: "Feature",
          properties: {},
          geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] },
        },
      ]
    : [],
});

function addArea(map: MapLibreMap, ring?: LngLat[]) {
  map.addSource("area", { type: "geojson", data: areaData(ring) });
  map.addLayer({
    id: "area-fill",
    type: "fill",
    source: "area",
    paint: { "fill-color": AREA.fill, "fill-opacity": AREA.fillOpacity },
  });
  map.addLayer({
    id: "area-line",
    type: "line",
    source: "area",
    paint: { "line-color": AREA.line, "line-width": 2, "line-dasharray": [3, 2] },
  });
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Turn a drawn map into a plain picture: copy its canvas, keep labels and credit, remove it. */
function freeze(map: MapLibreMap, host: HTMLElement) {
  const source = map.getCanvas();
  const picture = document.createElement("canvas");
  picture.width = source.width;
  picture.height = source.height;
  picture.style.cssText = "display:block;width:100%;height:100%";
  picture.getContext("2d")?.drawImage(source, 0, 0);
  const above = [...map.getCanvasContainer().children].filter((node) => node !== source);
  const credit = host.querySelector(".maplibregl-control-container")?.cloneNode(true);
  if (credit instanceof HTMLElement) {
    // the copy has no listeners: give the credit its button back, and drop zoom for a picture
    const note = credit.querySelector(".maplibregl-ctrl-attrib");
    note?.querySelector("summary")?.addEventListener("click", (event) => {
      event.preventDefault();
      note.toggleAttribute("open", !note.classList.contains("maplibregl-compact-show"));
      note.classList.toggle("maplibregl-compact-show");
    });
  }
  map.remove();
  const holder = document.createElement("div");
  holder.className = "maplibregl-canvas-container";
  holder.style.cssText = "width:100%;height:100%";
  holder.append(picture, ...above);
  host.classList.add("maplibregl-map");
  host.append(holder, ...(credit ? [credit] : []));
}

/** The point of the area on land that is nearest to the sea side of it, or null. */
function ashore(
  map: MapLibreMap,
  host: Element,
  { points, from }: { points: LngLat[]; from: LngLat },
): LngLat | null {
  if (!map.getLayer("ocean") || !map.areTilesLoaded()) return null;
  const { clientWidth, clientHeight } = host;
  const onLand = points.filter((point) => {
    const at = map.project(point);
    // outside the picture there is nothing to ask about
    if (at.x < 0 || at.y < 0 || at.x > clientWidth || at.y > clientHeight) return false;
    return map.queryRenderedFeatures(at, { layers: ["ocean"] }).length === 0;
  });
  if (onLand.length < 2) return null;
  const far = (p: LngLat) => Math.hypot(p[0] - from[0], p[1] - from[1]);
  return onLand.reduce((best, p) => (far(p) < far(best) ? p : best));
}

/** A label cut by the edge of its map is hidden rather than shown in part. */
function tidy(host: HTMLElement) {
  const frame = host.getBoundingClientRect();
  host.querySelectorAll<HTMLElement>(".mk").forEach((label) => {
    const box = label.getBoundingClientRect();
    const whole =
      box.left >= frame.left &&
      box.right <= frame.right &&
      box.top >= frame.top &&
      box.bottom <= frame.bottom;
    label.style.visibility = whole ? "" : "hidden";
  });
}

/** The one map of the app. Keep one live map per page; make the others still. */
export function SeaMap({
  label,
  unavailableLabel,
  points,
  padding = NO_PADDING,
  markers,
  drift,
  area,
  onTap,
  globe = true,
  flyIn = false,
  onArrive,
  beach,
  interactive = true,
  limit,
  still = false,
  waitOnPhone = false,
  onDrawn,
  className,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<{ map: MapLibreMap; maplibre: typeof import("maplibre-gl") }>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // read by the map's own event handlers, which outlive a render
  const driftNow = useRef(drift);
  const areaNow = useRef(area);
  const tapNow = useRef(onTap);
  const first = useRef({ points, padding, onDrawn, onArrive, flyIn, limit, waitOnPhone });
  const arriving = useRef(false);
  const beachNow = useRef(beach);
  const beachMark = useRef<Marker>(null);
  // where the fly-in should land, if the points change while the globe is turning
  const latest = useRef({ points, padding });

  useEffect(() => {
    let gone = false;
    let map: MapLibreMap | undefined;
    const node = host.current;
    if (!node) return;

    async function start(node: HTMLDivElement) {
      // the library is downloaded when a map is first shown, which a weak signal can stop
      const maplibre = await loadMapLibre().catch((error) => {
        console.warn("map unavailable", error);
        return null;
      });
      if (gone) return;
      if (!maplibre) {
        setFailed(true);
        return;
      }
      try {
        map = new maplibre.Map({
          container: node,
          style: seaStyle(tilesBase(), globe && !still),
          ...(first.current.flyIn && !reducedMotion()
            ? { center: [SPIN.from, SPIN.lat] as LngLat, zoom: SPIN.zoom }
            : fit(
                { width: node.clientWidth, height: node.clientHeight },
                first.current.points,
                first.current.padding,
              )),
          maxZoom: 11,
          ...(first.current.limit && {
            maxBounds: first.current.limit.bounds,
            minZoom: first.current.limit.minZoom,
          }),
          interactive: interactive && !still,
          attributionControl: false,
          canvasContextAttributes: { preserveDrawingBuffer: still },
        });
      } catch (error) {
        console.warn("map unavailable", error);
        setFailed(true);
        return;
      }
      if (!still) {
        liveMaps += 1;
        if (liveMaps > 1 && process.env.NODE_ENV !== "production") {
          console.warn("more than one live map on this page; make the others still");
        }
        if (interactive) {
          map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        }
      }
      // top right, where no timeline or bottom sheet covers it; it opens folded to its button
      map.addControl(new maplibre.AttributionControl({ compact: true }), "top-right");
      map.once("load", () =>
        node.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"),
      );
      addDriftCanvas(map, () => driftNow.current);
      map.once("load", () => map && addArea(map, areaNow.current));
      map.on("click", (event) => tapNow.current?.([event.lngLat.lng, event.lngLat.lat]));
      map.on("moveend", () => tidy(node));
      let whole = true;
      map.on("error", (event) => {
        console.warn("map", event.error);
        whole = false;
      });
      live.current = { map, maplibre };
      setReady(true);
      if (first.current.flyIn && !reducedMotion()) flyHome(map, node);
      else first.current.onArrive?.();
      map.on("idle", () => map && markBeach(map, maplibre, node));
      map.once("idle", () => {
        tidy(node);
        node.dataset.drawn = "true";
        first.current.onDrawn?.(whole);
        if (still && map && !gone) {
          live.current = null;
          freeze(map, node);
          map = undefined;
        }
      });
    }
    let spin = 0;
    let takeOff: ReturnType<typeof setTimeout> | undefined;

    /** Turn the globe, then fly to the case. A touch on the map skips straight there. */
    function flyHome(map: MapLibreMap, node: HTMLDivElement) {
      arriving.current = true;
      let last = 0;
      let lon = SPIN.from;
      const turn = (time: number) => {
        if (last) lon += (SPIN.degPerS * Math.min(time - last, 100)) / 1000;
        last = time;
        map.jumpTo({ center: [lon, SPIN.lat] });
        spin = requestAnimationFrame(turn);
      };
      spin = requestAnimationFrame(turn);
      const camera = () =>
        fit(
          { width: node.clientWidth, height: node.clientHeight },
          latest.current.points,
          latest.current.padding,
        );
      const arrived = () => {
        if (!arriving.current) return;
        arriving.current = false;
        cancelAnimationFrame(spin);
        clearTimeout(takeOff);
        node.removeEventListener("pointerdown", skip);
        node.removeEventListener("wheel", skip);
        first.current.onArrive?.();
      };
      const skip = () => {
        map.stop();
        map.jumpTo(camera());
        arrived();
      };
      node.addEventListener("pointerdown", skip);
      node.addEventListener("wheel", skip);
      takeOff = setTimeout(() => {
        cancelAnimationFrame(spin);
        map.once("moveend", arrived);
        map.flyTo({ ...camera(), duration: SPIN.flyMs, curve: 1.3 });
      }, SPIN.turnMs);
    }

    function markBeach(map: MapLibreMap, maplibre: typeof import("maplibre-gl"), node: Element) {
      const wanted = beachNow.current;
      const hit = wanted && !arriving.current ? ashore(map, node, wanted) : null;
      if (!hit) {
        beachMark.current?.remove();
        beachMark.current = null;
        return;
      }
      if (!beachMark.current) {
        const element = document.createElement("div");
        element.className = "mk mk-beach";
        beachMark.current = new maplibre.Marker({ element, anchor: "top", offset: [0, 4] })
          .setLngLat(hit)
          .addTo(map);
      }
      beachMark.current.setLngLat(hit).getElement().textContent = wanted!.text;
    }

    const stopWaiting = first.current.waitOnPhone ? whenMapWanted(() => start(node)) : undefined;
    if (!stopWaiting) start(node);

    return () => {
      stopWaiting?.();
      cancelAnimationFrame(spin);
      clearTimeout(takeOff);
      arriving.current = false;
      beachMark.current = null;
      gone = true;
      if (map && !still) liveMaps -= 1;
      map?.remove();
      live.current = null;
      setReady(false);
      node.replaceChildren();
      delete node.dataset.drawn;
    };
  }, [globe, interactive, still]);

  useEffect(() => {
    latest.current = { points, padding };
  }, [points, padding]);

  useEffect(() => {
    driftNow.current = drift;
    live.current?.map.triggerRepaint();
  }, [drift]);

  useEffect(() => {
    tapNow.current = onTap;
  }, [onTap]);

  useEffect(() => {
    beachNow.current = beach;
    // a repaint ends in "idle", where the label is placed
    live.current?.map.triggerRepaint();
  }, [beach]);

  useEffect(() => {
    areaNow.current = area;
    live.current?.map.getSource<GeoJSONSource>("area")?.setData(areaData(area));
  }, [area]);

  // the camera moves when the points to show change, not on every render
  const framing = JSON.stringify([points, padding]);
  useEffect(() => {
    const current = live.current;
    const node = host.current;
    if (!current || !node || arriving.current) return;
    const [nextPoints, nextPadding] = JSON.parse(framing) as [LngLat[], Padding];
    const camera = fit(
      { width: node.clientWidth, height: node.clientHeight },
      nextPoints,
      nextPadding,
    );
    current.map.easeTo({ ...camera, duration: reducedMotion() ? 0 : 900 });
  }, [framing, ready]);

  // labels that stay are moved, not rebuilt, so nothing blinks while the drift plays
  const placed = useRef(new Map<string, Marker>());
  useEffect(() => {
    const current = live.current;
    if (!current) {
      placed.current.clear(); // the map that held them is gone
      return;
    }
    const gone = new Set(placed.current.keys());
    for (const spec of markers ?? []) {
      const key = JSON.stringify([spec.kind, spec.text, spec.anchor, spec.offset]);
      gone.delete(key);
      const existing = placed.current.get(key);
      if (existing) {
        existing.setLngLat(spec.at);
        continue;
      }
      const element = document.createElement("div");
      element.className = `mk mk-${spec.kind}`;
      element.textContent = spec.text ?? "";
      const marker = new current.maplibre.Marker({
        element,
        anchor: spec.anchor,
        offset: spec.offset,
        opacityWhenCovered: "0",
      })
        .setLngLat(spec.at)
        .addTo(current.map);
      placed.current.set(key, marker);
    }
    gone.forEach((key) => {
      placed.current.get(key)?.remove();
      placed.current.delete(key);
    });
    if (host.current) tidy(host.current);
  }, [markers, ready]);

  return (
    <div className={cn("bg-sea relative", className)}>
      <div ref={host} role="region" aria-label={label} className="absolute! inset-0" />
      {failed && (
        <p role="status" className="text-grey absolute inset-x-6 top-2/5 text-center">
          {unavailableLabel}
        </p>
      )}
    </div>
  );
}
