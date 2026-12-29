// The made-up search zone of the demo. None of this is real, and nothing here reads or writes any
// server.

import type { TeamZone } from "@/lib/control/team";

export const DEMO_TEAM_ZONE: Omit<TeamZone, "searchAt"> = {
  id: "demo-zone",
  caseId: "demo-case",
  teamId: "demo-team",
  team: "Patrol boat A",
  letter: "A",
  boat: "DEMO-007",
  corners: [
    [83.45, 17.32],
    [83.65, 17.32],
    [83.65, 17.46],
    [83.45, 17.46],
  ],
  pod: 0.63,
  success: 0.34,
  searched: false,
  effort: { speedKmh: 20, hours: 4, widthKm: 1.5 },
};
