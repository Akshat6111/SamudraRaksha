// The demo admin's made-up tables, as in design/final/admin.html.

export const ADMIN_ROLES = [
  "fisher",
  "family",
  "searcher",
  "harbour_officer",
  "controller",
  "admin",
] as const;
export const BOAT_TYPES = ["outboard", "inboard", "traditional"] as const;
export const STATES = ["Andhra Pradesh", "Odisha"] as const;
export const HARBOUR_NAMES = [
  "Kakinada",
  "Visakhapatnam",
  "Uppada",
  "Antervedi",
  "Paradip",
  "Gopalpur",
] as const;

export type TableId = "users" | "boats" | "harbours";

export type Field = {
  /** also the message key of the column's name */
  id: "name" | "role" | "harbour" | "phone" | "boat" | "owner" | "type" | "state" | "controlPhone";
  options?: readonly string[];
  /** how an option is shown: translated by this message key prefix, else as it is */
  says?: "role" | "boatType";
};

export const FIELDS: Record<TableId, Field[]> = {
  users: [
    { id: "name" },
    { id: "role", options: ADMIN_ROLES, says: "role" },
    { id: "harbour", options: HARBOUR_NAMES },
    { id: "phone" },
  ],
  boats: [
    { id: "boat" },
    { id: "owner" },
    { id: "harbour", options: HARBOUR_NAMES },
    { id: "type", options: BOAT_TYPES, says: "boatType" },
  ],
  harbours: [{ id: "harbour" }, { id: "state", options: STATES }, { id: "controlPhone" }],
};

export type Row = { id: number; values: string[]; disabled: boolean };
export type Tables = Record<TableId, Row[]>;

const rows = (list: string[][]): Row[] =>
  list.map((values, id) => ({ id, values, disabled: false }));

const phone = (end: string) => `+91 00000 00${end}`;

export const demoTables = (): Tables => ({
  users: rows([
    ["Ravi", "fisher", "Kakinada", phone("007")],
    ["Lakshmana", "fisher", "Kakinada", phone("011")],
    ["Padma", "family", "Kakinada", phone("021")],
    ["Patrol boat A", "searcher", "Kakinada", phone("031")],
    ["Demo harbour officer", "harbour_officer", "Kakinada", phone("041")],
    ["Demo control officer", "controller", "Kakinada", phone("051")],
    ["Demo admin", "admin", "Visakhapatnam", phone("061")],
  ]),
  boats: rows([
    ["DEMO-007", "Ravi", "Kakinada", "outboard"],
    ["DEMO-011", "Lakshmana", "Kakinada", "outboard"],
    ["DEMO-003", "Demo owner", "Visakhapatnam", "inboard"],
    ["DEMO-012", "Demo owner", "Uppada", "outboard"],
    ["DEMO-009", "Demo owner", "Antervedi", "traditional"],
    ["DEMO-021", "Demo owner", "Paradip", "inboard"],
  ]),
  harbours: rows(
    HARBOUR_NAMES.map((name, i) => [name, i < 4 ? STATES[0] : STATES[1], phone(`10${i + 1}`)]),
  ),
});
