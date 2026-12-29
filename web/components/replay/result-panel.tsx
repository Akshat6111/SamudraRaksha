"use client";

import { CircleCheck, OctagonX } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { frameAt, LEADS, type Replay, type ReplayIndex } from "@/lib/replay/data";

import { useReplayTime } from "./replay-time";

function Verdict({ inside, text }: { inside: boolean; text: string }) {
  const Icon = inside ? CircleCheck : OctagonX;
  return (
    <p
      className={cn(
        "mt-2 flex items-center gap-2 rounded-xl px-3.5 py-3 font-bold",
        inside ? "bg-safe-wash text-safe" : "bg-late-wash text-accent-deep",
      )}
    >
      <Icon aria-hidden="true" className="size-5 flex-none" />
      {text}
    </p>
  );
}

/** The chosen buoy: the reveal button, then how far the forecast was from where it went. */
export function ResultPanel({
  replay,
  check,
  hour,
  ran,
  revealed,
  onReveal,
}: {
  replay: Replay;
  check: ReplayIndex["check"];
  hour: number;
  ran: boolean;
  revealed: boolean;
  onReveal: () => void;
}) {
  const t = useTranslations("replay");
  const format = useFormatter();
  const time = useReplayTime();
  const frame = frameAt(replay, hour);
  const percent = (share: number) => format.number(share, { style: "percent" });
  const km = (value: number) => t("km", { km: format.number(value) });

  return (
    <>
      <h2 className="text-xl font-semibold">{t("buoy", { id: replay.buoy })}</h2>
      <p className="text-grey text-caption mt-1">{t("from", { time: time(replay.startUtc) })}</p>
      <p className="text-grey text-caption mt-1">{t("computed")}</p>
      {!revealed && (
        <p className="bg-wash my-4 rounded-[14px] p-4 leading-relaxed">{t("hidden")}</p>
      )}
      <Button
        variant="dark"
        size="large"
        className="my-3 w-full"
        disabled={!ran || revealed}
        onClick={onReveal}
      >
        {t("reveal")}
      </Button>
      {revealed && (
        <div role="status">
          {frame ? (
            <>
              <p className="text-grey text-caption">{t("off", { hour })}</p>
              <p className="font-figure my-1 text-[4rem] leading-none font-extralight tracking-tight">
                {km(frame.errorKm)}
              </p>
              <Verdict inside={frame.inside50} text={t(frame.inside50 ? "in50" : "out50")} />
              <Verdict inside={frame.inside90} text={t(frame.inside90 ? "in90" : "out90")} />
            </>
          ) : (
            <p>{t("move")}</p>
          )}
          <table className="mt-5 w-full text-left tabular-nums">
            <caption className="text-grey text-caption text-left">{t("summary")}</caption>
            <thead className="text-grey text-caption">
              <tr>
                <th className="py-1 font-normal">{t("after")}</th>
                <th className="font-normal">{t("error")}</th>
                <th className="font-normal">50%</th>
                <th className="font-normal">90%</th>
              </tr>
            </thead>
            <tbody>
              {replay.frames
                .filter((item) => LEADS.includes(item.hour))
                .map((item) => (
                  <tr key={item.hour} className="border-line border-t">
                    <th className="py-1.5 font-semibold">{item.hour} h</th>
                    <td>{km(item.errorKm)}</td>
                    <td data-inside50={item.inside50}>{t(item.inside50 ? "inside" : "outside")}</td>
                    <td data-inside90={item.inside90}>{t(item.inside90 ? "inside" : "outside")}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-grey text-caption mt-4">
        {t("check", {
          cases: check.cases,
          h24: percent(check.inside90["24"]),
          h48: percent(check.inside90["48"]),
          h72: percent(check.inside90["72"]),
        })}
      </p>
    </>
  );
}
