/* App lists: keep each row's element across redraws, so AutoAnimate can see it move. */
(() => {
  window.keyedRows = (list, html) => {
    const next = document.createElement("template");
    next.innerHTML = html;
    const old = new Map([...list.children].map((n) => [n.dataset.key, n]));
    [...next.content.children].forEach((fresh, i) => {
      let node = old.get(fresh.dataset.key);
      if (!node) node = fresh;
      else if (node.innerHTML !== fresh.innerHTML) node.innerHTML = fresh.innerHTML;
      old.delete(fresh.dataset.key);
      if (list.children[i] !== node) list.insertBefore(node, list.children[i] || null);
    });
    old.forEach((n) => n.remove());
  };
  window.autoList = (list) => import("https://cdn.jsdelivr.net/npm/@formkit/auto-animate@0.9/index.mjs")
    .then(({ default: autoAnimate }) => autoAnimate(list, { duration: 300, easing: "ease-out" }))
    .catch((error) => console.warn("list animation unavailable:", error.message));
})();
