/* The map pieces the landing page's app window uses (app.js), shared with the control room. */
window.KIT = (() => {
  const POINTS = 96;
  /* ---- smooth shapes: the largest loop only, evenly resampled, then blurred along its length ---- */
  const area = (loop) =>
    loop.slice(1).reduce((sum, p, i) => sum + loop[i][0] * p[1] - p[0] * loop[i][1], 0) / 2;

  function smooth(loops) {
    let loop = loops.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a));
    if (area(loop) < 0) loop = [...loop].reverse();
    const along = [0];
    for (let i = 1; i < loop.length; i++) {
      along.push(along[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]));
    }
    const total = along.at(-1);
    let seg = 1;
    const even = Array.from({ length: POINTS }, (_, k) => {
      const s = (total * k) / POINTS;
      while (along[seg] < s) seg++;
      const t = (s - along[seg - 1]) / (along[seg] - along[seg - 1] || 1);
      return [0, 1].map((d) => loop[seg - 1][d] + (loop[seg][d] - loop[seg - 1][d]) * t);
    });
    const soft = even.map((_, k) => {
      const sum = [0, 0];
      let weight = 0;
      for (let j = -9; j <= 9; j++) {
        const w = Math.exp((-j * j) / 32);
        const p = even[(k + j + POINTS) % POINTS];
        sum[0] += p[0] * w;
        sum[1] += p[1] * w;
        weight += w;
      }
      return [sum[0] / weight, sum[1] / weight];
    });
    /* start every loop at its easternmost point so neighbouring hours blend point to point */
    const east = soft.reduce((best, p, i) => (p[0] > soft[best][0] ? i : best), 0);
    return [...soft.slice(east), ...soft.slice(0, east)];
  }

  const style = () => ({
    version: 8,
    projection: { type: "globe" },
    sky: { "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 5, 0] },
    sources: {
      osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      depth: { type: "raster-dem", encoding: "terrarium", tileSize: 256, maxzoom: 8,
        tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"] },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": "#f1ead9" } },
      /* sea by depth, in the blue-teals of the backdrop; anything above sea level is warm land */
      { id: "relief", type: "color-relief", source: "depth", paint: { "color-relief-color":
        ["interpolate", ["linear"], ["elevation"],
          -4000, "#0c2f55", -2800, "#104470", -1500, "#175c85", -600, "#1f7694",
          -150, "#3a95a3", -30, "#6fb8b6", -1, "#a5d6cc", 0.5, "#f1ead9", 600, "#e9dfc8",
          2000, "#ddd0b4"] } },
      { id: "coast", type: "line", source: "osm", "source-layer": "water",
        filter: ["==", ["get", "class"], "ocean"],
        paint: { "line-color": "#14566b", "line-width": 1.1 } },
    ],
  });


  const mercX = (lon) => (lon + 180) / 360;
  const mercY = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

  /* a camera that keeps every point inside the given margins */
  function fit(host, points, { top, bottom, side }) {
    const xs = points.map((p) => mercX(p[0]));
    const ys = points.map((p) => mercY(p[1]));
    const [west, east, north, south] =
      [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const height = host.clientHeight - top - bottom;
    const zoom = Math.min(9, Math.log2(Math.min((host.clientWidth - 2 * side) / ((east - west) * 512),
      height / ((south - north) * 512))));
    const world = 512 * 2 ** zoom;
    const y = (north + south) / 2 - (top + height / 2 - host.clientHeight / 2) / world;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
    return { center: [((west + east) / 2) * 360 - 180, lat], zoom };
  }

  /* is a point on land? Edges are sorted into thin latitude bands once, so each test reads only a
     few of them instead of the whole coastline */
  const landTest = (rings) => {
    const STEP = 0.05;
    const band = (lat) => Math.floor(lat / STEP);
    const sorted = rings.map((ring) => {
      const bands = new Map();
      ring.forEach((a, i) => {
        const b = ring[(i + ring.length - 1) % ring.length];
        for (let k = band(Math.min(a[1], b[1])); k <= band(Math.max(a[1], b[1])); k++) {
          if (!bands.has(k)) bands.set(k, []);
          bands.get(k).push([a, b]);
        }
      });
      return bands;
    });
    return (p) => sorted.some((bands) => {
      let inside = false;
      for (const [a, b] of bands.get(band(p[1])) || []) {
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) {
          inside = !inside;
        }
      }
      return inside;
    });
  };

  /* resolves once nothing has scrolled for a moment: starting a map mid-scroll drops frames */
  let scrolled = 0;
  addEventListener("scroll", () => (scrolled = performance.now()), { passive: true, capture: true });
  const calm = () => new Promise((done) => {
    const check = () => (performance.now() - scrolled > 160 ? done() : setTimeout(check, 80));
    check();
  });

  /* Turn a map made with preserveDrawingBuffer into a still picture and give up its graphics
     context. The basemap is copied to a plain canvas; the cloud canvas, labels and credit stay. */
  function freeze(map) {
    const host = map.getContainer();
    const source = map.getCanvas();
    const picture = document.createElement("canvas");
    picture.width = source.width;
    picture.height = source.height;
    picture.className = "maplibregl-canvas";
    picture.style.cssText = "display:block;width:100%;height:100%";
    picture.getContext("2d").drawImage(source, 0, 0);
    const above = [...map.getCanvasContainer().children].filter((n) => n !== source);
    const credit = host.querySelector(".maplibregl-control-container").cloneNode(true);
    const note = credit.querySelector(".maplibregl-ctrl-attrib");
    note?.classList.remove("maplibregl-compact-show");
    note?.removeAttribute("open");
    note?.querySelector("summary")?.addEventListener("click",
      () => note.classList.toggle("maplibregl-compact-show"));
    credit.querySelector(".maplibregl-ctrl-zoom-in")?.parentElement.remove(); // no map left to zoom
    map.remove();
    const holder = document.createElement("div");
    holder.className = "maplibregl-canvas-container";
    holder.style.cssText = "width:100%;height:100%";
    holder.append(picture, ...above);
    host.classList.add("maplibregl-map");
    host.append(holder, credit);
  }

  /* calls done once the map has finished drawing, or after 20 s when offline */
  function whenDrawn(map, done) {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      done();
    };
    const timeout = setTimeout(finish, 20000);
    map.once("idle", finish);
  }

  /* a place name cut by the edge of its map is hidden rather than shown in part */
  function tidy(map) {
    const frame = map.getContainer().getBoundingClientRect();
    map.getContainer().querySelectorAll(".maplibregl-marker.mk").forEach((n) => {
      const b = n.getBoundingClientRect();
      const whole = b.left >= frame.left && b.right <= frame.right && b.top >= frame.top &&
        b.bottom <= frame.bottom;
      n.style.visibility = whole ? "" : "hidden";
    });
  }

  /* a new map, or a message in its place when the library or WebGL is not there */
  function open(options) {
    try {
      return new maplibregl.Map(options);
    } catch (error) {
      console.warn("map unavailable:", error.message);
      options.container.innerHTML = '<p class="offline" role="status">Map unavailable.</p>';
      return null;
    }
  }

  return { style, smooth, fit, landTest, calm, freeze, whenDrawn, tidy, open, POINTS };
})();
