import {
  Geist,
  Instrument_Sans,
  Noto_Sans_Devanagari,
  Noto_Sans_Oriya,
  Noto_Sans_Telugu,
} from "next/font/google";

// next/font downloads the files at build time and serves them from our own site.
const instrument = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument" });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

// Not preloaded: a browser fetches these only when text in that script is shown.
const telugu = Noto_Sans_Telugu({ preload: false, variable: "--font-telugu" });
const oriya = Noto_Sans_Oriya({ preload: false, variable: "--font-oriya" });
const devanagari = Noto_Sans_Devanagari({ preload: false, variable: "--font-devanagari" });

/** Class names that define the five font variables; put on <html>. */
export const fontVariables = [instrument, geist, telugu, oriya, devanagari]
  .map((font) => font.variable)
  .join(" ");
