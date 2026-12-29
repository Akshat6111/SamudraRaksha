// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { km2, LEADS, type MethodId, percent, proof } from "./data";

const report = readFileSync(join(__dirname, "../../../docs/EVALUATION.md"), "utf8");

const NAMES: Record<MethodId, string> = {
  circle: "1. Circle (stays at start)",
  current: "2. Current only",
  physics: "3b. Current + windage by drogue state",
  persistence: "4. Persistence",
  ai: "AI, with track",
};

/** The lines of the Step 1.6 section that follow a heading, up to the next one. */
function after(heading: string): string[] {
  const models = report.split("<!-- models:start -->")[1].split("<!-- models:end -->")[0];
  const rest = models.split(`${heading}\n`)[1];
  return rest.trimStart().split(/\n\n/)[0].split("\n");
}

const cells = (line: string) =>
  line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());

describe("the accuracy page's numbers are the ones in docs/EVALUATION.md", () => {
  it("median areas", () => {
    const rows = after("### All test cases, cases with a 24 h past track: 26,652 cases, 66 buoys");
    for (const method of proof.methods) {
      for (const lead of LEADS) {
        const row = rows.map(cells).find((c) => c[0] === NAMES[method.id] && c[1] === `${lead} h`);
        const [value, low, high] = method.areaKm2[lead];
        expect(row?.[3], `${method.id} ${lead}`).toBe(
          `${km2(value)} (${km2(low)} to ${km2(high)})`,
        );
      }
    }
  });

  it("share found within each area", () => {
    const rows = after("**All test cases, cases with a 24 h past track**").map(cells);
    for (const method of proof.methods) {
      const row = rows.find((c) => c[0] === NAMES[method.id] && c[1] === "48 h");
      expect(row?.slice(2), method.id).toEqual(method.found["48"].map(percent));
    }
  });

  it("counts, the failed gate and the replay rule", () => {
    expect([proof.cases, proof.buoys]).toEqual([26652, 66]);
    expect(proof.noTrack.passed).toBe(false);
    expect(proof.replay.passed).toBe(false);
    expect(report).toContain(
      `| ${km2(proof.noTrack.areaKm2)} | ${km2(proof.noTrack.physicsAreaKm2)} |`,
    );
    expect(percent(proof.calibration.aiUndrogued.leads["24"].inside90[0])).toBe("79%");
    expect(percent(proof.replay.leads["24"].inside90[0])).toBe("95%");
  });
});
