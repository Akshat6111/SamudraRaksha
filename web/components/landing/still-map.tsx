"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { SeaMap } from "@/components/map/sea-map";
import { cn } from "@/lib/cn";
import { projector, type Point, type Size } from "@/lib/landing/shapes";
import type { LngLat, Padding } from "@/lib/map/geometry";

/** Small maps are painted one at a time, and never while the page is scrolling. */
let queue: Promise<void> = Promise.resolve();
let scrolledAt = 0;
if (typeof window !== "undefined") {
  window.addEventListener("scroll", () => (scrolledAt = performance.now()), { passive: true });
}
const calm = () =>
  new Promise<void>((done) => {
    const check = () => (performance.now() - scrolledAt > 160 ? done() : setTimeout(check, 80));
    check();
  });
/** a map that never draws must not hold up the others */
const GIVE_UP_MS = 8000;

/**
 * A still picture of the sea with our shapes drawn over it. The shapes need no map, so they are
 * there at once; the basemap is painted when the figure comes near, then its map is removed.
 */
export function StillMap({
  label,
  points,
  padding,
  className,
  children,
}: {
  label: string;
  points: LngLat[];
  padding: Padding;
  className?: string;
  children: (at: (place: LngLat) => Point, size: Size) => ReactNode;
}) {
  const t = useTranslations("common");
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>();
  const [mapped, setMapped] = useState<Size>();
  const drawn = useRef<() => void>(undefined);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let wait: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(([entry]) => {
      const next = {
        width: Math.round(entry.contentRect.width),
        height: Math.round(entry.contentRect.height),
      };
      clearTimeout(wait);
      // the first size at once; later ones when the window has stopped moving
      wait = setTimeout(() => setSize(next), size === undefined ? 0 : 250);
      setSize((current) => current ?? next);
    });
    observer.observe(node);
    return () => {
      clearTimeout(wait);
      observer.disconnect();
    };
    // the observer is made once; `size` only chooses its first delay
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const key = size ? `${size.width}x${size.height}` : "";
  useEffect(() => {
    const node = host.current;
    if (!node || !size || !size.width) return;
    let gone = false;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        queue = queue.then(async () => {
          await calm();
          if (gone) return;
          await new Promise<void>((done) => {
            drawn.current = done;
            setTimeout(done, GIVE_UP_MS);
            setMapped(size);
          });
        });
      },
      { rootMargin: "300px" },
    );
    near.observe(node);
    return () => {
      gone = true;
      near.disconnect();
      drawn.current?.();
    };
    // a new size means a new picture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div ref={host} className={cn("bg-sea-map relative isolate overflow-hidden", className)}>
      {mapped && (
        <SeaMap
          key={`${mapped.width}x${mapped.height}`}
          label={label}
          unavailableLabel={t("noMap")}
          className="absolute! inset-0"
          points={points}
          padding={padding}
          still
          onDrawn={() => drawn.current?.()}
        />
      )}
      {size && (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${size.width} ${size.height}`}
          className="pointer-events-none absolute inset-0 z-[1] size-full text-[12.5px] font-medium"
        >
          {children(projector(size, points, padding), size)}
        </svg>
      )}
    </div>
  );
}
