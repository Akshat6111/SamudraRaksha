/* The app frame: a slowly turning globe that flies to the late boat, then grows the drift cloud. */
(() => {
  /* the headline clock: the time now in India */
  const clock = document.querySelector("[data-now]");
  const showTime = () => (clock.textContent = new Date().toLocaleTimeString("en-GB",
    { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }));
  showTime();
  setInterval(showTime, 1000);
  document.querySelector("#sections").addEventListener("click", (event) => {
    if (event.target.closest("a")) event.currentTarget.hidePopover();
  });

  const { case: demo } = window.TIDE;
  const $ = (selector) => document.querySelector(selector);
  const Motion = window.Motion;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const END = 72;
  const START_AT = 48;
  const GLOBE_LAT = 8;
  const SPIN_FROM = 70;
  const SPIN_DEG_PER_S = 5;
  const SPIN_MS = 3000;
  const POINTS = 96;

  const stage = $(".stage");
  const host = $("[data-map]");
  const slider = $("[data-slider]");
  const playButton = $("[data-play]");
  const shown = { 50: true, 90: true };

  let map;
  let hour = 0;
  let flown = false;
  let play;
  let spin;
  let timer;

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

  const shapes = demo.frames.map((f) => ({ 50: smooth(f.ring50), 90: smooth(f.ring90) }));

  function shapeAt(level) {
    const lo = Math.floor(hour);
    const hi = Math.min(END, lo + 1);
    const t = hour - lo;
    return shapes[lo][level].map((p, i) => {
      const q = shapes[hi][level][i];
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    });
  }

  /* ---- panel ---- */
  function readout() {
    const h = Math.round(hour);
    const when = new Date(Date.UTC(2024, 10, 12, 17, 30) + h * 3600000);
    const stamp = when.toLocaleString("en-GB", {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
    });
    slider.value = h;
    slider.style.setProperty("--done", `${(hour / END) * 100}%`);
    slider.setAttribute("aria-valuetext", `${h} hours after the last fix, ${stamp}`);
    $("[data-hour]").textContent = `+${h} h`;
    $("[data-at]").textContent = stamp;
    $("[data-a50]").textContent = Math.round(demo.frames[h].area50).toLocaleString("en-US");
  }

  function setHour(value) {
    const before = hour;
    hour = value;
    readout();
    /* past 48 h the areas grow further, so the view follows them */
    if (flown && Math.max(before, value) > START_AT) map.jumpTo(boatCamera());
    beaching();
    map?.triggerRepaint();
  }

  function playIcon() {
    playButton.setAttribute("aria-label", play ? "Pause" : "Play");
    playButton.innerHTML = window.icon(play ? "pause" : "play");
  }

  function stopPlay() {
    play?.stop();
    play = undefined;
    playIcon();
  }

  function startPlay(to = END) {
    stopPlay();
    if (hour >= to) setHour(0);
    if (!Motion) return setHour(to);
    play = Motion.animate(hour, to, {
      duration: (to - hour) / 9,
      ease: [0.3, 0, 0.2, 1],
      onUpdate: setHour,
      onComplete: stopPlay,
    });
    playIcon();
  }

  /* ---- camera ---- */
  function globeZoom() {
    const radius = 0.42 * Math.min(host.clientWidth, host.clientHeight - 70);
    const away = 1.5 * host.clientHeight;
    const world = (radius * radius + radius * Math.hypot(radius, away)) / away;
    return Math.log2((world * 2 * Math.PI * Math.cos((GLOBE_LAT * Math.PI) / 180)) / 512);
  }

  /* Web Mercator, which the globe has turned into at this zoom */
  const mercX = (lon) => (lon + 180) / 360;
  const mercY = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

  /* fit both areas and the last fix into the part of the map above the timeline */
  function boatCamera() {
    const upTo = Math.max(START_AT, Math.ceil(hour));
    const narrow = host.clientWidth < 600;
    const points = shapes.slice(0, upTo + 1).flatMap((s) => [...s[50], ...s[90]]);
    points.push(demo.fix, ...(narrow ? [[82.2, 17.15]] : [[82.27, 16.95], [83.3, 17.75]]));
    const xs = points.map((p) => mercX(p[0]));
    const ys = points.map((p) => mercY(p[1]));
    const [west, east, north, south] =
      [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const side = narrow ? 30 : 60;
    const top = narrow ? 44 : 24;
    const bottom = $(".timeline").offsetTop - 18;
    const zoom = Math.log2(Math.min((host.clientWidth - 2 * side) / ((east - west) * 512),
      (bottom - top) / ((south - north) * 512)));
    const world = 512 * 2 ** zoom;
    const x = (west + east) / 2;
    const y = (north + south) / 2 - ((top + bottom) / 2 - host.clientHeight / 2) / world;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
    return { center: [x * 360 - 180, lat], zoom };
  }

  /* ---- where the 90% area reaches land ---- */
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
  const onLand = landTest(window.TIDE.land);
  const ashore = demo.frames.map((f) => f.ring90.flat().filter(onLand));
  /* small separate patches that reach land are drawn too, though other small patches are not */
  const patches = demo.frames.map((f) =>
    f.ring90.filter((loop) => loop.length < 40 && loop.filter(onLand).length >= 2));
  let beach;

  function beaching() {
    if (!map) return;
    const hits = ashore[Math.round(hour)];
    const on = flown && shown[90] && hits.length >= 2;
    if (on) {
      const at = [0, 1].map((d) => hits.reduce((sum, p) => sum + p[d], 0) / hits.length);
      beach ??= marker("mk-beach", "Possible beaching — check shoreline", at,
        { anchor: host.clientWidth < 600 ? "top-left" : "right", offset: [-24, 0] });
      beach.setLngLat(at);
    }
    if (beach) beach.getElement().style.display = on ? "" : "none";
  }

  function endIntro() {
    clearTimeout(timer);
    cancelAnimationFrame(spin);
    map.stop();
    flown = true;
    stage.classList.add("flat");
  }

  function intro() {
    let last;
    let lon = SPIN_FROM;
    const tick = (now) => {
      if (last) lon += (SPIN_DEG_PER_S * Math.min(now - last, 100)) / 1000;
      last = now;
      map.jumpTo({ center: [lon, GLOBE_LAT] });
      spin = requestAnimationFrame(tick);
    };
    spin = requestAnimationFrame(tick);
    timer = setTimeout(() => {
      endIntro();
      map.once("moveend", () => {
        labels(true);
        startPlay(START_AT);
      });
      const easing = Motion ? Motion.cubicBezier(0.45, 0, 0.15, 1) : (t) => t;
      map.flyTo({ ...boatCamera(), duration: 3600, curve: 1.3, easing });
    }, SPIN_MS);
  }

  /* ---- map ---- */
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

  function marker(className, text, lngLat, options = {}) {
    const node = document.createElement("div");
    node.className = className;
    node.textContent = text;
    return new maplibregl.Marker({ element: node, opacityWhenCovered: "0", ...options })
      .setLngLat(lngLat)
      .addTo(map);
  }

  let placed = false;
  function labels(on) {
    if (!on || placed) return;
    placed = true;
    const narrow = host.clientWidth < 600;
    const nodes = [
      marker("mk town west", "Kakinada", [82.2654, 16.951], { anchor: "right", offset: [3, 0] }),
      ...(narrow ? [] : [marker("mk town west", "Visakhapatnam", [83.2916, 17.7156], { anchor: "right", offset: [3, 0] })]),
      marker("mk region", "Andhra Pradesh", narrow ? [82.3, 17.45] : [81.2, 17.3]),
      marker("mk water", "Bay of Bengal", narrow ? [82.4, 15.95] : [84, 15.8]),
      marker("mk-boat", "", demo.fix),
      marker("mk-tag", "DEMO-007 · last fix 17:30", demo.fix, {
        anchor: narrow ? "top-right" : "left", offset: narrow ? [10, 12] : [14, 0],
      }),
    ].map((m) => m.getElement());
    window.KIT.tidy(map);
    map.on("moveend", () => window.KIT.tidy(map));
    if (Motion && !still) Motion.animate(nodes, { opacity: [0, 1] }, { duration: 0.6 });
  }

  /* one soft warm fill (50%) and one thin dashed outline (90%), drawn over the map */
  function cloud() {
    const canvas = document.createElement("canvas");
    canvas.className = "cloud";
    map.getCanvasContainer().appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const trace = (points) => {
      const mid = (i) => {
        const a = points[i % points.length];
        const b = points[(i + 1) % points.length];
        return [(a.x + b.x) / 2, (a.y + b.y) / 2];
      };
      ctx.beginPath();
      ctx.moveTo(...mid(0));
      for (let i = 1; i <= points.length; i++) {
        const p = points[i % points.length];
        ctx.quadraticCurveTo(p.x, p.y, ...mid(i));
      }
      ctx.closePath();
    };
    map.on("render", () => {
      const { clientWidth: w, clientHeight: h } = host;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!flown) return;

      const fix = map.project(demo.fix);
      /* the drift before the last fix */
      ctx.beginPath();
      demo.track.forEach((p, i) => {
        const at = map.project(p);
        if (i) ctx.lineTo(at.x, at.y);
        else ctx.moveTo(at.x, at.y);
      });
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.stroke();

      if (hour < 0.5) return;
      if (shown[50]) {
        const points = shapeAt(50).map((p) => map.project(p));
        const x = points.reduce((s, p) => s + p.x, 0) / points.length;
        const y = points.reduce((s, p) => s + p.y, 0) / points.length;
        const r = Math.max(...points.map((p) => Math.hypot(p.x - x, p.y - y)));
        const warm = ctx.createRadialGradient(x, y, 0, x, y, r);
        warm.addColorStop(0, "rgba(206,44,6,1)");
        warm.addColorStop(0.5, "rgba(247,104,28,0.96)");
        warm.addColorStop(1, "rgba(255,200,112,0.9)");
        trace(points);
        ctx.fillStyle = warm;
        ctx.fill();
      }
      /* dotted path the middle of the cloud has followed */
      const middle = (ring) => [0, 1].map((d) => ring.reduce((s, p) => s + p[d], 0) / ring.length);
      const path = [demo.fix, ...shapes.slice(1, Math.floor(hour) + 1).map((s) => middle(s[50])),
        middle(shapeAt(50))].map((p) => map.project(p));
      ctx.beginPath();
      path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.setLineDash([0.1, 6]);
      ctx.stroke();
      ctx.lineCap = "butt";

      if (shown[90]) {
        trace(shapeAt(90).map((p) => map.project(p)));
        ctx.strokeStyle = "#ffb784";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        for (const loop of patches[Math.round(hour)]) {
          trace(loop.map((p) => map.project(p)));
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(fix.x, fix.y, 2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  /* ---- wiring ---- */
  function controls() {
    playButton.disabled = slider.disabled = false;
    const takeOver = () => {
      if (flown) return;
      endIntro();
      map.jumpTo(boatCamera());
      labels(true);
    };
    playButton.addEventListener("click", () => {
      if (play) return stopPlay();
      takeOver();
      startPlay();
    });
    slider.addEventListener("input", () => {
      const value = Number(slider.value);
      takeOver();
      stopPlay();
      setHour(value);
    });
    document.querySelectorAll("[data-level]").forEach((button) =>
      button.addEventListener("click", () => {
        const on = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", on);
        shown[button.dataset.level] = on;
        map.triggerRepaint();
        beaching();
      }));
  }

  function start() {
    try {
      map = new maplibregl.Map({
        container: host,
        style: style(),
        center: [SPIN_FROM, GLOBE_LAT],
        zoom: globeZoom(),
        attributionControl: false,
        interactive: false,
      });
    } catch (error) {
      console.warn("map unavailable:", error.message);
      stage.classList.add("flat");
      host.insertAdjacentHTML("beforeend",
        '<p class="offline" role="status">Live map unavailable.</p>');
      setHour(START_AT);
      return;
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true,
      customAttribution: "Terrain Tiles (AWS Open Data)" }), "top-right");
    map.once("load", () => {
      document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      cloud();
      controls();
      if (still) {
        endIntro();
        map.jumpTo(boatCamera());
        labels(true);
        setHour(START_AT);
      } else {
        intro();
      }
      let seen = false;
      new IntersectionObserver(([entry]) => {
        seen ||= entry.isIntersecting;
        if (!seen || entry.isIntersecting || (flown && !play)) return;
        endIntro();
        map.jumpTo(boatCamera());
        labels(true);
        stopPlay();
        setHour(START_AT);
      }).observe(stage);
    });
    new ResizeObserver(() => {
      map.resize();
      if (flown && !map.isMoving()) map.jumpTo(boatCamera());
    }).observe(host);
  }

  $("[data-fix]").textContent = `${demo.fixLocal} · ${demo.homeKm} km from Kakinada`;
  window.drawIcons();
  playIcon();
  readout();
  window.HERO = { style, smooth };
  start();
})();
