"use client";

import dynamic from "next/dynamic";

// One download each: a fisher's phone does not fetch the family's screen or the demo's.
// (Splitting works only from a client component.)
export const RealFisher = dynamic(() => import("./real/real-fisher").then((m) => m.RealFisher));
export const RealFamily = dynamic(() => import("./real/real-family").then((m) => m.RealFamily));
export const DemoFisher = dynamic(() => import("./demo/demo-fisher").then((m) => m.DemoFisher));
export const DemoFamily = dynamic(() => import("./demo/demo-family").then((m) => m.DemoFamily));
