"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { browserApi } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import type { Frame, Plan } from "@/lib/api/schemas";
import type { TeamIn } from "@/lib/api/schemas";
import { photoLink, sendPlan } from "@/lib/control/data";
import type { CaseDetail, Report, Zone } from "@/lib/control/types";
import { stamp } from "@/lib/i18n/stamp";

import { useProblemText } from "./problem";

/** A plan not yet sent; the map shows it until it is sent or replaced. */
function effortFor(teams: TeamIn[], name: string) {
  const team = teams.find((t) => t.name === name)!;
  const { speed_kmh, hours, sweep_width_km } = team;
  return { speed_kmh, hours, sweep_width_km };
}

/** Opens a sighting's photo in a new tab. */
function PhotoButton({ path }: { path: string }) {
  const t = useTranslations("control");
  return (
    <Button
      size="small"
      onClick={async () => {
        // opened at once, inside the tap, or the browser would block it
        const tab = window.open("", "_blank");
        const url = await photoLink(path);
        if (tab && url) {
          tab.opener = null;
          tab.location.href = url;
        } else tab?.close();
      }}
    >
      {t("photo")}
    </Button>
  );
}

export type Preview = Plan & { caseId: string; teams: TeamIn[] };

type Effort = { on: boolean; speed: string; hours: string; width: string };
const EFFORT: Effort = { on: true, speed: "20", hours: "4", width: "1" };

const percent = (share: number) => Math.round(100 * share);
const letter = (i: number) => String.fromCharCode(65 + i);

export function PlanTab({
  caseId,
  detail,
  frame,
  preview,
  onPreview,
  onChanged,
}: {
  caseId: string;
  detail: CaseDetail;
  /** the frame on screen; null without a finished drift run */
  frame: Frame | null;
  preview: Preview | null;
  onPreview: (preview: Preview | null) => void;
  /** something was saved: reload the case and the map */
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations("control");
  const sighted = useTranslations("team");
  const locale = useLocale();
  const problemText = useProblemText();
  const [efforts, setEfforts] = useState<Record<string, Effort>>({});
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [withdrawing, setWithdrawing] = useState<Report | null>(null);
  const [reason, setReason] = useState("");
  // a report sent again after a doubtful answer must be the very same report
  const sent = useRef(new Map<string, string>());

  const effortOf = (id: string) => efforts[id] ?? EFFORT;
  const change = (id: string, edit: Partial<Effort>) =>
    setEfforts((all) => ({ ...all, [id]: { ...effortOf(id), ...edit } }));

  async function attempt(name: string, work: () => Promise<void>) {
    setBusy(name);
    setProblem("");
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof ApiError ? problemText(error) : t("actionFailed"));
    }
    setBusy("");
  }

  const plan = () =>
    attempt("plan", async () => {
      const teams = detail.teams
        .filter((team) => effortOf(team.id).on)
        .map((team) => ({
          name: team.name,
          speed_kmh: Number(effortOf(team.id).speed),
          hours: Number(effortOf(team.id).hours),
          sweep_width_km: Number(effortOf(team.id).width),
        }));
      if (!teams.length) {
        setProblem(t("needTeam"));
        return;
      }
      const got = await browserApi().planSearch({ case_id: caseId, at: frame!.at, teams });
      onPreview({ ...got, caseId, teams });
    });

  const send = () =>
    attempt("send", async () => {
      const ids = new Map(detail.teams.map((team) => [team.name, team.id]));
      const saved = await sendPlan(
        caseId,
        preview!.at,
        preview!.assignments.map((a) => ({
          team_id: ids.get(a.team)!,
          corners: a.area,
          pod: a.pod,
          success: a.success,
          // the effort this zone was planned with: the team's screen draws its sweep from it
          ...effortFor(preview!.teams, a.team),
        })),
      );
      if (!saved) throw new ApiError("failed");
      onPreview(null);
      await onChanged();
    });

  const markSearched = (zone: Zone) =>
    attempt(zone.id, async () => {
      // a zone reopened by a withdrawal needs a new report id: a withdrawn one stays out
      const id = `${zone.id}-${detail.reports.filter((r) => r.withdrawnAt).length}`;
      const doneAt = sent.current.get(id) ?? new Date().toISOString();
      sent.current.set(id, doneAt);
      await browserApi().updateSearch({
        case_id: caseId,
        sorties: [
          {
            id,
            area: zone.corners.map(([lon, lat]) => [lat, lon]),
            pod: zone.pod ?? 0,
            done_at: doneAt,
          },
        ],
      });
      await onChanged();
    });

  const withdraw = (report: Report) =>
    attempt(report.id, async () => {
      await browserApi().withdrawReport({
        case_id: caseId,
        kind: report.kind,
        id: report.id,
        reason: reason.trim(),
        hour: frame?.hour,
      });
      await onChanged();
    });

  const zoneRow = (key: string, mark: string, team: string, success: number, under: string) => (
    <li key={key} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 py-2">
      <i className="bg-ink row-span-2 grid size-7 place-items-center rounded-full text-small font-bold text-white not-italic">
        {mark}
      </i>
      <b className="font-semibold">{team}</b>
      <strong className="font-figure text-xl font-light">{percent(success)}%</strong>
      <span className="text-grey col-span-2 text-caption">{under}</span>
    </li>
  );
  const total = (success: number) => (
    <p className="font-medium">{t("totalChance", { percent: percent(success) })}</p>
  );

  return (
    <div className="grid gap-3.5 px-5 py-3">
      {!frame && <p className="text-grey">{t("planNeedsRun")}</p>}

      {preview && (
        <section className="grid gap-2">
          <p className="text-grey">{t("zonesFor", { time: stamp(locale, preview.at) })}</p>
          <ul className="divide-line divide-y">
            {preview.assignments.map((a, i) =>
              zoneRow(
                a.team,
                letter(i),
                a.team,
                a.success,
                t("zoneCover", { pod: percent(a.pod) }),
              ),
            )}
          </ul>
          {total(preview.success)}
          <Button variant="dark" disabled={!!busy} onClick={send}>
            {t("sendTeams")}
          </Button>
        </section>
      )}

      {!preview && detail.zones.length > 0 && (
        <section className="grid gap-2">
          <h3 className="font-semibold">{t("withTeams")}</h3>
          <ul className="divide-line divide-y">
            {detail.zones.map((zone) => (
              <li key={zone.id} className="py-1">
                <ul>
                  {zoneRow(
                    zone.id,
                    zone.letter,
                    zone.team,
                    zone.success ?? 0,
                    [
                      t(zone.searched ? "searched" : "notSearched"),
                      zone.searchAt && stamp(locale, zone.searchAt),
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  )}
                </ul>
                {!zone.searched && (
                  <Button
                    size="small"
                    disabled={!!busy || !frame}
                    onClick={() => markSearched(zone)}
                  >
                    {t("markSearched")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {frame && (
        <fieldset className="border-line grid gap-2 border-t pt-3">
          <legend className="font-semibold">{t("teams")}</legend>
          {detail.teams.length === 0 && <p className="text-grey">{t("noTeams")}</p>}
          {detail.teams.map((team) => {
            const effort = effortOf(team.id);
            return (
              <div key={team.id} className="grid gap-1.5">
                <label className="flex min-h-9 items-center gap-2 font-medium touch:min-h-11">
                  <input
                    type="checkbox"
                    className="accent-ink size-4"
                    checked={effort.on}
                    onChange={(event) => change(team.id, { on: event.target.checked })}
                  />
                  {team.name}
                </label>
                {effort.on && (
                  <div className="grid grid-cols-3 gap-2 text-caption">
                    {(
                      [
                        ["speed", "speed", 200],
                        ["hours", "hoursOnScene", 48],
                        ["width", "sweepWidth", 50],
                      ] as const
                    ).map(([key, label, max]) => (
                      <Field
                        key={key}
                        label={t(label)}
                        type="number"
                        inputMode="decimal"
                        min={0.1}
                        max={max}
                        step="any"
                        value={effort[key]}
                        onChange={(event) => change(team.id, { [key]: event.target.value })}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <Button
            variant={detail.zones.length || preview ? "outline" : "dark"}
            disabled={!!busy || !detail.teams.length}
            onClick={plan}
          >
            {busy === "plan" ? t("planning") : t(detail.zones.length ? "newPlan" : "planSearch")}
          </Button>
        </fieldset>
      )}

      {problem && (
        <p role="alert" className="text-accent-deep">
          {problem}
        </p>
      )}

      {detail.reports.length > 0 && (
        <section className="border-line border-t pt-3">
          <h3 className="font-semibold">{t("reports")}</h3>
          <ul className="divide-line divide-y">
            {detail.reports.map((report) => (
              <li key={`${report.kind}-${report.id}`} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <b className="block font-medium">
                    {t(report.kind === "sortie" ? "logSearched" : "logSighting")}
                    {report.seen && ` · ${sighted(report.seen)}`}
                  </b>
                  <small className="text-grey text-caption">
                    {stamp(locale, report.at)} · {t("by", { name: report.team ?? report.by })}
                    {report.withdrawnAt && ` · ${t("withdrawn")}`}
                  </small>
                </span>
                {report.photo && <PhotoButton path={report.photo} />}
                {!report.withdrawnAt && (
                  <Button
                    size="small"
                    disabled={!!busy}
                    onClick={() => {
                      setReason("");
                      setWithdrawing(report);
                    }}
                  >
                    {t("withdraw")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-grey text-caption">{t("estimate")}</p>

      <ConfirmDialog
        open={withdrawing !== null}
        title={t("withdrawTitle")}
        cancelLabel={t("keep")}
        confirmLabel={t("withdraw")}
        confirmDisabled={!reason.trim()}
        onClose={(confirmed) => {
          if (confirmed && withdrawing) void withdraw(withdrawing);
          setWithdrawing(null);
        }}
      >
        <p className="mb-3">{t("withdrawText")}</p>
        {withdrawing && (
          <Field
            label={t("reason")}
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </ConfirmDialog>
    </div>
  );
}
