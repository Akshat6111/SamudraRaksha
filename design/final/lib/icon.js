/* Lucide icons as inline SVG, used by every mockup page. */
window.icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"` +
  ` stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.ICONS[name]}</svg>`;
window.drawIcons = () =>
  document.querySelectorAll("[data-icon]").forEach((n) => (n.innerHTML = window.icon(n.dataset.icon)));
