/** a phone that is never touched still gets its map after this */
export const PHONE_WAIT_MS = 8000;
const TOUCHES = ["pointerdown", "touchstart", "scroll", "keydown"] as const;

/**
 * Calls ``go`` once, when a map is worth its cost. A map takes seconds of a slow phone's processor,
 * so on a phone it waits for the first touch or scroll. On a laptop it starts at once, or
 * ``laptopDelayMs`` after the page has loaded. Returns a function that gives up waiting.
 */
export function whenMapWanted(go: () => void, laptopDelayMs?: number): () => void {
  const phone = window.matchMedia("(max-width: 900px)").matches;
  if (!phone && laptopDelayMs === undefined) {
    go();
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener("load", wait);
    TOUCHES.forEach((type) => window.removeEventListener(type, now));
  };
  const now = () => {
    stop();
    go();
  };
  const wait = () => {
    timer = setTimeout(now, phone ? PHONE_WAIT_MS : laptopDelayMs);
  };
  if (document.readyState === "complete") wait();
  else window.addEventListener("load", wait, { once: true });
  if (phone) TOUCHES.forEach((type) => window.addEventListener(type, now, { passive: true }));
  return stop;
}
