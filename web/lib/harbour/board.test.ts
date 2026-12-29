import { describe, expect, it } from "vitest";

import { boardRows, type BoardTripRow, toBoard } from "./board";
import { demoBoard } from "./demo";

const NOW = Date.parse("2026-12-30T10:00:00+05:30");

const row = (over: Partial<BoardTripRow>): BoardTripRow => ({
  id: "1",
  status: "at_sea",
  crew_count: 4,
  depart_at: "2026-12-30T06:00:00+05:30",
  expected_return_at: "2026-12-30T18:00:00+05:30",
  returned_at: null,
  boat: { reg_no: "AP-1" },
  trip_fixes: [],
  ...over,
});

describe("the harbour board", () => {
  it("counts the demo boats as the mockup does", () => {
    const boats = demoBoard(NOW);
    const counts = (["left", "sea", "back", "late"] as const).map(
      (tab) => boardRows(boats, tab, NOW).length,
    );
    expect(counts).toEqual([6, 3, 2, 2]);
    expect(boardRows(boats, "left", NOW)[0].reg).toBe("DEMO-007");
  });

  it("keeps a boat still out from an earlier day but not one that is long back", () => {
    const old = "2026-12-28T06:00:00+05:30";
    const board = toBoard(
      [
        row({ id: "out", status: "overdue", depart_at: old }),
        row({ id: "back", status: "returned", depart_at: old, returned_at: old }),
        row({ id: "today", status: "returned", depart_at: old, returned_at: row({}).depart_at }),
        row({ id: "planned", status: "planned" }),
        row({ id: "off", status: "cancelled" }),
      ],
      NOW,
    );
    expect(board.map((boat) => [boat.id, boat.status])).toEqual([
      ["out", "late"],
      ["today", "back"],
    ]);
  });

  it("reads the last GPS fix as latitude and longitude", () => {
    const fix = { at: "2026-12-30T09:00:00+05:30", geom: { coordinates: [82.3, 16.9] } };
    const [boat] = toBoard([row({ trip_fixes: [fix as BoardTripRow["trip_fixes"][number]] })], NOW);
    expect(boat.lastFix).toEqual({ at: fix.at, lat: 16.9, lon: 82.3 });
  });
});
