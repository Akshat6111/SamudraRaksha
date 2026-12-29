/** Colours for the map style and canvas drawing, which cannot use CSS variables. */
export const MAP = {
  land: "#f1ead9",
  coast: "#14566b",
  /** depth or height in metres, then its colour */
  relief: [
    [-4000, "#0c2f55"],
    [-2800, "#104470"],
    [-1500, "#175c85"],
    [-600, "#1f7694"],
    [-150, "#3a95a3"],
    [-30, "#6fb8b6"],
    [-1, "#a5d6cc"],
    [0.5, "#f1ead9"],
    [600, "#e9dfc8"],
    [2000, "#ddd0b4"],
  ],
} as const;

/** The fishing area a fisher picks. */
export const AREA = { fill: "#e3f2f4", fillOpacity: 0.45, line: "#ffffff" } as const;

export const CLOUD = {
  /** from the middle of the 50% area outwards */
  fill: [
    [0, "rgba(206,44,6,1)"],
    [0.5, "rgba(247,104,28,0.96)"],
    [1, "rgba(255,200,112,0.9)"],
  ],
  outline: "#ffb784",
  track: "rgba(255,255,255,0.85)",
  path: "rgba(255,255,255,0.7)",
  zone: "#ffffff",
  route: "rgba(255,255,255,0.9)",
  /** a team's own recorded path: the colour of one's own position */
  swept: "#1668d8",
  ink: "#111214",
} as const;
