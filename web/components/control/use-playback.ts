"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const HOURS_PER_SECOND = 9;

/** The slider's hour and the play button. `hour` is undefined until the person moves it. */
export function usePlayback(last: number, now: number) {
  const [hour, setHour] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const frame = useRef(0);
  const at = Math.min(last, hour ?? now);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    setPlaying(false);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const scrub = useCallback(
    (value: number) => {
      stop();
      setHour(value);
    },
    [stop],
  );
  /** back to following "now", as when another case is picked */
  const reset = useCallback(() => {
    stop();
    setHour(undefined);
  }, [stop]);

  /** play from where the slider is, or from `start`, up to the hour `to` */
  function play(to = last, start?: number) {
    if (playing) return stop();
    const from = start ?? (at >= to ? 0 : at);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setHour(to);
    const started = performance.now();
    setPlaying(true);
    const step = (time: number) => {
      const next = from + (Math.max(0, time - started) / 1000) * HOURS_PER_SECOND;
      setHour(Math.min(to, next));
      if (next >= to) setPlaying(false);
      else frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }

  return { at, playing, play, scrub, reset };
}
