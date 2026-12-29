// Changes to the admin's tables. Nothing is ever removed: a row is disabled and kept.

import type { Row, TableId, Tables } from "./demo";

export type Change =
  | { kind: "add"; table: TableId; values: string[] }
  | { kind: "edit"; table: TableId; id: number; values: string[] }
  | { kind: "toggle"; table: TableId; id: number };

export function change(tables: Tables, how: Change): Tables {
  const rows = tables[how.table];
  const next: Row[] =
    how.kind === "add"
      ? [...rows, { id: rows.length, values: how.values, disabled: false }]
      : rows.map((row) => {
          if (row.id !== how.id) return row;
          return how.kind === "edit"
            ? { ...row, values: how.values }
            : { ...row, disabled: !row.disabled };
        });
  return { ...tables, [how.table]: next };
}

/** Rows with every typed word somewhere in them, as the words are shown on screen. */
export function search(rows: Row[], query: string, shown: (row: Row) => string[]): Row[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const text = shown(row).join(" ").toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}
