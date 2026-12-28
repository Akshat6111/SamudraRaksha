/* Everything below the first screen: results, the working mini screens and the buoy replay. */
(() => {
  const T = window.TIDE;
  const demo = T.case;
  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const set = (selector, value) => all(selector).forEach((n) => (n.textContent = value));
  const number = (n) => Math.round(n).toLocaleString("en-US");
  const percent = (v) => Math.round(100 * v);
  const moving = window.Motion && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lerp = (a, b, t) => a + (b - a) * t;

  set("[data-ai]", number(T.areas48.ai));
  set("[data-hero-area]", number(demo.frames[48].area50));
  const widest = Math.max(...Object.values(T.areas48));
  for (const [key, area] of Object.entries(T.areas48)) {
    $(`[data-bar=${key}] dd`).textContent = `${number(area)} km²`;
    $(`[data-bar=${key}] i`).style.width = `${(100 * area) / widest}%`;
  }

  /* the big number counts up the first time it is seen */
  const count = $("[data-count]");
  count.textContent = number(T.areas48.ai);
  if (window.Motion && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    count.textContent = "0";
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      window.Motion.animate(0, T.areas48.ai, { duration: 1.6, ease: [0.16, 1, 0.3, 1],
        onUpdate: (v) => (count.textContent = number(v)) });
    }, { threshold: 0.8 });
    seen.observe(count);
  }

  /* ---- the small maps: the hero's map style, with our shapes drawn on top ---- */
  const mercX = (lon) => (lon + 180) / 360;
  const mercY = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
  let queue = Promise.resolve(); // pictures are painted one at a time
  /* the hero goes first; the small maps wait until the page has loaded and settled */
  const loaded = new Promise((done) => addEventListener("load", () => setTimeout(done, 1200)));

  /* a short-lived map paints the basemap, which is copied to a plain canvas */
  const paintPicture = (tiles, view) => new Promise((done) => {
    const box = tiles.appendChild(document.createElement("div"));
    box.style.cssText = "position:absolute;inset:0;visibility:hidden";
    const style = { ...window.HERO.style(), projection: { type: "mercator" } };
    delete style.sky;
    let map;
    try {
      map = new maplibregl.Map({ container: box, style, center: view.center, zoom: view.zoom,
        interactive: false, attributionControl: false, fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true } });
    } catch (error) {
      console.warn("map unavailable:", error.message);
      box.remove();
      tiles.textContent = "Map unavailable.";
      return done(false);
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true,
      customAttribution: "Terrain Tiles (AWS Open Data)" }), "bottom-right");
    window.KIT.whenDrawn(map, () => {
      window.KIT.freeze(map);
      box.style.visibility = "";
      tiles.replaceChildren(box);
      done(true);
    });
  });

  function seaMap(selector, points, padding, render) {
    const host = $(selector);
    const tiles = host.appendChild(document.createElement("div"));
    tiles.className = "tiles";
    const svg = host.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
    const xs = points.map((p) => mercX(p[0]));
    const ys = points.map((p) => mercY(p[1]));
    const [west, east, north, south] =
      [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    /* the same Web Mercator fit a map would do, so the shapes need no live map */
    const view = () => {
      const zoom = Math.log2(Math.min((host.clientWidth - 2 * padding) / ((east - west) * 512),
        (host.clientHeight - 2 * padding) / ((south - north) * 512)));
      const x = (west + east) / 2;
      const y = (north + south) / 2;
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
      return { x, y, zoom, center: [x * 360 - 180, lat] };
    };
    const draw = () => {
      const { clientWidth: w, clientHeight: h } = host;
      const { x, y, zoom } = view();
      const world = 512 * 2 ** zoom;
      const at = ([lon, lat]) => [w / 2 + (mercX(lon) - x) * world, h / 2 + (mercY(lat) - y) * world];
      const d = (line, close) =>
        "M" + line.map((p) => at(p).map((v) => v.toFixed(1)).join(" ")).join("L") + (close ? "Z" : "");
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.innerHTML = render({ at, d, w, h, taken: [] });
    };
    let painted = "";
    let wait;
    const picture = () => {
      queue = queue.then(async () => {
        await loaded;
        await window.KIT.calm();
        const size = `${host.clientWidth}x${host.clientHeight}`;
        if (size === painted || !host.clientWidth) return;
        if (await paintPicture(tiles, view())) painted = size;
      }).catch((error) => console.warn("map picture failed:", error.message));
    };
    new ResizeObserver(() => {
      draw();
      clearTimeout(wait);
      wait = setTimeout(picture, 250);
    }).observe(host);
    draw();
    return draw;
  }

  const keep = (p, at, r) => {
    const [x, y] = p.at(at);
    p.taken.push([x - r, y - r, x + r, y + r]);
  };
  const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const free = (p, box) => box[0] >= 4 && box[1] >= 4 && box[2] <= p.w - 4 && box[3] <= p.h - 4 &&
    !p.taken.some((other) => overlaps(box, other));

  /* the first free spot around a point, with a leader line when it has to move away */
  function callout(p, at, words, name = "") {
    const [x, y] = p.at(at);
    const width = words.length * 7.6;
    for (const reach of [16, 34, 60, 90, 130]) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
        const cx = x + dx * reach + (dx * width) / 2;
        const cy = y + dy * reach;
        const box = [cx - width / 2, cy - 10, cx + width / 2, cy + 10];
        if (!free(p, box)) continue;
        p.taken.push(box);
        const leader = reach > 16
          ? `<path class="leader" d="M${x} ${y}L${cx - (dx * width) / 2} ${cy - dy * 10}"/>` : "";
        return `${leader}<text class="${name}" text-anchor="middle" x="${cx}" y="${cy + 4.5}">${words}</text>`;
      }
    }
    return "";
  }
  const pill = (x, y, words, name = "") => {
    const width = words.length * 6.8 + 16;
    return `<g class="pill ${name}"><rect x="${x - width / 2}" y="${y - 10}" width="${width}" height="20" rx="10"/>` +
      `<text text-anchor="middle" x="${x}" y="${y + 4}">${words}</text></g>`;
  };
  const towns = (p, names) => T.harbours
    .filter((h) => names.includes(h.name))
    .map((h) => {
      const at = [h.lon, h.lat];
      const [x, y] = p.at(at);
      if (x < 8 || y < 8 || x > p.w - 8 || y > p.h - 8) return "";
      keep(p, at, 6);
      const label = callout(p, at, h.name, "town");
      return label ? `<circle cx="${x}" cy="${y}" r="3" class="town-dot"/>${label}` : "";
    }).join("");

  /* the hero's cloud: smoothed pieces, a warm radial fill for 50% and a dashed 90% outline */
  const ringArea = (l) => Math.abs(l.slice(1).reduce((s, p, i) => s + l[i][0] * p[1] - p[0] * l[i][1], 0));
  const pieces = (loops) => {
    const largest = Math.max(...loops.map(ringArea));
    return loops.filter((l) => ringArea(l) > 0.04 * largest).map((l) => window.HERO.smooth([l]));
  };
  const curve = (points) => {
    const mid = (i) => [0, 1].map((k) =>
      ((points[i % points.length][k] + points[(i + 1) % points.length][k]) / 2).toFixed(1));
    return `M${mid(0)}` + points.map((_, i) => `Q${points[(i + 1) % points.length]} ${mid(i + 1)}`).join("") + "Z";
  };
  function cloud(p, loops90, loops50, id) {
    const inner = pieces(loops50).map((l) => l.map(p.at));
    const all50 = inner.flat();
    const [x, y] = [0, 1].map((k) => all50.reduce((s, q) => s + q[k], 0) / all50.length);
    const r = Math.max(...all50.map((q) => Math.hypot(q[0] - x, q[1] - y)));
    return `<defs><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}">` +
      '<stop offset="0" stop-color="#ce2c06"/><stop offset="0.5" stop-color="#f7681c" stop-opacity="0.96"/>' +
      '<stop offset="1" stop-color="#ffc870" stop-opacity="0.9"/></radialGradient></defs>' +
      `<path fill="url(#${id})" fill-rule="evenodd" d="${inner.map(curve).join("")}"/>` +
      pieces(loops90).map((l) => `<path class="r90" d="${curve(l.map(p.at))}"/>`).join("");
  }

  /* ---- four areas to the same scale ---- */
  const CENTRE = [82.75, 16.55];
  const KM_LAT = 111.2;
  const KM_LON = KM_LAT * Math.cos((CENTRE[1] * Math.PI) / 180);
  const offset = (km, degrees) => [
    CENTRE[0] + (km * Math.cos((degrees * Math.PI) / 180)) / KM_LON,
    CENTRE[1] + (km * Math.sin((degrees * Math.PI) / 180)) / KM_LAT,
  ];
  const radius = (key) => Math.sqrt(T.areas48[key] / Math.PI);
  const AREAS = [["circle", "Circle", 90], ["physics", "Physics", 150], ["persistence", "Last drift", 25],
    ["ai", "AI", -90]];
  let lit = null;
  const drawAreas = seaMap("[data-map-areas]", [offset(46, 0), offset(46, 90), offset(46, 180), offset(46, 270)], 8,
    (p) => {
      const rings = AREAS.map(([key]) => {
        const loop = Array.from({ length: 90 }, (_, i) => offset(radius(key), i * 4));
        return `<path class="area-ring ${key}${lit === key ? " lit" : ""}" data-area="${key}" d="${p.d(loop, true)}"/>`;
      }).join("");
      const labels = AREAS.map(([key, words, angle]) => {
        const [x, y] = p.at(offset(key === "ai" ? 0 : radius(key), angle));
        return pill(x, y, `${words} ${number(T.areas48[key])}`, lit === key ? "lit" : "");
      }).join("");
      const [ax] = p.at(CENTRE);
      const bar = p.at(offset(20, 0))[0] - ax;
      return rings + labels + `<path class="scale" d="M14 ${p.h - 16}h${bar}"/><text x="14" y="${p.h - 24}">20 km</text>`;
    });
  all("[data-bar]").forEach((row) => {
    const light = (on) => () => {
      lit = on ? row.dataset.bar : null;
      drawAreas();
    };
    row.addEventListener("pointerenter", light(true));
    row.addEventListener("pointerleave", light(false));
    row.addEventListener("focus", light(true));
    row.addEventListener("blur", light(false));
  });

  /* ---- trip register ---- */
  const fishing = [[82.5, 17.0], [82.82, 16.92], [82.74, 16.62], [82.42, 16.72]];
  seaMap("[data-map-trip]", [...fishing, [82.15, 17.1]], 18, (p) =>
    `<path class="zone" d="${p.d(fishing, true)}"/>` + towns(p, ["Kakinada", "Uppada"]) +
    pill(...p.at([82.62, 16.81]), "Fishing area"));

  /* ---- search planner ---- */
  let searched = false;
  let t = 1; // 0 to 1 while the zones move from the other plan to this one
  let slide;
  const sides = [demo.before, demo.after].flatMap((v) => v.plan.teams.flatMap((t) =>
    [[t.west, t.south], [t.east, t.north]]));
  const rect = (p, t, name) => {
    const [x1, y1] = p.at([t.west, t.north]);
    const [x2, y2] = p.at([t.east, t.south]);
    return `<rect class="${name}" x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" rx="6"/>`;
  };
  /* a free corner of each zone for its letter */
  const spots = (p, teams) => {
    const taken = [...p.taken];
    return Object.fromEntries(teams.map((z) => {
      const corners = [[z.west, z.north], [z.east, z.south], [z.east, z.north], [z.west, z.south]];
      const q = { ...p, taken };
      const [x, y] = corners.map(p.at).find(([cx, cy]) => free(q, [cx - 16, cy - 10, cx + 16, cy + 10])) ||
        p.at(corners[0]);
      taken.push([x - 16, y - 10, x + 16, y + 10]);
      return [z.letter, [x, y]];
    }));
  };
  const drawPlan = seaMap("[data-map-plan]", [...demo.before.ring90.flat(), ...sides], 34, (p) => {
    const now = searched ? demo.after : demo.before;
    const was = searched ? demo.before : demo.after;
    const from = Object.fromEntries(was.plan.teams.map((z) => [z.letter, z]));
    const teams = now.plan.teams.map((z) => ({ ...z, ...Object.fromEntries(["west", "east", "south", "north"]
      .map((side) => [side, lerp(from[z.letter][side], z[side], t)])) }));
    const here = spots(p, now.plan.teams);
    const there = spots(p, was.plan.teams);
    const labels = now.plan.teams.map(({ letter }) => {
      const [x, y] = [0, 1].map((k) => lerp(there[letter][k], here[letter][k], t));
      p.taken.push([x - 16, y - 10, x + 16, y + 10]);
      return pill(x, y, letter);
    }).join("");
    /* the water already searched stays on the map, hatched */
    const old = demo.before.plan.teams.find((z) => z.letter === "A");
    const hatched = searched ? t : 1 - t;
    const done = hatched
      ? '<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" ' +
        'patternTransform="rotate(45)"><line class="hatch" x1="0" y1="0" x2="0" y2="7"/></pattern></defs>' +
        `<g opacity="${hatched}">${rect(p, old, "searched")}</g>`
      : "";
    const water = (t < 1 ? `<g opacity="${1 - t}">${cloud(p, was.ring90, was.ring50, "plan-old")}</g>` : "") +
      `<g opacity="${t}">${cloud(p, now.ring90, now.ring50, "plan-fill")}</g>`;
    return water + done + teams.map((z) => rect(p, z, "team")).join("") + labels +
      towns(p, ["Antervedi", "Kakinada"]);
  });
  function planner() {
    const now = searched ? demo.after : demo.before;
    const was = searched ? demo.before : demo.after;
    const mix = (a, b) => Math.round(lerp(percent(a), percent(b), t));
    $("[data-teams]").innerHTML = [...now.plan.teams].sort((a, b) => a.letter.localeCompare(b.letter)).map((z) => {
      const old = was.plan.teams.find((o) => o.letter === z.letter);
      return `<li><i>${z.letter}</i><b>${z.name}</b><strong>${mix(old.success, z.success)}%</strong>` +
        `<span>${z.hours} h sweep · covers ${mix(old.pod, z.pod)}% of its zone</span></li>`;
    }).join("");
    set("[data-total]", searched
      ? `Chance that any team finds the boat: ${percent(demo.before.plan.success)}% before, ` +
        `${mix(was.plan.success, now.plan.success)}% now. The hatched water came back empty, so less likely water is left.`
      : `${mix(was.plan.success, now.plan.success)}% chance that any team finds the boat.`);
  }
  function replan() {
    drawPlan();
    planner();
  }
  $("[data-nothing]").addEventListener("click", (event) => {
    searched = !searched;
    event.currentTarget.textContent = searched ? "Undo the report" : "Nothing found in A";
    slide?.stop();
    if (!moving) return replan();
    t = 0;
    replan();
    slide = window.Motion.animate(0, 1, { duration: 0.8, ease: [0.4, 0, 0.2, 1], onUpdate: (v) => {
      t = v;
      replan();
    } });
  });

  /* ---- late alert ---- */
  $("[data-alerts]").innerHTML = [
    ["18:00", "bell", "DEMO-007 was due back"],
    ["18:30", "triangle-alert", "Marked overdue after 30 minutes’ grace"],
    ["18:30", "map-pin", "Search case opened automatically"],
    ["18:30", "sailboat", "Boat owner told"],
    ["18:30", "users", "Family told"],
    ["18:30", "anchor", "Harbour officer at Kakinada told"],
    ["18:30", "radio", "Control room told"],
  ].map(([time, icon, words]) =>
    `<li><time>${time}</time>${window.icon(icon)}<span>${words}</span></li>`).join("");

  /* ---- trip register ---- */
  const trips = [
    ["Not started", "Start trip"],
    ["At sea · last place saved", "I’m back safe"],
    ["Back safe · family and harbour told", "New trip"],
  ];
  let trip = 0;
  function tripView() {
    const state = $("[data-trip-state]");
    state.textContent = trips[trip][0];
    state.dataset.state = trip;
    $("[data-trip]").textContent = trips[trip][1];
  }
  $("[data-trip]").addEventListener("click", () => {
    trip = (trip + 1) % trips.length;
    tripView();
  });

  /* ---- family view ---- */
  const words = {
    en: { atSea: "At sea", late: "Late", safe: "Back safe", name: "Ravi", due: "Due back 18:00",
      opened: "Search started 18:30", home: "Kakinada harbour, 21:10", now: "Sea trip today",
      left: "Ravi’s boat left Kakinada", isLate: "Ravi’s boat is late — search started",
      team: "Search team assigned", back: "Ravi is back safe" },
    te: { atSea: "సముద్రంలో ఉన్నారు", late: "ఆలస్యం", safe: "క్షేమంగా వచ్చారు", name: "రవి",
      due: "తిరిగి రాక 18:00", opened: "వెతుకులాట 18:30కి మొదలైంది", home: "కాకినాడ హార్బర్, 21:10",
      now: "ఈ రోజు ప్రయాణం", left: "రవి పడవ కాకినాడ నుంచి బయలుదేరింది",
      isLate: "రవి పడవ ఆలస్యమైంది — వెతుకులాట మొదలైంది", team: "వెతికే బృందాన్ని నియమించారు",
      back: "రవి క్షేమంగా తిరిగొచ్చారు" },
    or: { atSea: "ସମୁଦ୍ରରେ ଅଛନ୍ତି", late: "ବିଳମ୍ବ", safe: "ସୁରକ୍ଷିତ ଫେରିଛନ୍ତି", name: "ରବି",
      due: "ଫେରିବା ସମୟ 18:00", opened: "ଖୋଜା 18:30ରେ ଆରମ୍ଭ ହେଲା", home: "କାକିନାଡ଼ା ବନ୍ଦର, 21:10",
      now: "ଆଜିର ଯାତ୍ରା", left: "ରବିଙ୍କ ଡଙ୍ଗା କାକିନାଡ଼ାରୁ ବାହାରିଲା",
      isLate: "ରବିଙ୍କ ଡଙ୍ଗା ବିଳମ୍ବ — ଖୋଜା ଆରମ୍ଭ ହେଲା", team: "ଖୋଜା ଦଳ ନିଯୁକ୍ତ ହେଲା",
      back: "ରବି ସୁରକ୍ଷିତ ଫେରିଛନ୍ତି" },
    hi: { atSea: "समुद्र में", late: "देर हो गई", safe: "सुरक्षित लौट आए", name: "रवि",
      due: "वापसी 18:00", opened: "18:30 पर खोज शुरू हुई", home: "काकीनाडा बंदरगाह, 21:10",
      now: "आज की यात्रा", left: "रवि की नाव काकीनाडा से निकली",
      isLate: "रवि की नाव को देर हो गई — खोज शुरू", team: "खोज दल तय हो गया",
      back: "रवि सुरक्षित लौट आए" },
  };
  const STORY = {
    sea: { clock: "14:05", icon: "sailboat", title: "atSea", line: "due", notes: [["left", "06:10", "sailboat"]] },
    late: { clock: "18:42", icon: "triangle-alert", title: "late", line: "opened",
      notes: [["isLate", "18:30", "triangle-alert"], ["team", "18:42", "search"]] },
    safe: { clock: "21:10", icon: "circle-check", title: "safe", line: "home",
      notes: [["isLate", "18:30", "triangle-alert"], ["team", "18:42", "search"], ["back", "21:10", "circle-check"]] },
  };
  let lang = "en";
  let status = "late";
  let shown = 0; // notifications that have arrived
  let timers = [];
  function familyView() {
    const t = words[lang];
    const story = STORY[status];
    const box = $("[data-status]");
    box.dataset.state = status;
    box.lang = lang;
    box.innerHTML = `<small>${t.now}</small>${window.icon(story.icon)}<b>${t[story.title]}</b>` +
      `<strong>${t.name}</strong><span>${t[story.line]}</span>`;
    $("[data-clock]").textContent = story.clock;
    const list = $("[data-notes]");
    list.lang = lang;
    /* newest on top, as on a phone */
    list.innerHTML = story.notes.slice(0, shown).map(([key, time, icon], i) =>
      `<li class="${key}${i === shown - 1 ? " new" : ""}">${window.icon(icon)}<div><small>SamudraRaksha · ${time}</small>` +
      `<p>${t[key]}</p></div></li>`).reverse().join("");
  }
  function arrive(next) {
    timers.forEach(clearTimeout);
    status = next;
    shown = 0;
    familyView();
    timers = STORY[next].notes.map((_, i) => setTimeout(() => {
      shown = i + 1;
      familyView();
    }, 250 + i * 600));
    all("button[data-state]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.state === next));
  }
  all("button[data-state]").forEach((b) => b.addEventListener("click", () => arrive(b.dataset.state)));
  all("button[data-lang]").forEach((button) => button.addEventListener("click", () => {
    lang = button.dataset.lang;
    all("button[data-lang]").forEach((b) => b.setAttribute("aria-pressed", b === button));
    familyView();
  }));
  const family = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    family.disconnect();
    arrive(status);
  }, { threshold: 0.4 });
  family.observe($(".lock"));

  /* ---- replay ---- */
  const R = T.replay;
  const scrub = $("[data-scrub]");
  /* the real track is stored every few hours; place the buoy between those points */
  const truthAt = (hour) => {
    const t = (hour / 48) * (R.truth.length - 1);
    const i = Math.min(R.truth.length - 2, Math.floor(t));
    return R.truth[i].map((v, d) => v + (R.truth[i + 1][d] - v) * (t - i));
  };
  const drawReplay = seaMap("[data-map-replay]", [...R.levels["90"].flat(), ...R.truth, ...R.past], 30, (p) => {
    const hour = Math.round(Number(scrub.value));
    const head = truthAt(hour);
    const truth = [...R.truth.slice(0, Math.floor((hour / 48) * (R.truth.length - 1)) + 1), head];
    const [sx, sy] = p.at(R.start);
    const [hx, hy] = p.at(head);
    keep(p, R.start, 10);
    keep(p, head, 11);
    /* labels stay off both tracks, between the stored points too */
    for (const line of [R.past, truth]) {
      line.forEach((point, i) => {
        const next = line[i + 1] || point;
        for (const s of [0, 0.25, 0.5, 0.75]) {
          keep(p, [0, 1].map((d) => point[d] + (next[d] - point[d]) * s), 5);
        }
      });
    }
    const kmLon = 50 / (111.2 * Math.cos((R.start[1] * Math.PI) / 180));
    const bar = p.at([R.start[0] + kmLon, R.start[1]])[0] - sx;
    p.taken.push([8, p.h - 44, 24 + bar, p.h - 8]);
    const labels = callout(p, R.start, "Forecast starts") +
      (hour ? callout(p, head, `Real buoy, +${hour} h`) : "");
    return cloud(p, R.levels["90"], R.levels["50"], "replay-fill") +
      `<path class="past" d="${p.d(R.past)}"/><path class="truth" d="${p.d(truth)}"/>` +
      `<circle class="pt" cx="${sx}" cy="${sy}" r="6"/><circle class="pt buoy" cx="${hx}" cy="${hy}" r="8"/>` +
      labels + `<path class="scale" d="M16 ${p.h - 18}h${bar}"/><text x="16" y="${p.h - 26}">50 km</text>`;
  });
  function replay() {
    drawReplay();
    $("[data-scrub-out]").textContent = `+${Math.round(scrub.value)} h`;
  }
  let trace;
  scrub.addEventListener("input", () => {
    scrub.step = 1;
    trace?.stop();
    replay();
  });
  const chart = $("[data-map-replay]");
  if (moving && chart.getBoundingClientRect().top > innerHeight) {
    scrub.step = "any";
    scrub.value = 0;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      trace = window.Motion.animate(0, 48, { duration: 2.6, ease: [0.4, 0, 0.3, 1], onUpdate: (v) => {
        scrub.value = v;
        drawReplay();
        $("[data-scrub-out]").textContent = `+${Math.round(v)} h`;
      } });
    }, { threshold: 0.6 });
    seen.observe(chart);
  }
  set("[data-fact=buoy]", R.buoy);
  set("[data-fact=start]", new Date(R.startUtc.replace(" ", "T") + "Z").toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: "UTC",
  }) + " UTC");
  set("[data-fact=error]", `${R.errorKm} km`);
  set("[data-fact=inside]", R.inside90 ? "Inside the 90% area" : "Outside the 90% area");

  window.drawIcons();
  tripView();
  replan();
  replay();
  familyView();

  addEventListener("scroll", () => $(".topbar").classList.toggle("stuck", scrollY > 8),
    { passive: true });
})();
