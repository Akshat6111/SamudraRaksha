/** The made-up boats of the landing page, as in design/final. */
export const HERO_CASES = [
  { id: "DEMO-007", port: "Kakinada", time: "18:00", status: "overdue" },
  { id: "DEMO-003", port: "Visakhapatnam", time: "20:30", status: "sea" },
  { id: "DEMO-012", port: "Uppada", time: "21:00", status: "sea" },
  { id: "DEMO-009", port: "Antervedi", time: "22:00", status: "sea" },
  { id: "DEMO-005", port: "Kakinada", time: "16:40", status: "safe" },
  { id: "DEMO-015", port: "Uppada", time: "17:10", status: "safe" },
] as const;

/** km from Kakinada to the last fix of DEMO-007, from design/final/scripts/build_tide.py. */
export const HOME_KM = 29;
