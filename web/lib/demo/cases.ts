import type { BoatStatus } from "@/components/ui/status-tag";
import type { LngLat } from "@/lib/map/geometry";

/** The made-up boats of the demo replay. None of this is a real boat or person. */
export type DemoCase = {
  id: string;
  status: BoatStatus;
  region: "andhra" | "odisha";
  port: string;
  /** clock times in India on the replay's day */
  due?: string;
  backAt?: string;
  overdueSince?: string;
  forecast?: "ai" | "physics";
  /** last known position of a boat without a forecast */
  at?: LngLat;
  owner?: string;
  crew?: string[];
};

/** The moment the replay is stopped at: 13 Nov 2024, 01:34 in India. */
export const DEMO_NOW = Date.parse("2024-11-12T20:04:00Z");

export const CASES: DemoCase[] = [
  {
    id: "DEMO-007",
    status: "overdue",
    region: "andhra",
    port: "Kakinada",
    due: "18:00",
    overdueSince: "2024-11-12T13:00:00Z",
    forecast: "ai",
    owner: "Ravi",
    crew: ["Suresh", "Nagesh", "Appa Rao"],
  },
  {
    id: "DEMO-011",
    status: "overdue",
    region: "andhra",
    port: "Kakinada",
    due: "09:00",
    overdueSince: "2024-11-12T04:00:00Z",
    forecast: "physics",
    owner: "Lakshmana",
    crew: ["Babu", "Sattibabu"],
  },
  {
    id: "DEMO-003",
    status: "sea",
    region: "andhra",
    port: "Visakhapatnam",
    due: "20:30",
    at: [83.62, 17.52],
  },
  {
    id: "DEMO-012",
    status: "sea",
    region: "andhra",
    port: "Uppada",
    due: "21:00",
    at: [82.62, 17.02],
  },
  {
    id: "DEMO-009",
    status: "sea",
    region: "andhra",
    port: "Antervedi",
    due: "22:00",
    at: [82.02, 16.12],
  },
  {
    id: "DEMO-021",
    status: "sea",
    region: "odisha",
    port: "Paradip",
    due: "19:30",
    at: [86.98, 20.08],
  },
  { id: "DEMO-005", status: "safe", region: "andhra", port: "Kakinada", backAt: "16:40" },
  { id: "DEMO-015", status: "safe", region: "andhra", port: "Uppada", backAt: "17:10" },
  { id: "DEMO-018", status: "cancelled", region: "odisha", port: "Gopalpur" },
];

const RANK: Record<BoatStatus, number> = { overdue: 0, sea: 1, safe: 2, cancelled: 3 };

/** The rows of the list: one region, one status or all, matching the search text, late first. */
export function listCases(region: DemoCase["region"], filter: BoatStatus | "all", search: string) {
  const text = search.trim().toLowerCase();
  return CASES.filter(
    (c) =>
      c.region === region &&
      (filter === "all" || c.status === filter) &&
      `${c.id} ${c.port}`.toLowerCase().includes(text),
  ).sort((a, b) => RANK[a.status] - RANK[b.status]);
}

export const countOf = (status: BoatStatus) => CASES.filter((c) => c.status === status).length;
