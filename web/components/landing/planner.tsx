"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import type { DemoPlan } from "@/lib/demo/data";
import { line, type Point } from "@/lib/landing/shapes";
import type { LngLat } from "@/lib/map/geometry";

import { WINDOW } from "./layout";
import { callout, Cloud, Pill } from "./overlay";
import { StillMap } from "./still-map";

type Version = { plan: DemoPlan; ring50: LngLat[]; ring90: LngLat[] };
const PADDING = { top: 34, bottom: 34, side: 34 };
const percent = (value: number) => Math.round(100 * value);

/** The recorded search plan, and the one made after team A found nothing. */
export function Planner({
  before,
  after,
  towns,
}: {
  before: Version;
  after: Version;
  towns: { name: string; at: LngLat }[];
}) {
  const t = useTranslations("landing");
  const [searched, setSearched] = useState(false);
  const now = searched ? after : before;
  const points = useMemo(
    () => [
      ...before.ring90,
      ...[before, after].flatMap((v) => v.plan.teams.flatMap((z) => z.ring)),
    ],
    [before, after],
  );
  const done = before.plan.teams.find((team) => team.letter === "A")!;
  return (
    <article className="mt-20 lg:mt-32">
      <div
        data-reveal
        className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"
      >
        <div>
          <h3 className="mb-1.5 text-2xl font-semibold tracking-tight">{t("plannerTitle")}</h3>
          <p className="text-grey max-w-[520px] text-[1.0625rem]">{t("plannerText")}</p>
        </div>
        <Button variant="dark" size="large" onClick={() => setSearched(!searched)}>
          {t(searched ? "undo" : "nothing")}
        </Button>
      </div>
      <div data-reveal className={`${WINDOW} grid lg:grid-cols-[2fr_1fr]`}>
        <StillMap
          label={t("zonesLabel")}
          points={points}
          padding={PADDING}
          className="h-[420px] min-w-0 lg:h-[520px]"
        >
          {(at, size) => {
            const corners = now.plan.teams.map((team) => ({ ...team, at: team.ring.map(at) }));
            const letters: [number, number, number, number][] = corners.map(({ at: [c] }) => [
              c[0] - 16,
              c[1] - 10,
              c[0] + 16,
              c[1] + 10,
            ]);
            const rect = (ring: Point[]) => line(ring, true);
            return (
              <>
                <Cloud id="plan-cloud" inner={[now.ring50.map(at)]} outer={[now.ring90.map(at)]} />
                {searched && (
                  <>
                    <defs>
                      <pattern
                        id="hatch"
                        width="7"
                        height="7"
                        patternUnits="userSpaceOnUse"
                        patternTransform="rotate(45)"
                      >
                        <line className="stroke-white stroke-[1.5px]" x1="0" y1="0" x2="0" y2="7" />
                      </pattern>
                    </defs>
                    <path fill="url(#hatch)" d={rect(done.ring.map(at))} />
                  </>
                )}
                {corners.map((team) => (
                  <path
                    key={team.letter}
                    className="fill-none stroke-white stroke-[1.1px]"
                    d={rect(team.at)}
                  />
                ))}
                {corners.map((team) => (
                  <Pill key={team.letter} at={team.at[0]} text={team.letter} />
                ))}
                {towns.map((town) => callout(size, at(town.at), town.name, letters, true))}
              </>
            );
          }}
        </StillMap>
        <div className="border-line p-4 max-lg:border-t lg:border-l lg:p-6">
          <ul>
            {now.plan.teams.map((team) => (
              <li
                key={team.letter}
                className="border-line grid grid-cols-[28px_1fr_auto] gap-x-3 gap-y-0.5 border-b py-3.5"
              >
                <i className="bg-ink grid size-7 place-items-center rounded-full text-small font-bold text-white not-italic">
                  {team.letter}
                </i>
                <b>{team.name}</b>
                <strong className="text-[1.375rem] leading-7">{percent(team.success)}%</strong>
                <span className="text-grey col-span-2 col-start-2 text-small">
                  {t("teamLine", { hours: team.hours, pod: percent(team.pod) })}
                </span>
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="mt-4 font-semibold">
            {searched
              ? t("totalAfter", {
                  before: percent(before.plan.success),
                  now: percent(after.plan.success),
                })
              : t("totalBefore", { now: percent(before.plan.success) })}
          </p>
          <p className="text-grey mt-3 text-caption">{t("chancesNote")}</p>
        </div>
      </div>
    </article>
  );
}
