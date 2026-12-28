/* The control room: case list, map with the drift cloud, and the selected case's panel. */
(() => {
  const { case: ai, harbours, land } = window.TIDE;
  const physics = window.DRIFT;
  const KIT = window.KIT;
  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const icon = (name) => window.icon(name);
  const Motion = window.Motion;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const snapshot = new URLSearchParams(location.search).has("still"); // the states board
  const number = (n) => Math.round(n).toLocaleString("en-US");
  const percent = (v) => Math.round(100 * v);
  const harbour = (name) => {
    const h = harbours.find((x) => x.name === name) || harbours[0];
    return [h.lon, h.lat];
  };

  /* the replay's own time: 13 Nov, 01:34 when the page opens, then running */
  const opened = Date.now();
  const DEMO_NOW = Date.UTC(2024, 10, 13, 1, 34);

  /* ---- forecasts: one smooth shape per stored hour ---- */
  const onLand = KIT.landTest(land);
  const forecast = (frames, step, ring50, ring90, rest) => ({
    ...rest,
    step,
    frames,
    shapes: frames.map((f) => ({ 50: KIT.smooth(ring50(f)), 90: KIT.smooth(ring90(f)) })),
    ashore: frames.map((f) => ring90(f).flat().filter(onLand)),
    patches: frames.map((f) => ring90(f).filter((l) => l.length < 40 && l.filter(onLand).length >= 2)),
  });
  const aiForecast = forecast(ai.frames, 1, (f) => f.ring50, (f) => f.ring90, {
    label: "AI forecast", why: "Uses 24 h of GPS drift before the last fix", fix: ai.fix,
    track: ai.track, start: Date.UTC(2024, 10, 12, 17, 30), plan: ai.before.plan, after: ai.after,
    before: ai.before,
  });
  const physicsForecast = forecast(physics.frames, 3, (f) => f.levels["50"], (f) => f.levels["90"], {
    label: "Physics forecast", why: "No drift track before the fix, so current and wind only",
    fix: physics.lastFix, track: null, start: Date.UTC(2024, 10, 12, 0, 0), plan: physics.plan,
  });

  physics.plan.teams.forEach((t, i) => (t.letter = "ABC"[i]));

  /* ---- demo cases ---- */
  const STATUS = { overdue: "Overdue", sea: "At sea", safe: "Back safe", cancelled: "Cancelled" };
  const make = (id, status, region, port, line, more = {}) =>
    ({ id: `DEMO-${id}`, status, region, port, line, at: harbour(port), tab: "case", searched: false, ...more });
  const cases = [
    make("007", "overdue", "Andhra", "Kakinada", "due 18:00", { at: ai.fix, f: aiForecast,
      since: "18:30, 12 Nov", fix: "17:30, 12 Nov", crew: ["Ravi (owner)", "Suresh", "Nagesh", "Appa Rao"] }),
    make("011", "overdue", "Andhra", "Kakinada", "due 05:30", { at: physics.lastFix, f: physicsForecast,
      since: "06:00, 12 Nov", fix: "00:00, 12 Nov", crew: ["Lakshmana (owner)", "Babu", "Sattibabu"] }),
    make("003", "sea", "Andhra", "Visakhapatnam", "due 20:30", { at: [83.62, 17.52] }),
    make("012", "sea", "Andhra", "Uppada", "due 21:00", { at: [82.62, 17.02] }),
    make("009", "sea", "Andhra", "Antervedi", "due 22:00", { at: [82.02, 16.12] }),
    make("021", "sea", "Odisha", "Paradip", "due 19:30", { at: [86.98, 20.08] }),
    make("005", "safe", "Andhra", "Kakinada", "in at 16:40"),
    make("015", "safe", "Andhra", "Uppada", "in at 17:10"),
    make("018", "cancelled", "Odisha", "Gopalpur", "trip cancelled"),
  ];
  cases.forEach((c, i) => {
    c.phone = `+91 00000 000${String(c.id.slice(-2))}`;
    c.crew ??= ["Demo owner", "3 crew"];
    c.log = c.f ? [
      [c.since.slice(0, 5), "System", "Marked overdue after 30 minutes’ grace"],
      [c.since.slice(0, 5), "System", "Search case opened"],
      [c.since.slice(0, 5), "System", `${c.f.label} run with 5,000 simulated drifts`],
      [c.since.slice(0, 5), "Control officer", "Search plan created"],
    ] : [["06:10", "Boat owner", "Trip registered"]];
    c.seen = c.log.length;
  });

  let region = "Andhra";
  let filter = "all";
  /* ?case=DEMO-011 opens that boat (the harbour view links here) */
  const wanted = new URLSearchParams(location.search).get("case");
  let selected = cases.find((c) => c.id === wanted) || cases[0];
  let tab = "case";

  /* ---- list ---- */
  const tag = (status) => {
    const mark = { overdue: "triangle-alert", safe: "check", cancelled: "x" }[status];
    return `<span class="state ${status}">${mark ? icon(mark) : ""}${STATUS[status]}</span>`;
  };
  const rank = { overdue: 0, sea: 1, safe: 2, cancelled: 3 };
  function list() {
    const q = $("[data-search]").value.trim().toLowerCase();
    const rows = cases
      .filter((c) => c.region === region && (filter === "all" || c.status === filter) &&
        `${c.id} ${c.port}`.toLowerCase().includes(q))
      .sort((a, b) => rank[a.status] - rank[b.status]);
    const focused = document.activeElement?.closest("[data-cases]") && document.activeElement.dataset.id;
    window.keyedRows($("[data-cases]"), rows.map((c) =>
      `<li data-key="${c.id}"><button type="button" data-id="${c.id}" class="${c.status}" aria-current="${c === selected}">` +
      `<b>${c.id}</b>${tag(c.status)}<small>${c.port} · ${c.line}</small></button></li>`).join("") ||
      `<li class="empty" data-key="empty">No boats match in ${region}.</li>`);
    if (focused) $(`[data-cases] [data-id="${focused}"]`)?.focus();
  }

  /* ---- map ---- */
  const host = $("[data-map]");
  const slider = $("[data-slider]");
  const playButton = $("[data-play]");
  const shown = { 50: true, 90: true };
  let map;
  let hour = 0;
  let play;
  let spin;
  let timer;
  let arrived = false; // false while the opening globe is still showing
  let markers = [];
  let beach;

  const frameAt = (f) => Math.min(f.frames.length - 1, Math.round(hour / f.step));
  function shapeAt(f, level) {
    const x = hour / f.step;
    const lo = Math.min(f.shapes.length - 1, Math.floor(x));
    const hi = Math.min(f.shapes.length - 1, lo + 1);
    return f.shapes[lo][level].map((p, i) =>
      [p[0] + (f.shapes[hi][level][i][0] - p[0]) * (x - lo), p[1] + (f.shapes[hi][level][i][1] - p[1]) * (x - lo)]);
  }
  const planShapes = (c) => {
    const view = c.searched ? c.f.after : c.f.before;
    return view && tab === "plan" && Math.round(hour) === 24
      ? { 50: KIT.smooth(view.ring50), 90: KIT.smooth(view.ring90) } : null;
  };
  const teams = (c) => (c.searched ? c.f.after.plan : c.f.plan);

  const narrow = matchMedia("(max-width: 900px)"); // the phone layout: drawer and bottom sheet
  function camera() {
    const c = selected;
    const sheet = narrow.matches ? $("[data-sheet]").parentElement.offsetHeight : 0;
    /* a hidden timeline (no forecast) takes no room, and has no position to measure */
    const bar = $(".timeline");
    const pads = { top: 70, bottom: bar.offsetParent ? host.clientHeight - bar.offsetTop + 24 : sheet + 40,
      side: narrow.matches ? 36 : 56 };
    if (c.f) {
      const upTo = Math.max(48, Math.ceil(hour));
      /* the plan is for +24 h, so that tab frames only those areas and the zones */
      const wanted = (h) => (tab === "plan" && upTo <= 48 ? h === 24 : h <= upTo);
      const points = c.f.shapes.filter((_, i) => wanted(i * c.f.step)).flatMap((s) => [...s[50], ...s[90]]);
      points.push(c.f.fix, ...(tab === "plan" ? [] : [harbour(c.port)]));
      if (upTo > 48) points.push([c.f.fix[0] + 0.6, c.f.fix[1]]); // room for the last-fix tag
      if (tab === "plan") teams(c).teams.forEach((t) => points.push([t.west, t.south], [t.east, t.north]));
      return KIT.fit(host, points, pads);
    }
    const home = harbour(c.port);
    return KIT.fit(host, [[home[0] - 0.55, home[1] - 0.45], [home[0] + 0.55, home[1] + 0.35], c.at], pads);
  }

  /* hours from this case's last fix to the replay clock */
  const nowHour = () => (selected.f
    ? Math.min(72, Math.max(0, Math.round((DEMO_NOW + Date.now() - opened - selected.f.start) / 3600000))) : 0);

  function readout() {
    const f = selected.f;
    const h = Math.round(hour);
    slider.value = h;
    slider.style.setProperty("--done", `${(hour / 72) * 100}%`);
    const isNow = h === nowHour();
    $("[data-hour]").textContent = isNow ? "Now" : `+${h} h`;
    slider.setAttribute("aria-valuetext", isNow ? `now, ${h} hours after the last fix` : `${h} hours after the last fix`);
    if (!f) return;
    const stamp = new Date(f.start + h * 3600000).toLocaleString("en-GB",
      { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
    all("[data-area]").forEach((n) => (n.textContent = number(f.frames[frameAt(f)].area50)));
    $(".time").style.setProperty("--now", nowHour() / 72);
    all("[data-area-at]").forEach((n) => (n.textContent = isNow ? "now" : `forecast for ${stamp}`));
  }

  function mark(className, text, at, options = {}) {
    const node = document.createElement("div");
    node.className = className;
    node.textContent = text;
    const m = new maplibregl.Marker({ element: node, opacityWhenCovered: "0", ...options })
      .setLngLat(at).addTo(map);
    markers.push(m);
    return m;
  }

  function places() {
    markers.forEach((m) => m.remove());
    markers = [];
    beach = undefined;
    if (!map || !arrived) return;
    const c = selected;
    const names = c.region === "Andhra" ? ["Kakinada", "Visakhapatnam", "Machilipatnam"] : ["Paradip", "Gopalpur"];
    if (!names.includes(c.port)) names.push(c.port);
    const phone = host.clientWidth < 600; // a narrow map has room for the home harbour only
    (phone ? [c.port] : names).forEach((n) => mark("mk town west", n, harbour(n), { anchor: "right", offset: [3, 0] }));
    const water = { Andhra: phone ? [82.7, 15.9] : [83.6, 15.7], Odisha: [86.6, 18.9] };
    mark("mk water", "Bay of Bengal", water[c.region]);
    if (c.status === "cancelled" || c.status === "safe") {
      mark("mk-tag", `${c.id} · ${c.line}`, c.at, { anchor: "left", offset: [12, 0] });
    } else {
      mark(`mk-boat ${c.status}`, "", c.at);
      mark("mk-tag", `${c.id} · ${c.f ? `last fix ${c.fix.slice(0, 5)}` : "last position"}`, c.at,
        host.clientWidth < 600 ? { anchor: "top-right", offset: [10, 12] } : { anchor: "left", offset: [14, 0] });
    }
    beaching();
    KIT.tidy(map);
  }

  /* the point on the coast, among those the outline crosses, nearest to the part that is ashore */
  function shore(outline, patches, hits) {
    const centre = [0, 1].map((d) => hits.reduce((s, p) => s + p[d], 0) / hits.length);
    const crossings = [outline, ...patches].flatMap((loop) => loop.flatMap((p, i) => {
      const q = loop[(i + 1) % loop.length];
      if (onLand(p) === onLand(q)) return [];
      let [sea, ground] = onLand(p) ? [q, p] : [p, q];
      for (let k = 0; k < 12; k++) {
        const middle = [(sea[0] + ground[0]) / 2, (sea[1] + ground[1]) / 2];
        if (onLand(middle)) ground = middle;
        else sea = middle;
      }
      return [sea];
    }));
    const far = (p) => Math.hypot(p[0] - centre[0], p[1] - centre[1]);
    return crossings.sort((a, b) => far(a) - far(b))[0] || centre;
  }

  function beaching() {
    const f = selected.f;
    const hits = f && shown[90] && arrived ? f.ashore[frameAt(f)] : [];
    if (hits.length >= 2) {
      const at = shore(f.shapes[frameAt(f)][90], f.patches[frameAt(f)], hits);
      beach ??= mark("mk-beach", "Possible beaching — check shoreline", at,
        { anchor: host.clientWidth < 600 ? "top" : "top-left", offset: [0, 4] }); // the sea lies below the coast
      beach.setLngLat(at);
    }
    if (beach) beach.getElement().style.display = hits.length >= 2 ? "" : "none";
  }

  function overlay() {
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
    const line = (points, color, width, dash = []) => {
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.lineCap = "butt";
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
      const c = selected;
      const f = c.f;
      if (!f || !arrived) return;
      const project = (p) => map.project(p);
      if (f.track) line(f.track.map(project), "rgba(255,255,255,0.85)", 1.5);
      if (hour < 0.5) return;
      const plan = planShapes(c);
      const inner = (plan ? plan[50] : shapeAt(f, 50)).map(project);
      const outer = (plan ? plan[90] : shapeAt(f, 90)).map(project);
      if (shown[50]) {
        const x = inner.reduce((s, p) => s + p.x, 0) / inner.length;
        const y = inner.reduce((s, p) => s + p.y, 0) / inner.length;
        const r = Math.max(...inner.map((p) => Math.hypot(p.x - x, p.y - y)));
        const warm = ctx.createRadialGradient(x, y, 0, x, y, r);
        warm.addColorStop(0, "rgba(206,44,6,1)");
        warm.addColorStop(0.5, "rgba(247,104,28,0.96)");
        warm.addColorStop(1, "rgba(255,200,112,0.9)");
        trace(inner);
        ctx.fillStyle = warm;
        ctx.fill();
      }
      const middle = (ring) => [0, 1].map((d) => ring.reduce((s, p) => s + p[d], 0) / ring.length);
      line([f.fix, ...f.shapes.slice(1, Math.floor(hour / f.step) + 1).map((s) => middle(s[50])),
        middle(shapeAt(f, 50))].map(project), "rgba(255,255,255,0.7)", 2.2, [0.1, 6]);
      if (shown[90]) {
        trace(outer);
        ctx.strokeStyle = "#ffb784";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        for (const loop of f.patches[frameAt(f)]) {
          trace(loop.map(project));
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      if (tab === "plan") {
        for (const t of teams(c).teams) {
          const a = project([t.west, t.north]);
          const b = project([t.east, t.south]);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 6);
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.roundRect(a.x - 11, a.y - 10, 22, 20, 10);
          ctx.fill();
          ctx.fillStyle = "#111214";
          ctx.font = '700 12px "Instrument Sans", sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(t.letter, a.x, a.y + 0.5);
        }
      }
    });
  }

  function setHour(value) {
    const before = hour;
    hour = value;
    readout();
    if (!map) return;
    if (arrived && selected.f && Math.max(before, value) > 48) map.jumpTo(camera());
    beaching();
    map.triggerRepaint();
  }
  const playIcon = () => {
    playButton.setAttribute("aria-label", play ? "Pause" : "Play");
    playButton.innerHTML = icon(play ? "pause" : "play");
  };
  function stopPlay() {
    play?.stop();
    play = undefined;
    playIcon();
  }
  function startPlay(to = 72) {
    stopPlay();
    if (!selected.f) return;
    if (hour >= to) setHour(0);
    if (!Motion || still) return setHour(to);
    play = Motion.animate(hour, to,
      { duration: (to - hour) / 9, ease: [0.3, 0, 0.2, 1], onUpdate: setHour, onComplete: stopPlay });
    playIcon();
  }

  function arrive() {
    clearTimeout(timer);
    cancelAnimationFrame(spin);
    map?.stop();
    arrived = true;
  }

  /* draw the selected case: camera, markers, timeline */
  function show() {
    stopPlay();
    const enabled = Boolean(selected.f);
    playButton.disabled = slider.disabled = !enabled;
    $(".timeline").classList.toggle("off", !enabled);
    hour = enabled ? (tab === "plan" ? 24 : nowHour()) : 0;
    readout();
    if (!map) return;
    arrive();
    places();
    map.easeTo({ ...camera(), duration: still || snapshot ? 0 : 900 });
    map.triggerRepaint();
  }

  /* ---- panel ---- */
  const row = (dt, dd) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`;
  const nothing = (words) => `<p class="nothing">${words}</p>`;
  const PANELS = {
    case: (c) => {
      const open = c.status === "overdue";
      const top = c.f ? `<p class="late">${open ? `Overdue for <b data-late></b>` : "Was overdue"}` +
        `<small>since ${c.since}</small></p>` +
        `<div class="area"><small>Likely area (50%), <span data-area-at></span></small>` +
        `<p><b data-area></b> km²</p><span class="kind">${c.f.label}</span><small>${c.f.why}. Accuracy was measured on NOAA buoys, not missing boats.</small></div>` : "";
      return `${top}<dl>` +
        (c.f ? row("Last GPS fix", `${c.fix} · ${c.at[1].toFixed(3)}° N, ${c.at[0].toFixed(3)}° E`)
          : row("Trip", c.line)) +
        row("Boat", `${c.id} · fibre boat, outboard engine`) + row("Home harbour", c.port) +
        row("Crew", c.crew.join(", ")) +
        row("Owner phone", `<span>${c.phone}</span><button type="button" class="call" data-do="call">` +
          `${icon("phone")}Call owner</button>`) +
        "</dl>" +
        (open ? `<div class="actions"><button type="button" data-do="safe">Mark back safe</button>` +
          `<button type="button" data-do="cancelled">Cancel case</button></div>` : "") +
        (c.f && !open ? `<div class="actions"><button type="button" data-do="reopen">Reopen case</button></div>` : "");
    },
    plan: (c) => {
      if (!c.f) return nothing("No search plan: this boat is not overdue.");
      const plan = teams(c);
      return `<p class="note">Zones planned for +24 h.</p><ul class="teams">` +
        [...plan.teams].sort((a, b) => a.letter.localeCompare(b.letter)).map((t) => `<li><i>${t.letter}</i><b>${t.name}</b>` +
          `<strong>${percent(t.success)}%</strong><span>${t.hours} h sweep · covers ${percent(t.pod)}% of its zone</span></li>`).join("") +
        `</ul><p class="total">${percent(plan.success)}% chance that any team finds the boat` +
        (c.searched ? ` (was ${percent(c.f.plan.success)}% before the report). An empty search removes likely water, ` +
          `so what is left is more spread out.</p>` : ".</p>") +
        (c.f.after ? `<button type="button" class="button dark wide" data-do="search">` +
          `${c.searched ? "Undo the report" : "Nothing found in A"}</button>`
          : `<p class="note">Replanning is recorded for DEMO-007 only.</p>`) +
        `<p class="note">The model’s own estimate for this demo, not tested on real searches.</p>`;
    },
    alerts: (c) => {
      if (!c.f) return nothing("No alerts: this boat is not overdue.");
      const at = c.since.slice(0, 5);
      return `<ol class="alerts">` + [
        ["sailboat", "Boat owner", "Push delivered"], ["users", "Family", "Push delivered"],
        ["anchor", `Harbour officer, ${c.port}`, "In app · push not set up"], ["radio", "Control room", "In app"],
      ].map(([i, who, push]) => `<li>${icon(i)}<div><b>${who}</b><span>${push}</span></div><time>${at}</time></li>`).join("") +
        `</ol><p class="note">Demo data.</p>`;
    },
    log: (c) => `<ol class="log">` + [...c.log].reverse().map(([at, who, what], i) =>
      `<li class="${i < c.log.length - c.seen ? "slide-in" : ""}"><time>${at}</time><div><b>${what}</b><span>${who}</span></div></li>`).join("") + "</ol>",
  };

  function panel() {
    const c = selected;
    const had = document.activeElement?.dataset?.do;
    all("[data-tab]").forEach((b) => {
      b.setAttribute("aria-selected", b.dataset.tab === tab);
      b.tabIndex = b.dataset.tab === tab ? 0 : -1;
    });
    $("[data-panel]").setAttribute("aria-labelledby", `tab-${tab}`);
    $("[data-panel]").innerHTML = `<header><h2>${c.id}</h2>${tag(c.status)}<button type="button" class="call peek" data-do="call">` +
      `${icon("phone")}Call owner</button></header>` + PANELS[tab](c);
    if (had) {
      (all(`[data-panel] [data-do="${had}"]`).find((n) => n.offsetParent) || $("[data-panel] [data-do]") || $(`[data-tab="${tab}"]`)).focus();
    }
    if (tab === "log") c.seen = c.log.length;
    $("[data-chip]").innerHTML = `<i class="dot ${c.status}"></i><b>${c.id}</b> · ${STATUS[c.status]}` +
      (c.f ? `<span>${c.f.label}</span>` : "");
    readout();
    tick();
    summary();
  }

  const OVERDUE_AT = { "DEMO-007": Date.UTC(2024, 10, 12, 18, 30), "DEMO-011": Date.UTC(2024, 10, 12, 6, 0) };
  const now = () => new Date(DEMO_NOW + Date.now() - opened)
    .toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  const updated = now();
  function tick() {
    const node = $("[data-late]");
    if (!node) return;
    const minutes = Math.floor((DEMO_NOW + Date.now() - opened - OVERDUE_AT[selected.id]) / 60000);
    node.textContent = `${Math.floor(minutes / 60)} h ${minutes % 60} m`;
  }
  function summary() {
    const count = (status) => cases.filter((c) => c.status === status).length;
    $("[data-summary]").innerHTML = `<b>${count("overdue")} overdue · ${count("sea")} at sea · ` +
      `${count("safe")} back safe today</b><span>All regions · data updated ${updated} IST</span>`;
  }

  function act(what) {
    const c = selected;
    if (what === "call") {
      c.log.push([now(), "Control officer", "Called the owner (demo, no call placed)"]);
      all("[data-do=call]").forEach((b) => (b.innerHTML = `${icon("phone")}Demo: no call`));
      return;
    }
    if (what === "search") {
      c.searched = !c.searched;
      c.log.push([now(), "Control officer", c.searched ? "Patrol boat A: nothing found, plan updated" : "Report undone"]);
      stopPlay();
      hour = 24;
      map?.jumpTo(camera());
      beaching();
      map?.triggerRepaint();
    } else {
      c.due ??= c.line;
      const [status, line, words] = {
        safe: ["safe", "marked back safe", "Marked back safe"],
        cancelled: ["cancelled", "case cancelled", "Case cancelled"],
        reopen: ["overdue", c.due, "Case reopened"],
      }[what];
      c.status = status;
      c.line = line;
      c.log.push([now(), "Control officer", words]);
      list();
      notices();
    }
    panel();
    say(c.log.at(-1)[2]);
  }

  const say = (words) => ($("[data-say]").textContent = `${selected.id}: ${words}`);
  function notices() {
    const late = cases.filter((c) => c.status === "overdue");
    $("[data-notices]").innerHTML = late.map((c) =>
      `<li>${icon("triangle-alert")}<div><b>${c.id} is overdue</b><span>${c.port} · since ${c.since}</span></div></li>`)
      .join("") || "<li>No overdue boats.</li>";
    $("[data-unread]").textContent = late.length;
    $("[popovertarget=bell]").setAttribute("aria-label", `Notifications: ${late.length} overdue`);
  }

  /* ---- wiring ---- */
  const press = (attribute, value) =>
    all(`[data-${attribute}]`).forEach((b) => b.setAttribute("aria-pressed", b.dataset[attribute] === value));
  function select(c) {
    selected = c;
    list();
    panel();
    show();
  }
  $("[data-cases]").addEventListener("click", (event) => {
    const button = event.target.closest("[data-id]");
    if (!button) return;
    select(cases.find((c) => c.id === button.dataset.id));
    drawer(false);
  });

  /* ---- phone layout: the case drawer and the bottom sheet (hidden controls on a laptop) ---- */
  function drawer(open) {
    const was = $(".list").classList.contains("open");
    if (open === was) return;
    $(".list").classList.toggle("open", open);
    $(".scrim").classList.toggle("open", open);
    $("[data-drawer=open]").setAttribute("aria-expanded", open);
    all(".topbar, .stage, .detail").forEach((n) => (n.inert = open));
    (open ? $(".drawer-head button") : $("[data-drawer=open]")).focus();
  }
  function sheet(open) {
    $(".detail").classList.toggle("open", open);
    $("[data-sheet]").setAttribute("aria-expanded", open);
    $("[data-sheet]").setAttribute("aria-label", open ? "Hide case details" : "Show case details");
  }
  all("[data-drawer]").forEach((b) => b.addEventListener("click", () => drawer(b.dataset.drawer === "open")));
  $("[data-sheet]").addEventListener("click", () => sheet(!$(".detail").classList.contains("open")));
  addEventListener("keydown", (event) => event.key === "Escape" && drawer(false));
  narrow.addEventListener("change", () => drawer(false));
  $("[data-search]").addEventListener("input", list);
  all("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    filter = b.dataset.filter;
    press("filter", filter);
    list();
  }));
  all("[data-region]").forEach((b) => b.addEventListener("click", () => {
    region = b.dataset.region;
    press("region", region);
    select(cases.filter((c) => c.region === region).sort((a, x) => rank[a.status] - rank[x.status])[0]);
  }));
  all("[data-tab]").forEach((b) => b.addEventListener("click", () => {
    const wasPlan = tab === "plan";
    tab = b.dataset.tab;
    panel();
    if (wasPlan !== (tab === "plan")) show();
  }));
  $(".tabs").addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const tabs = all("[data-tab]");
    const next = tabs[(tabs.indexOf(event.target) + step + tabs.length) % tabs.length];
    next.click();
    next.focus();
  });
  $("[data-panel]").addEventListener("click", (event) => {
    const button = event.target.closest("[data-do]");
    if (!button) return;
    const what = button.dataset.do;
    if (what !== "safe" && what !== "cancelled") return act(what);
    const dialog = $("[data-confirm]");
    dialog.querySelector("p").textContent =
      `${selected.id} will be ${what === "safe" ? "marked back safe" : "cancelled"}, and the search stops. ` +
      "You can reopen the case.";
    dialog.querySelector("[value=yes]").textContent = what === "safe" ? "Mark back safe" : "Cancel case";
    dialog.returnValue = "";
    dialog.onclose = () => dialog.returnValue === "yes" && act(what);
    dialog.showModal();
  });
  playButton.addEventListener("click", () => {
    if (play) return stopPlay();
    if (!arrived && map) {
      arrive();
      places();
      map.jumpTo(camera());
    }
    startPlay();
  });
  slider.addEventListener("input", () => {
    const value = Number(slider.value);
    if (!arrived && map) {
      arrive();
      places();
      map.jumpTo(camera());
    }
    stopPlay();
    setHour(value);
  });
  all("[data-level]").forEach((b) => b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", on);
    shown[b.dataset.level] = on;
    beaching();
    map?.triggerRepaint();
  }));

  const clock = () => ($("[data-clock]").textContent = `13 Nov, ${now()} IST`);
  clock();
  setInterval(() => {
    clock();
    tick();
  }, 5000);
  notices();
  $("#bell").addEventListener("toggle", () => ($("[data-unread]").hidden = true));
  window.drawIcons();
  playIcon();
  list();
  window.autoList($("[data-cases]"));
  hour = nowHour(); // the figures read "now" before the map arrives
  panel();

  /* ---- start: the globe flies in once per browser session ---- */
  const SPIN_FROM = 70;
  let seen = false;
  try {
    seen = sessionStorage.getItem("room-seen") === "1";
    sessionStorage.setItem("room-seen", "1");
  } catch (error) {
    console.warn("session storage unavailable:", error.message);
  }
  try {
    map = new maplibregl.Map({ container: host, style: KIT.style(), center: [SPIN_FROM, 8], zoom: 2,
      attributionControl: false, maxZoom: 10,
      canvasContextAttributes: { preserveDrawingBuffer: snapshot } });
  } catch (error) {
    console.warn("map unavailable:", error.message);
    host.innerHTML = '<p class="offline" role="status">Live map unavailable.</p>';
    show(); // the figures still read +48 h
    document.documentElement.dataset.still = "done";
    return;
  }
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.AttributionControl({ compact: true,
    customAttribution: "Terrain Tiles (AWS Open Data)" }), "top-right");
  map.on("moveend", () => KIT.tidy(map));
  map.once("load", () => {
    host.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    overlay();
    playButton.disabled = slider.disabled = false;
    if (snapshot) {
      show();
      return KIT.whenDrawn(map, () => {
        KIT.freeze(map);
        map = undefined;
        document.documentElement.dataset.still = "done";
      });
    }
    if (seen || still) return show();
    let last;
    let lon = SPIN_FROM;
    const tick = (time) => {
      if (last) lon += (5 * Math.min(time - last, 100)) / 1000;
      last = time;
      map.jumpTo({ center: [lon, 8] });
      spin = requestAnimationFrame(tick);
    };
    spin = requestAnimationFrame(tick);
    timer = setTimeout(() => {
      arrive();
      map.once("moveend", () => {
        places();
        startPlay(nowHour());
      });
      hour = 0;
      map.flyTo({ ...camera(), duration: 3600, curve: 1.3 });
    }, 2500);
  });
  new ResizeObserver(() => {
    if (!map) return;
    map.resize();
    if (arrived && !map.isMoving()) map.jumpTo(camera());
  }).observe(host);
})();
