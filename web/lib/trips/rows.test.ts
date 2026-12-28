import { describe, expect, it } from "vitest";

import { type BoatRow, pointText, polygonText, toLive, type TripRow } from "./rows";

const trip = (over: Partial<TripRow> = {}): TripRow => ({
  id: "t1",
  boat_id: "b1",
  status: "at_sea",
  crew_count: 4,
  depart_at: "2027-01-01T00:00:00Z",
  expected_return_at: "2027-01-01T10:00:00Z",
  returned_at: null,
  trip_fixes: [{ at: "2027-01-01T01:00:00Z", geom: { coordinates: [83.4, 17.6] } }],
  cases: [],
  ...over,
});

const boat = (trips: TripRow[], harbour = true): BoatRow => ({
  id: "b1",
  reg_no: "DEMO-001",
  name: "Demo Boat 1",
  harbour: harbour ? { id: "h", name: "Kakinada", geom: { coordinates: [82.2, 16.9] } } : null,
  trips,
});

const searched = (status: "open" | "closed") => [
  { status, opened_at: "2027-01-01T11:00:00Z", family_reported_at: null },
];

describe("database rows", () => {
  it("become a boat, its latest trip and the last position", () => {
    const live = toLive([boat([trip()])]);
    expect(live.boats[0].harbour.at).toEqual([82.2, 16.9]);
    expect(live.trips[0].lastFix?.position).toEqual([83.4, 17.6]);
    expect(live.cases).toEqual({});
  });

  it("leave out a boat with no harbour", () => {
    expect(toLive([boat([trip()], false)]).boats).toEqual([]);
  });

  it("show a closed case only once the trip is over", () => {
    const open = toLive([boat([trip({ status: "overdue", cases: searched("closed") })])]);
    expect(open.cases).toEqual({});
    const over = toLive([boat([trip({ status: "returned", cases: searched("closed") })])]);
    expect(over.cases.t1.openedAt).toBe("2027-01-01T11:00:00Z");
  });

  it("write points and closed polygons with their coordinate system", () => {
    expect(pointText([83.4, 17.6])).toBe("SRID=4326;POINT(83.4 17.6)");
    expect(
      polygonText([
        [1, 2],
        [3, 4],
        [5, 6],
      ]),
    ).toBe("SRID=4326;POLYGON((1 2,3 4,5 6,1 2))");
  });
});
