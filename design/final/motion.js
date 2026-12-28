/* Landing page motion. Everything is visible without this file; it only hides what it is about to
   reveal, and does nothing when motion is reduced or the Motion library did not load. */
(() => {
  const Motion = window.Motion;
  if (!Motion || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const all = (selector) => [...document.querySelectorAll(selector)];
  const ease = [0.22, 1, 0.36, 1];

  /* ---- fade and rise, once; things arriving together are 60 ms apart ---- */
  const targets = all(".huge, .ai h2, .compare figure, .bars > div, .notes p, .how .title, .card, " +
    ".split > div:first-child, .alert .window, .alert li, .family, .planner .head, .plan, " +
    ".proof .title, .sub, .proof-grid > *, footer .wrap > *")
    .filter((n) => n.getBoundingClientRect().top > innerHeight * 0.92);
  const reveal = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach(({ target }, i) => {
      reveal.unobserve(target);
      const delay = i * 0.06;
      Motion.animate(target, { opacity: [0, 1], y: [16, 0] }, { duration: 0.5, delay, ease })
        .then(() => (target.style.opacity = target.style.transform = ""));
      const bar = target.querySelector(":scope > span > i");
      if (bar) Motion.animate(bar, { scaleX: [0, 1] }, { duration: 0.9, delay: delay + 0.15, ease });
    });
  }, { rootMargin: "0px 0px -8% 0px" });
  targets.forEach((n) => {
    n.style.opacity = "0";
    const bar = n.querySelector(":scope > span > i");
    if (bar) bar.style.transform = "scaleX(0)";
    reveal.observe(n);
  });

  /* ---- ocean panels lag the page by up to 30 px ---- */
  all(".art, .family").forEach((panel) => {
    Motion.scroll((progress) => panel.style.setProperty("--par", `${((progress - 0.5) * 60).toFixed(1)}px`),
      { target: panel, offset: ["start end", "end start"] });
  });

  /* ---- particles on the current lines the hero art was painted from ---- */
  const art = document.querySelector(".art");
  const flow = window.FLOW;
  if (!art || !flow) return;
  const canvas = art.insertBefore(document.createElement("canvas"), art.firstChild);
  canvas.className = "drift";
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");
  const dots = flow.lines.map((line) => ({ line, at: Math.random() * (line.p.length / 2 - 1) }));
  let fit;
  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(1.5, devicePixelRatio || 1);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    /* the same "cover, centred" placement as the picture underneath */
    const scale = Math.max(w / flow.w, h / flow.h);
    fit = [ratio * scale, ratio * (w - flow.w * scale) / 2, ratio * (h - flow.h * scale) / 2];
  }).observe(canvas);

  let frame;
  let last = 0;
  function step(time) {
    frame = requestAnimationFrame(step);
    if (!fit || time - last < 33) return; // 30 frames a second is plenty for this speed
    const seconds = Math.min(0.1, (time - last) / 1000);
    last = time;
    const [scale, dx, dy] = fit;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, dx, dy);
    ctx.lineCap = "round";
    ctx.lineWidth = 4.5;
    for (const dot of dots) {
      const { p, s } = dot.line;
      const end = p.length / 2 - 1;
      dot.at = (dot.at + seconds * (0.25 + s * 0.9)) % end;
      const point = (t) => {
        const i = Math.min(end - 1, Math.floor(t));
        return [0, 1].map((d) => p[2 * i + d] + (p[2 * i + 2 + d] - p[2 * i + d]) * (t - i));
      };
      /* fade in at the start of its line and out at the end */
      ctx.strokeStyle = `rgba(226, 248, 240, ${(0.45 * Math.min(1, dot.at, end - dot.at)).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(...point(Math.max(0, dot.at - 0.6)));
      ctx.lineTo(...point(dot.at));
      ctx.stroke();
    }
  }
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry.isIntersecting) frame = requestAnimationFrame(step);
  }).observe(art);
})();
