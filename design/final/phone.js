/* Every phone screen on one board: officer control room, fisherman app, family app. */
(() => {
  const { case: ai, harbours } = window.TIDE;
  const KIT = window.KIT;
  const icon = (name) => window.icon(name);
  const number = (n) => Math.round(n).toLocaleString("en-US");
  const at = (name) => {
    const h = harbours.find((x) => x.name === name);
    return [h.lon, h.lat];
  };

  /* ---- words ---- */
  const KEYS = ("name ravi harbour today safe careful danger waves wind unofficial check start phoneAsk code next " +
    "crew backBy area confirm atSea sent offline imBack welcome told newTrip late backSafe due opened home call").split(" ");
  const rows = {
    en: ["English", "Ravi", "Kakinada", "Sea today", "SAFE", "CAREFUL", "DANGER", "Waves", "Wind",
      "Not an official warning", "Check INCOIS / IMD", "Start trip", "Your phone number", "Code from SMS", "Continue",
      "Crew", "Back by", "Fishing area", "Confirm trip", "At sea", "Location sent 2 min ago",
      "No signal — will send when back", "I’m back safe", "Welcome back", "Family and harbour told", "New trip",
      "Late", "Back safe", "Due back 18:00", "Search started 18:30", "Kakinada harbour, 21:10", "Call control room"],
    te: ["తెలుగు", "రవి", "కాకినాడ", "ఈ రోజు సముద్రం", "సురక్షితం", "జాగ్రత్త", "ప్రమాదం", "అలలు", "గాలి",
      "ఇది అధికారిక హెచ్చరిక కాదు", "INCOIS / IMD చూడండి", "ప్రయాణం మొదలుపెట్టు", "మీ ఫోన్ నంబర్", "SMS కోడ్", "ముందుకు",
      "సిబ్బంది", "తిరిగి రాక", "చేపలు పట్టే ప్రాంతం", "ప్రయాణం నిర్ధారించు", "సముద్రంలో ఉన్నారు", "స్థానం 2 నిమిషాల క్రితం పంపాం",
      "సిగ్నల్ లేదు — రాగానే పంపుతాం", "క్షేమంగా వచ్చాను", "స్వాగతం", "కుటుంబానికి, హార్బర్‌కు తెలిపాం", "కొత్త ప్రయాణం",
      "ఆలస్యం", "క్షేమంగా వచ్చారు", "తిరిగి రాక 18:00", "వెతుకులాట 18:30కి మొదలైంది", "కాకినాడ హార్బర్, 21:10", "కంట్రోల్ రూమ్‌కు కాల్"],
    or: ["ଓଡ଼ିଆ", "ରବି", "କାକିନାଡ଼ା", "ଆଜି ସମୁଦ୍ର", "ସୁରକ୍ଷିତ", "ସାବଧାନ", "ବିପଦ", "ଢେଉ", "ପବନ",
      "ଏହା ସରକାରୀ ଚେତାବନୀ ନୁହେଁ", "INCOIS / IMD ଦେଖନ୍ତୁ", "ଯାତ୍ରା ଆରମ୍ଭ କରନ୍ତୁ", "ଆପଣଙ୍କ ଫୋନ ନମ୍ବର", "SMS କୋଡ", "ଆଗକୁ",
      "ନାବିକ", "ଫେରିବା ସମୟ", "ମାଛ ଧରା ଅଞ୍ଚଳ", "ଯାତ୍ରା ନିଶ୍ଚିତ କରନ୍ତୁ", "ସମୁଦ୍ରରେ ଅଛନ୍ତି", "2 ମିନିଟ ପୂର୍ବେ ସ୍ଥାନ ପଠାଗଲା",
      "ସିଗନାଲ ନାହିଁ — ଫେରିଲେ ପଠାଯିବ", "ମୁଁ ସୁରକ୍ଷିତ ଫେରିଲି", "ସ୍ୱାଗତ", "ପରିବାର ଓ ବନ୍ଦରକୁ ଜଣାଗଲା", "ନୂଆ ଯାତ୍ରା",
      "ବିଳମ୍ବ", "ସୁରକ୍ଷିତ ଫେରିଛନ୍ତି", "ଫେରିବା ସମୟ 18:00", "ଖୋଜା 18:30ରେ ଆରମ୍ଭ ହେଲା", "କାକିନାଡ଼ା ବନ୍ଦର, 21:10", "କଣ୍ଟ୍ରୋଲ ରୁମକୁ କଲ୍"],
    hi: ["हिन्दी", "रवि", "काकीनाडा", "आज का समुद्र", "सुरक्षित", "सावधान", "खतरा", "लहरें", "हवा",
      "यह सरकारी चेतावनी नहीं है", "INCOIS / IMD देखें", "यात्रा शुरू करें", "आपका फ़ोन नंबर", "SMS कोड", "आगे",
      "मछुआरे", "वापसी", "मछली पकड़ने का इलाका", "यात्रा पक्की करें", "समुद्र में", "जगह 2 मिनट पहले भेजी गई",
      "सिग्नल नहीं — लौटने पर भेजेंगे", "मैं सुरक्षित लौट आया", "वापसी पर स्वागत", "परिवार और बंदरगाह को बता दिया", "नई यात्रा",
      "देर हो गई", "सुरक्षित लौट आए", "वापसी 18:00", "18:30 पर खोज शुरू हुई", "काकीनाडा बंदरगाह, 21:10", "कंट्रोल रूम को कॉल करें"],
  };
  const WORDS = Object.fromEntries(Object.entries(rows).map(([lang, list]) =>
    [lang, Object.fromEntries(KEYS.map((key, i) => [key, list[i]]))]));
  let lang = "en";
  const w = (key) => `<span data-w="${key}">${WORDS[lang][key]}</span>`;
  const langs = () => `<div class="langs" role="group" aria-label="Language">` +
    Object.entries(WORDS).map(([code, t]) =>
      `<button type="button" data-lang="${code}" lang="${code}" aria-pressed="${code === lang}">${t.name}</button>`).join("") +
    "</div>";

  /* ---- frame ---- */
  function phone(row, caption, kind, time, html) {
    const figure = document.createElement("figure");
    figure.innerHTML = `<div class="phone ${kind}"><div class="statusbar"><b>${time}</b>` +
      `<span aria-hidden="true"><i></i><i></i><i></i><em></em></span></div>${html}<div class="homebar"></div></div>` +
      `<figcaption>${caption}</figcaption>`;
    document.querySelector(`[data-row=${row}]`).appendChild(figure);
    return figure.firstElementChild;
  }

  /* ---- officer ---- */
  const shapes = ai.frames.map((f) => ({ 50: KIT.smooth(f.ring50), 90: KIT.smooth(f.ring90) }));
  const start = Date.UTC(2024, 10, 12, 17, 30);
  let hour = 48;
  const stamp = () => new Date(start + hour * 3600000).toLocaleString("en-GB",
    { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

  const timeline = `<div class="scrub"><button type="button" data-play aria-label="Play">${icon("play")}</button>` +
    `<input type="range" min="0" max="72" value="48" data-slider aria-label="Hours after the last GPS fix">` +
    `<output data-hour>+48 h</output></div>`;
  const chip = `<div class="float chip-main"><i></i><b>DEMO-007</b> · Overdue</div>`;
  const menuButton = `<button type="button" class="float round" data-menu aria-label="Cases">${icon("list")}</button>`;

  const facts = `<dl>` + [
    ["Last GPS fix", `17:30, 12 Nov · 16.838° N, 82.508° E`], ["Boat", "Fibre boat, outboard engine"],
    ["Home harbour", "Kakinada"], ["Crew", "Ravi (owner), Suresh, Nagesh, Appa Rao"], ["Owner phone", "+91 00000 00007"],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("") + "</dl>";
  const planRows = ai.before.plan.teams.map((t, i) =>
    `<li><i>${"ABC"[i]}</i><b>${t.name}<small>${t.hours} h sweep</small></b><strong>${Math.round(100 * t.success)}%</strong></li>`).join("");
  const TABS = {
    Case: facts,
    "Search plan": `<ul class="teams">${planRows}</ul><p class="fine">${Math.round(100 * ai.before.plan.success)}% chance that any team finds the boat. ` +
      `The model’s own estimate for this demo.</p>`,
    Alerts: `<ul class="feed">` + [["sailboat", "Boat owner", "Push delivered"], ["users", "Family", "Push delivered"],
      ["anchor", "Harbour officer", "In app"], ["radio", "Control room", "In app"]].map(([i, who, how]) =>
      `<li>${icon(i)}<b>${who}<small>${how}</small></b><time>18:30</time></li>`).join("") + "</ul>",
    Log: `<ul class="feed">` + ["Search plan created", "AI forecast run", "Search case opened", "Marked overdue"].map((what) =>
      `<li><b>${what}<small>Demo log</small></b><time>18:30</time></li>`).join("") + "</ul>",
  };
  const sheet = (open) => `<div class="sheet${open ? " open" : ""}">` +
    `<button type="button" class="grab" data-grab aria-label="Show or hide details" aria-expanded="${open}"><i></i></button>` +
    `<div class="head"><div><span class="pill late">${icon("triangle-alert")}Overdue</span>` +
    `<p class="since">Overdue for <b>7 h 4 m</b></p></div>` +
    `<div class="km"><p><b data-area></b> km²</p><small>likely area (50%) · <span data-stamp></span></small></div></div>` +
    `<div class="more"><div class="tabs" role="tablist">` + Object.keys(TABS).map((name, i) =>
      `<button type="button" role="tab" data-tab="${name}" aria-selected="${i === 0}">${name}</button>`).join("") +
    `</div><div class="tabbody" data-body>${TABS.Case}</div>` +
    `<div class="buttons"><button type="button" class="big dark">${icon("phone")}Call owner</button>` +
    `<button type="button" class="big line" data-safe>Mark back safe</button></div></div></div>`;

  const CASES = [["007", "overdue", "Kakinada · due 18:00"], ["011", "overdue", "Kakinada · due 05:30"],
    ["003", "sea", "Visakhapatnam · due 20:30"], ["012", "sea", "Uppada · due 21:00"], ["009", "sea", "Antervedi · due 22:00"],
    ["005", "safe", "Kakinada · in at 16:40"], ["015", "safe", "Uppada · in at 17:10"]];
  const NAMES = { overdue: "Overdue", sea: "At sea", safe: "Back safe" };
  const drawer = (open) => `<div class="scrim${open ? " open" : ""}" data-menu></div><nav class="drawer${open ? " open" : ""}" aria-label="Cases">` +
    `<header><b>Cases</b><button type="button" data-menu aria-label="Close">${icon("x")}</button></header>` +
    `<div class="filters" role="group" aria-label="Filter">` + [["all", "All"], ["overdue", "Overdue"], ["sea", "At sea"], ["safe", "Back safe"]]
      .map(([k, n], i) => `<button type="button" data-filter="${k}" aria-pressed="${i === 0}">${n}</button>`).join("") +
    `</div><ul>` + CASES.map(([id, status, line], i) =>
      `<li data-status="${status}" class="${i ? "" : "on"}"><b>DEMO-${id}</b><span class="${status}">${NAMES[status]}</span><small>${line}</small></li>`).join("") +
    `</ul><p class="fine">2 overdue · 3 at sea · 2 back safe today</p></nav>`;

  const officer = [["Map · sheet collapsed", false, false], ["Sheet expanded", true, false], ["Case list", false, true]]
    .map(([caption, open, menu]) => phone("officer", caption, "officer", "01:34",
      `<div class="map" data-map="drift"></div>${menuButton}${chip}${timeline}${sheet(open)}${drawer(menu)}`));

  /* ---- fisherman ---- */
  const big = (name, key, kind = "dark", extra = "") =>
    `<button type="button" class="big ${kind}" ${extra}>${icon(name)}${w(key)}</button>`;
  const bar = (title) => `<div class="titlebar"><span class="back">${icon("chevron-right")}</span><h3>${w(title)}</h3></div>`;

  phone("fisher", "Sign in", "app", "05:48",
    `<div class="screen">${langs()}<div class="mark"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="14" cy="14" r="12"/><path d="M5 16c3-3 6 3 9 0s6 3 9 0"/></svg>SamudraRaksha</div>` +
    `<label>${w("phoneAsk")}</label><div class="number"><span>+91</span>00000 00007</div>` +
    `<label>${w("code")}</label><div class="otp"><i>4</i><i>8</i><i>2</i><i>9</i><i class="next"></i><i></i></div>` +
    `<div class="end">${big("arrow-right", "next")}</div></div>`);

  const home = phone("fisher", "Home · tap a level to preview it", "app", "05:50",
    `<div class="screen">${langs()}<p class="hello">${w("harbour")} · ${w("today")}</p>` +
    `<div class="risk" data-risk="safe"><span data-risk-icon>${icon("shield-check")}</span><b data-risk-word>${w("safe")}</b>` +
    `<div class="conditions"><p>${icon("waves")}<strong data-waves>0.8 m</strong>${w("waves")}</p><p>${icon("wind")}<strong data-wind>14 km/h</strong>${w("wind")}</p></div></div>` +
    `<div class="levels3">` + ["safe", "careful", "danger"].map((k, i) =>
      `<button type="button" data-level="${k}" aria-pressed="${!i}">${w(k)}</button>`).join("") + "</div>" +
    `<p class="warn">${w("unofficial")} — <a href="https://incois.gov.in" target="_blank" rel="noopener">${w("check")}</a></p>` +
    `<div class="end">${big("sailboat", "start")}</div></div>`);

  phone("fisher", "Start trip", "app", "05:52",
    `<div class="screen">${bar("start")}<label>${icon("users")}${w("crew")}</label>` +
    `<div class="stepper"><button type="button" data-step="-1" aria-label="Fewer">${icon("minus")}</button><b data-crew>4</b>` +
    `<button type="button" data-step="1" aria-label="More">${icon("plus")}</button></div>` +
    `<label>${icon("clock")}${w("backBy")}</label><div class="times">` + ["16:00", "18:00", "21:00"].map((t) =>
      `<button type="button" data-time aria-pressed="${t === "18:00"}">${t}</button>`).join("") + "</div>" +
    `<label>${icon("map-pin")}${w("area")}</label><div class="mini" data-map="area"></div>` +
    `<div class="end">${big("check", "confirm")}</div></div>`);

  const atSea = (caption, time, signal) => phone("fisher", caption, "app", time,
    `<div class="screen"><p class="hello">${w("atSea")}</p><div class="due"><small>${w("backBy")}</small><b>18:00</b></div>` +
    `<div class="gps ${signal ? "" : "off"}">${icon(signal ? "navigation" : "cloud")}<p>${w(signal ? "sent" : "offline")}</p></div>` +
    `<div class="mini tall" data-map="own"></div><div class="end">${big("circle-check", "imBack", "safe huge")}</div></div>`);
  atSea("At sea", "11:20", true);
  atSea("At sea · no signal", "14:05", false);

  phone("fisher", "Back safe", "app calm", "17:40",
    `<div class="screen centre"><span class="tick">${icon("check")}</span><h3>${w("welcome")}, ${w("ravi")}</h3>` +
    `<p>${w("told")}</p><time>17:40</time><div class="end">${big("sailboat", "newTrip", "light")}</div></div>`);

  /* ---- family ---- */
  [["At sea", "sea", "sailboat", "atSea", "due", "14:05"], ["Late", "late", "triangle-alert", "late", "opened", "18:42"],
    ["Back safe", "safe", "circle-check", "backSafe", "home", "21:10"]].forEach(([caption, state, mark, title, line, time]) =>
    phone("family", caption, `app status ${state}`, time,
      `<div class="screen centre">${langs()}<span class="tick">${icon(mark)}</span><small>${w("ravi")}</small><h3>${w(title)}</h3>` +
      `<strong>${time}</strong><p>${w(line)}</p><div class="end">${big("phone", "call", state === "sea" ? "dark" : "light")}</div></div>`));

  /* ---- maps ---- */
  const redraw = [];
  function marker(map, className, text, lngLat, options = {}) {
    const node = document.createElement("div");
    node.className = className;
    node.textContent = text;
    return new maplibregl.Marker({ element: node, ...options }).setLngLat(lngLat).addTo(map);
  }

  function drift(map, host, expanded) {
    const canvas = document.createElement("canvas");
    canvas.className = "cloud";
    map.getCanvasContainer().appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const trace = (points) => {
      const mid = (i) => [0, 1].map((d) => {
        const a = points[i % points.length];
        const b = points[(i + 1) % points.length];
        return d ? (a.y + b.y) / 2 : (a.x + b.x) / 2;
      });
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
      ctx.setLineDash([]);
    };
    const middle = (ring) => [0, 1].map((d) => ring.reduce((s, p) => s + p[d], 0) / ring.length);
    map.on("render", () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(host.clientWidth * ratio);
      const h = Math.round(host.clientHeight * ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const project = (p) => map.project(p);
      const now = shapes[hour];
      line(ai.track.map(project), "rgba(255,255,255,0.85)", 1.5);
      if (hour) {
        const inner = now[50].map(project);
        const c = middle(now[50]);
        const centre = project(c);
        const r = Math.max(...inner.map((p) => Math.hypot(p.x - centre.x, p.y - centre.y)));
        const warm = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, r);
        warm.addColorStop(0, "rgba(206,44,6,1)");
        warm.addColorStop(0.5, "rgba(247,104,28,0.96)");
        warm.addColorStop(1, "rgba(255,200,112,0.9)");
        trace(inner);
        ctx.fillStyle = warm;
        ctx.fill();
        line([ai.fix, ...shapes.slice(1, hour).map((s) => middle(s[50])), c].map(project), "rgba(255,255,255,0.7)", 2.2, [0.1, 6]);
        trace(now[90].map(project));
        ctx.strokeStyle = "#ffb784";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
    marker(map, "mk-boat", "", ai.fix);
    marker(map, "mk-tag", "last fix 17:30", ai.fix, { anchor: "right", offset: [-12, 0] });
    const points = shapes.slice(0, 49).flatMap((s) => [...s[50], ...s[90]]).concat([ai.fix]);
    map.jumpTo(KIT.fit(host, points, expanded ? { top: 110, bottom: 580, side: 60 } : { top: 130, bottom: 270, side: 40 }));
  }

  function liveMap(host) {
    const kind = host.dataset.map;
    const map = KIT.open({ container: host, style: KIT.style(), center: [82.6, 16.6], zoom: 7.2,
      interactive: false, attributionControl: false, fadeDuration: 0 });
    map?.on("load", () => {
      if (kind === "drift") return drift(map, host, host.parentElement.querySelector(".sheet").classList.contains("open"));
      map.jumpTo({ center: [82.42, 16.86], zoom: kind === "area" ? 8.2 : 8.6 });
      marker(map, "mk town west", "Kakinada", at("Kakinada"), { anchor: "right" });
      if (kind === "area") marker(map, "ground", "", [82.62, 16.78]);
      else marker(map, "me", "", [82.6, 16.82]);
    });
    return map;
  }
  /* each live map holds a graphics context, so phones far off screen give theirs back */
  const live = new Map();
  const wanted = new Set();
  let settling;
  async function settle() {
    await KIT.calm();
    for (const [host, { map, repaint }] of live) {
      if (wanted.has(host)) continue;
      redraw.splice(redraw.indexOf(repaint), 1);
      map.remove();
      live.delete(host);
    }
    const next = [...wanted].find((host) => !live.has(host));
    if (!next) return (settling = undefined);
    const map = liveMap(next);
    if (!map) {
      nearby.unobserve(next); // it already says the map is unavailable
      wanted.delete(next);
      return settle();
    }
    const repaint = () => map.triggerRepaint();
    redraw.push(repaint);
    live.set(next, { map, repaint });
    map.once("idle", () => (settling = settle())); // one at a time
  }
  const nearby = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => wanted[isIntersecting ? "add" : "delete"](target));
    settling ||= settle();
  }, { rootMargin: "200px" });
  document.querySelectorAll("[data-map]").forEach((host) => nearby.observe(host));

  /* ---- wiring ---- */
  let playing;
  function paint() {
    document.querySelectorAll("[data-hour]").forEach((n) => (n.textContent = `+${hour} h`));
    document.querySelectorAll("[data-slider]").forEach((n) => (n.value = hour));
    document.querySelectorAll("[data-area]").forEach((n) => (n.textContent = number(ai.frames[hour].area50)));
    document.querySelectorAll("[data-stamp]").forEach((n) => (n.textContent = stamp()));
    redraw.forEach((f) => f());
  }
  function stop() {
    clearInterval(playing);
    playing = undefined;
    document.querySelectorAll("[data-play]").forEach((n) => (n.innerHTML = icon("play")));
  }
  const press = (scope, selector, on) =>
    scope.querySelectorAll(selector).forEach((b) => b.setAttribute("aria-pressed", b === on));
  const RISK = { safe: ["shield-check", "0.8 m", "14 km/h"], careful: ["triangle-alert", "1.9 m", "31 km/h"],
    danger: ["octagon-x", "3.2 m", "52 km/h"] };

  document.addEventListener("input", (event) => {
    if (!event.target.matches("[data-slider]")) return;
    stop();
    hour = Number(event.target.value);
    paint();
  });
  document.addEventListener("click", (event) => {
    const b = event.target.closest("button, [data-menu]");
    if (!b) return;
    const screen = b.closest(".phone");
    const d = b.dataset;
    if (d.lang) {
      lang = d.lang;
      document.querySelectorAll("[data-w]").forEach((n) => (n.textContent = WORDS[lang][n.dataset.w]));
      document.querySelectorAll("[data-lang]").forEach((n) => n.setAttribute("aria-pressed", n.dataset.lang === lang));
    } else if (d.level) {
      const [mark, waves, wind] = RISK[d.level];
      press(home, "[data-level]", b);
      home.querySelector("[data-risk]").dataset.risk = d.level;
      home.querySelector("[data-risk-icon]").innerHTML = icon(mark);
      home.querySelector("[data-risk-word]").innerHTML = w(d.level);
      home.querySelector("[data-waves]").textContent = waves;
      home.querySelector("[data-wind]").textContent = wind;
    } else if ("menu" in d) {
      screen.querySelectorAll(".drawer, .scrim").forEach((n) => n.classList.toggle("open"));
    } else if ("grab" in d) {
      b.setAttribute("aria-expanded", screen.querySelector(".sheet").classList.toggle("open"));
    } else if (d.tab) {
      screen.querySelectorAll("[data-tab]").forEach((n) => n.setAttribute("aria-selected", n === b));
      screen.querySelector("[data-body]").innerHTML = TABS[d.tab];
    } else if (d.filter) {
      press(screen, "[data-filter]", b);
      screen.querySelectorAll("li[data-status]").forEach((li) => (li.hidden = d.filter !== "all" && li.dataset.status !== d.filter));
    } else if ("safe" in d) {
      screen.insertAdjacentHTML("beforeend",
        '<div class="confirm" role="alertdialog" aria-modal="true" aria-label="Close this rescue case?">' +
        '<div><h2>Close this rescue case?</h2><p>DEMO-007 will be marked back safe.</p>' +
        '<footer><button type="button" data-answer="no">Keep open</button>' +
        '<button type="button" class="yes" data-answer="yes">Mark back safe</button></footer></div></div>');
      screen.querySelector("[data-answer=no]").focus();
    } else if (d.answer) {
      if (d.answer === "yes") screen.querySelector("[data-safe]").textContent = "Marked back safe (demo)";
      b.closest(".confirm").remove();
    } else if (d.step) {
      const n = screen.querySelector("[data-crew]");
      n.textContent = Math.max(1, Math.min(12, Number(n.textContent) + Number(d.step)));
    } else if ("time" in d) {
      press(screen, "[data-time]", b);
    } else if ("play" in d) {
      if (playing) return stop();
      if (hour >= 72) hour = 0;
      playing = setInterval(() => {
        hour += 1;
        paint();
        if (hour >= 72) stop();
      }, 110);
      document.querySelectorAll("[data-play]").forEach((n) => (n.innerHTML = icon("pause")));
    }
  });
  paint();
})();
