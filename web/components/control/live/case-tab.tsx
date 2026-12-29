"use client";

import { Phone } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { WakingNotice } from "@/components/api/waking-notice";
import { Row } from "@/components/demo/case-panel";
import { KindBadge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import type { Frames } from "@/lib/api/schemas";
import { cn } from "@/lib/cn";
import type { Job, Vessel } from "@/lib/control/types";
import { nearestFrame } from "@/lib/control/view";
import { stamp } from "@/lib/i18n/stamp";

export type CaseAction = "returned" | "cancelled" | "reopen";

const SOURCE = { last_fix: "fromFix", planned_area: "fromArea", harbour: "fromHarbour" } as const;

/** How late, the likely area, the drift run and the facts of one boat. */
export function CaseTab({
  vessel,
  now,
  run,
  hour,
  job,
  runProblem,
  phone,
  busy,
  failed,
  collapsed,
  onRun,
  onAction,
}: {
  vessel: Vessel;
  now: number;
  run: Frames | null;
  hour: number;
  job: Job | null;
  runProblem: string | null;
  /** undefined while it is looked up, null when there is none */
  phone: string | null | undefined;
  busy: boolean;
  failed: boolean;
  /** the phone's closed bottom sheet shows only how late and how large */
  collapsed: boolean;
  onRun: () => void;
  onAction: (action: CaseAction) => void;
}) {
  const t = useTranslations("control");
  const room = useTranslations("room");
  const locale = useLocale();
  const format = useFormatter();
  const [asking, setAsking] = useState<CaseAction | null>(null);

  const search = vessel.search;
  const late = Math.floor((now - Date.parse(vessel.dueAt)) / 60_000);
  const frame = run ? nearestFrame(run.frames, hour) : null;
  const running = job?.status === "queued" || job?.status === "running";
  const stale =
    run && search && Date.parse(search.startTime) - Date.parse(run.frames[0].at) > 60_000;
  const more = cn(collapsed && "max-lg:hidden");
  const when = (at: string) => stamp(locale, at);

  const start = search?.start[0];
  const source = search?.startSource ? t(SOURCE[search.startSource]) : null;

  let buttons: ReactNode = null;
  if (search?.open) {
    buttons = (
      <>
        <Button disabled={busy} onClick={() => setAsking("returned")}>
          {t("markSafe")}
        </Button>
        <Button disabled={busy} onClick={() => setAsking("cancelled")}>
          {t("cancelCase")}
        </Button>
      </>
    );
  } else if (search) {
    buttons = (
      <Button disabled={busy} onClick={() => setAsking("reopen")}>
        {t("reopen")}
      </Button>
    );
  }

  return (
    <div className="grid gap-3.5 px-5 py-3">
      {vessel.status === "overdue" && late >= 0 && (
        <p className="text-base font-medium">
          {room.rich("overdueFor", {
            hours: Math.floor(late / 60),
            minutes: late % 60,
            b: (chunks) => <b className="text-accent-deep font-bold">{chunks}</b>,
          })}
          <small className="text-grey block text-caption font-normal">
            {room("since", { time: when(vessel.dueAt) })}
          </small>
        </p>
      )}
      {search && !search.open && search.closedAt && (
        <p className="font-medium">{t("caseClosed", { time: when(search.closedAt) })}</p>
      )}
      {frame && (
        <div>
          <small className="text-grey block text-caption">
            {frame.hour === 0 || Math.abs(Date.parse(frame.at) - now) < 3_600_000
              ? room("areaNow")
              : room("areaAt", { time: when(frame.at) })}
          </small>
          <p>
            <b className="font-figure text-[2.875rem] leading-tight font-light tracking-tight max-lg:text-4xl">
              {format.number(Math.round(frame.area50_km2))}
            </b>{" "}
            km²
          </p>
          <div className={more}>
            <KindBadge label={room(run!.mode === "ai" ? "ai" : "physics")} />
            <small className="text-grey mt-1 block text-caption">
              {room(run!.mode === "ai" ? "aiWhy" : "physicsWhy")} {room("accuracy")}
            </small>
          </div>
        </div>
      )}

      {search?.open && (
        <div className={cn("grid justify-items-start gap-2", more)}>
          {!run && !running && !runProblem && job?.status !== "done" && <p>{t("noRun")}</p>}
          {stale && (
            <p role="alert" className="text-accent-deep font-medium">
              {t("stale")}
            </p>
          )}
          {job?.status === "failed" && (
            <p role="alert" className="text-accent-deep">
              {t("runFailed", { error: job.error ?? "" })}
            </p>
          )}
          {runProblem && (
            <p role="alert" className="text-accent-deep">
              {runProblem}
            </p>
          )}
          <p role="status">{running && t(job.status === "queued" ? "queued" : "running")}</p>
          <WakingNotice />
          <Button
            variant={run && !stale ? "outline" : "dark"}
            disabled={busy || running}
            onClick={onRun}
          >
            {t(job ? "runAgain" : "runDrift")}
          </Button>
        </div>
      )}
      {run && run.warnings.length > 0 && (
        // the engine's own sentences, in English
        <ul lang="en" className={cn("text-grey grid gap-1 text-caption", more)}>
          {run.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <dl className={more}>
        <Row term={t("departed")}>{when(vessel.departAt)}</Row>
        <Row term={t("dueBack")}>{when(vessel.dueAt)}</Row>
        {search && start && (
          <Row term={t("startFrom")}>
            {source && <>{source} · </>}
            {when(search.startTime)} · {start[1].toFixed(3)}° N, {start[0].toFixed(3)}° E
            {search.startLatest && (
              <small className="text-grey block text-caption font-normal">
                {t("unknownStart", {
                  from: when(search.startTime),
                  to: when(search.startLatest),
                })}
              </small>
            )}
          </Row>
        )}
        <Row term={room("boat")}>
          {[vessel.regNo, vessel.name, vessel.kind].filter(Boolean).join(" · ")}
        </Row>
        <Row term={room("harbour")}>{vessel.harbour.name}</Row>
        <Row term={room("crew")}>
          {vessel.owner && <>{room("owner", { name: vessel.owner })} · </>}
          {t("onBoard", { count: vessel.crew })}
        </Row>
        <Row term={room("ownerPhone")}>
          {phone === null && t("noPhone")}
          {phone && (
            <span className="flex flex-wrap items-center gap-2">
              +{phone}
              <a href={`tel:+${phone}`} className={buttonClass({ size: "small" })}>
                <Phone aria-hidden="true" className="size-4" />
                {t("callOwner")}
              </a>
            </span>
          )}
        </Row>
      </dl>

      {failed && (
        <p role="alert" className="text-accent-deep">
          {t("actionFailed")}
        </p>
      )}
      <div className={cn("flex flex-wrap gap-2", more)}>{buttons}</div>
      <ConfirmDialog
        open={asking !== null}
        title={t(asking === "reopen" ? "reopenTitle" : "closeTitle")}
        cancelLabel={t("keep")}
        confirmLabel={t(
          asking === "reopen" ? "reopen" : asking === "cancelled" ? "cancelCase" : "markSafe",
        )}
        onClose={(confirmed) => {
          if (confirmed && asking) onAction(asking);
          setAsking(null);
        }}
      >
        {asking &&
          t(
            asking === "reopen"
              ? "reopenText"
              : asking === "cancelled"
                ? "closeCancel"
                : "closeSafe",
            { boat: vessel.regNo },
          )}
      </ConfirmDialog>
    </div>
  );
}
