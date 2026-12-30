/** The late boat of the landing page. */
export const LATE_BOAT = "Sri Lakshmi";

/** The made-up boats of the landing page, with made-up names. */
export const HERO_CASES = [
  { id: LATE_BOAT, port: "Kakinada", time: "18:00", status: "overdue" },
  { id: "Ganga Devi", port: "Visakhapatnam", time: "20:30", status: "sea" },
  { id: "Matsya Kanya", port: "Uppada", time: "21:00", status: "sea" },
  { id: "Jai Hanuman", port: "Antervedi", time: "22:00", status: "sea" },
  { id: "Durga Bhavani", port: "Kakinada", time: "16:40", status: "safe" },
  { id: "Samudra Rani", port: "Uppada", time: "17:10", status: "safe" },
] as const;

/** km from Kakinada to the late boat's last fix, from design/final/scripts/build_tide.py. */
export const HOME_KM = 29;
