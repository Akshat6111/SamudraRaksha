import { describe, expect, it } from "vitest";

import { demoTables, FIELDS } from "./demo";
import { change, search } from "./edit";

describe("the admin tables", () => {
  it("has a value for every column and only known options", () => {
    for (const [id, rows] of Object.entries(demoTables())) {
      const fields = FIELDS[id as keyof typeof FIELDS];
      for (const row of rows) {
        expect(row.values).toHaveLength(fields.length);
        fields.forEach((field, i) => {
          if (field.options) expect(field.options).toContain(row.values[i]);
        });
      }
    }
  });

  it("disables without removing, and enables again", () => {
    const off = change(demoTables(), { kind: "toggle", table: "boats", id: 0 });
    expect(off.boats).toHaveLength(6);
    expect(off.boats[0].disabled).toBe(true);
    expect(change(off, { kind: "toggle", table: "boats", id: 0 }).boats[0].disabled).toBe(false);
  });

  it("adds and edits", () => {
    const values = ["New", "Odisha", ""];
    const added = change(demoTables(), { kind: "add", table: "harbours", values });
    expect(added.harbours.at(-1)).toEqual({ id: 6, values, disabled: false });
    const edited = change(added, { kind: "edit", table: "harbours", id: 6, values: ["X", "", ""] });
    expect(edited.harbours.at(-1)?.values[0]).toBe("X");
  });

  it("finds rows by every word typed", () => {
    const rows = demoTables().users;
    const found = search(rows, "kaki FISHER", (row) => row.values);
    expect(found.map((row) => row.values[0])).toEqual(["Ravi", "Lakshmana"]);
  });
});
