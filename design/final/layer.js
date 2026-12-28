/* A canvas over a MapLibre map for the drift cloud, tracks and search zones. */
window.KIT.layer = (map, paint) => {
  const host = map.getContainer();
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  map.getCanvasContainer().appendChild(canvas);
  const ctx = canvas.getContext("2d");
  const project = (p) => map.project(p);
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
  const draw = {
    cloud(ring50, ring90) {
      const inner = ring50.map(project);
      const x = inner.reduce((s, p) => s + p.x, 0) / inner.length;
      const y = inner.reduce((s, p) => s + p.y, 0) / inner.length;
      const r = Math.max(...inner.map((p) => Math.hypot(p.x - x, p.y - y)));
      const warm = ctx.createRadialGradient(x, y, 0, x, y, r);
      warm.addColorStop(0, "rgba(206,44,6,0.95)");
      warm.addColorStop(0.5, "rgba(247,104,28,0.9)");
      warm.addColorStop(1, "rgba(255,200,112,0.82)");
      trace(inner);
      ctx.fillStyle = warm;
      ctx.fill();
      trace(ring90.map(project));
      ctx.strokeStyle = "#ffb784";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    },
    line(points, color, width, dash = []) {
      ctx.beginPath();
      points.map(project).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    },
    dot(point, color, radius, label) {
      const p = project(point);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = color === "#fff" ? "#111214" : "#fff";
      ctx.stroke();
      if (!label) return;
      ctx.font = '600 12px "Instrument Sans", sans-serif';
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, p.x + radius + 7, p.y);
    },
    box(zone, letter) {
      const a = project([zone.west, zone.north]);
      const b = project([zone.east, zone.south]);
      ctx.beginPath();
      ctx.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 10);
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(a.x, a.y, 15, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.fillStyle = "#111214";
      ctx.font = '700 15px "Instrument Sans", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(letter, a.x, a.y + 1);
    },
  };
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
    paint(draw);
  });
  map.triggerRepaint();
};
