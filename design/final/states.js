/* Each frame is an approved page; the state is laid over it here, so those pages stay as they are. */
(() => {
  window.drawIcons();
  const icon = (name) => window.icon(name);
  const bones = (n, html) => Array.from({ length: n }, () => html).join("");
  const card = (mark, title, text, extra = "", kind = "") =>
    `<div class="st-card ${kind}">${icon(mark)}<h3>${title}</h3><p>${text}</p>${extra}</div>`;
  const each = (doc, selector, fn) => doc.querySelectorAll(selector).forEach(fn);

  const STATES = {
    "room-empty"(doc) {
      each(doc, "[data-cases] li", (li) => li.querySelector(".overdue") && li.remove());
      each(doc, "[data-cases] button", (b) => b.setAttribute("aria-current", "false"));
      doc.querySelector("[data-summary] b").textContent = "0 overdue · 4 at sea · 2 back safe today";
      doc.querySelector("[data-unread]").hidden = true;
      doc.body.classList.add("st-calm");
      doc.querySelector(".stage").insertAdjacentHTML("beforeend", card("circle-check", "All boats accounted for",
        "No boat is overdue. 4 are at sea and due back later today.", "", "good centre"));
      doc.querySelector("[data-panel]").innerHTML = '<p class="nothing">Select a boat in the list to see its trip.</p>';
      doc.querySelector(".tabs").hidden = true;
    },
    "room-offline"(doc) {
      doc.querySelector("main").insertAdjacentHTML("beforebegin",
        `<div class="st-banner" role="status">${icon("cloud")}<b>Live data paused — reconnecting</b>` +
        "<span>Showing what was received at 01:28 IST. Positions may be out of date.</span><i></i></div>");
    },
    "room-failed"(doc) {
      doc.body.classList.add("st-nocloud");
      const retry = '<button type="button" class="st-retry">Retry</button>';
      doc.querySelector(".stage").insertAdjacentHTML("beforeend", card("triangle-alert", "Couldn’t run the forecast",
        "The forecast server did not answer. The last GPS fix is still shown.", retry, "bad centre"));
      doc.querySelector(".area").innerHTML = '<p class="st-none">No likely area yet. Retry the forecast.</p>';
      doc.body.classList.add("st-notime");
    },
    "room-skeleton"(doc) {
      doc.body.classList.add("st-calm", "st-nocloud");
      doc.querySelector("[data-cases]").innerHTML = bones(7, '<li class="st-row"><i></i><i></i></li>');
      doc.querySelector("[data-summary]").innerHTML = '<i class="st-bone" style="width:80%"></i><i class="st-bone" style="width:55%"></i>';
      doc.querySelector("[data-panel]").innerHTML = '<i class="st-bone title"></i><i class="st-bone" style="width:55%"></i>' +
        '<i class="st-bone huge"></i>' + bones(5, '<div class="st-field"><i class="st-bone" style="width:30%"></i><i class="st-bone" style="width:75%"></i></div>');
      doc.querySelector("[data-chip]").hidden = true;
      doc.querySelector(".stage").insertAdjacentHTML("beforeend", '<p class="st-loading" role="status"><i></i>Loading the map…</p>');
    },
    "room-running"(doc) {
      doc.body.classList.add("st-nocloud");
      doc.querySelector(".area").innerHTML = '<small>Likely area (50%)</small><i class="st-bone huge"></i><i class="st-bone" style="width:45%"></i>';
      doc.body.classList.add("st-notime");
      doc.querySelector(".stage").insertAdjacentHTML("beforeend",
        '<div class="st-card running centre" role="status"><h3>Running 5,000 simulated drifts…</h3>' +
        "<p>This usually takes 10–18 seconds. You can keep working.</p><i class=\"st-progress\"></i></div>");
    },
    "harbour-empty"(doc) {
      each(doc, ".tabs em", (n) => (n.textContent = "0"));
      doc.querySelector(".grid").hidden = true;
      doc.querySelector(".grid").insertAdjacentHTML("afterend", card("sailboat", "No boats out today",
        "When a boat from Kakinada starts a trip, it appears here."));
    },
    "team-empty"(doc) {
      doc.body.classList.add("st-nocloud", "st-idle");
      doc.querySelector(".float-head span").textContent = "No zone";
      doc.querySelector(".deck").insertAdjacentHTML("beforeend", card("life-buoy", "No assignment",
        "You will get a notification when the control room gives your team a zone."));
    },
    "signin-error"(doc) {
      doc.querySelector("[data-otp]").hidden = false;
      doc.querySelector("[name=code]").value = "482910";
      doc.querySelector("[data-otp]").classList.add("st-wrong");
      doc.querySelector("[data-form=phone] button").textContent = "Sign in";
      doc.querySelector(".error").innerHTML = `${icon("triangle-alert")}That code didn’t match. Check the SMS and try again, ` +
        'or <a href="#">send a new code</a>.';
    },
    none() {},
  };

  document.querySelectorAll("iframe").forEach((frame) => {
    let applied = false;
    const apply = () => {
      const doc = frame.contentDocument;
      if (applied || !doc || doc.readyState !== "complete" || doc.location.href === "about:blank") return;
      applied = true;
      doc.head.insertAdjacentHTML("beforeend", '<link rel="stylesheet" href="states.css">');
      STATES[frame.dataset.state](doc);
    };
    frame.addEventListener("load", apply);
    apply();
  });

  /* one job at a time, so no more than one live map ever exists */
  const host = document.querySelector("[data-map]");
  const loadFrame = (frame) => new Promise((done) => {
    const needsMap = frame.dataset.src.includes("still=1");
    const timeout = setTimeout(done, 25000);
    const finish = () => {
      clearTimeout(timeout);
      done();
    };
    frame.addEventListener("load", () => {
      const page = frame.contentDocument.documentElement;
      if (!needsMap || page.dataset.still) return finish();
      new MutationObserver((_, watch) => {
        if (!page.dataset.still) return;
        watch.disconnect();
        finish();
      }).observe(page, { attributes: true });
    }, { once: true });
    frame.src = frame.dataset.src;
  });
  const drawPhone = () => new Promise((done) => {
    const map = window.KIT.open({ container: host, style: window.KIT.style(), center: [82.42, 16.86],
      zoom: 8.6, interactive: false, attributionControl: false,
      canvasContextAttributes: { preserveDrawingBuffer: true } });
    if (!map) return done();
    map.on("load", () => {
      const node = document.createElement("div");
      node.className = "me";
      new maplibregl.Marker({ element: node }).setLngLat([82.6, 16.82]).addTo(map);
      window.KIT.whenDrawn(map, () => {
        window.KIT.freeze(map);
        done();
      });
    });
  });

  let queue = Promise.resolve();
  const near = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach(({ target }) => {
      near.unobserve(target);
      queue = queue.then(() => (target === host ? drawPhone() : loadFrame(target)));
    });
  }, { rootMargin: "300px" });
  [...document.querySelectorAll("iframe"), host]
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .forEach((target) => near.observe(target));
})();
