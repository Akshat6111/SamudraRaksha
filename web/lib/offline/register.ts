/** The one service worker: offline pages and push alerts. */
export const registerWorker = () =>
  navigator.serviceWorker.register("/serwist/sw.js", { scope: "/", updateViaCache: "none" });
