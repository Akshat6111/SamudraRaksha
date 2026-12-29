// Made-up boats for the demo harbour officer, as in design/final/harbour.html.

import type { BoardBoat, BoardStatus } from "./board";

export const DEMO_HARBOUR = "Kakinada";

const DAY_MS = 24 * 3_600_000;
const IST_MS = 5.5 * 3_600_000;

/** `clock` in India on the day of `now`, `back` days earlier. */
function at(now: number, clock: string, back = 0): string {
  const [hours, minutes] = clock.split(":").map(Number);
  const midnight = Math.floor((now + IST_MS) / DAY_MS) * DAY_MS - IST_MS;
  return new Date(midnight - back * DAY_MS + (hours * 60 + minutes) * 60_000).toISOString();
}

type Row = [string, string | number, string, string, BoardStatus, number?];

const ROWS: Row[] = [
  ["007", "Ravi, Suresh, Nagesh, Appa Rao", "06:10", "18:00", "late"],
  ["011", "Lakshmana, Babu, Sattibabu", "16:00", "05:30", "late", 1],
  ["022", 4, "05:40", "19:30", "sea"],
  ["024", 3, "07:05", "20:00", "sea"],
  ["026", 5, "04:55", "21:30", "sea"],
  ["005", 4, "03:30", "17:00", "back"],
  ["017", 6, "04:10", "15:00", "back"],
];

export const demoBoard = (now: number): BoardBoat[] =>
  ROWS.map(([id, crew, left, due, status, back = 0]) => ({
    id,
    reg: `DEMO-${id}`,
    crew,
    departAt: at(now, left, back),
    dueAt: at(now, due),
    status,
  }));
