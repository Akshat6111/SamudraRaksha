"use client";

/*
 * All of the landing page's added motion. To remove it: delete this file, its <LandingMotion /> in
 * app/page.tsx and the "landing motion" block in app/globals.css. The page needs none of them: the
 * server sends every section visible and every number final, and this only hides what is still
 * below the screen so it can bring it in.
 */
import { animate } from "motion/mini";
import { useEffect } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;
const RISE_PX = 16;
const COUNT_MS = 1600;

/** Count a number up from zero to the value it already shows. */
function countUp(node: HTMLElement) {
  const target = node.dataset.count!;
  const end = Number(target.replaceAll(",", ""));
  let frame = 0;
  const started = performance.now();
  const step = (time: number) => {
    const part = Math.min(1, Math.max(0, time - started) / COUNT_MS);
    node.textContent = Math.round(end * (1 - (1 - part) ** 4)).toLocaleString("en-US");
    if (part < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(frame);
    node.textContent = target;
  };
}

/** Fade and rise once, bars growing and the big number counting as their section arrives. */
function reveal() {
  const undo: (() => void)[] = [];
  const below = [...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter(
    (node) => node.getBoundingClientRect().top > window.innerHeight * 0.92,
  );
  const observer = new IntersectionObserver(
    (entries) => {
      entries
        .filter((entry) => entry.isIntersecting)
        .forEach(({ target }, i) => {
          const node = target as HTMLElement;
          observer.unobserve(node);
          const delay = i * 0.06;
          animate(
            node,
            { opacity: [0, 1], transform: [`translateY(${RISE_PX}px)`, "translateY(0px)"] },
            { duration: 0.5, delay, ease: EASE },
          ).then(() => (node.style.opacity = node.style.transform = ""));
          const bar = node.querySelector<HTMLElement>("[data-bar]");
          if (bar) {
            animate(
              bar,
              { transform: ["scaleX(0)", "scaleX(1)"] },
              { duration: 0.9, delay: delay + 0.15, ease: EASE },
            ).then(() => (bar.style.transform = ""));
          }
          const count = node.querySelector<HTMLElement>("[data-count]");
          if (count) undo.push(countUp(count));
        });
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  for (const node of below) {
    node.style.opacity = "0";
    const bar = node.querySelector<HTMLElement>("[data-bar]");
    if (bar) bar.style.transform = "scaleX(0)";
    observer.observe(node);
  }
  return () => {
    observer.disconnect();
    undo.forEach((stop) => stop());
    for (const node of below) {
      node.style.opacity = node.style.transform = "";
      const bar = node.querySelector<HTMLElement>("[data-bar]");
      if (bar) bar.style.transform = "";
    }
  };
}

export function LandingMotion() {
  useEffect(() => {
    const bar = document.querySelector("[data-topbar]");
    const stuck = () => bar?.toggleAttribute("data-stuck", window.scrollY > 8);
    stuck();
    window.addEventListener("scroll", stuck, { passive: true });

    // a change of the setting during a visit is honoured at once
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stop = still.matches ? undefined : reveal();
    const change = () => {
      stop?.();
      stop = still.matches ? undefined : reveal();
    };
    still.addEventListener("change", change);
    return () => {
      window.removeEventListener("scroll", stuck);
      still.removeEventListener("change", change);
      stop?.();
    };
  }, []);
  return null;
}
