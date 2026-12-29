"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Segmented } from "@/components/ui/segmented";
import { DEMO_TEAM_ZONE } from "@/lib/demo/team";
import { createOutbox, type Report } from "@/lib/team/outbox";
import { sweepRoute } from "@/lib/team/route";
import { addPoint } from "@/lib/team/track";
import type { Reports } from "@/lib/team/use-reports";
import type { Sweep, Tracker } from "@/lib/team/use-tracker";

import { TeamView } from "../team-view";

const USER = "demo";
/** how long a made-up report takes to "arrive" */
const SEND_MS = 900;

/** Reports held in this page only: the same queue rules, and nothing sent anywhere. */
function useDemoReports(online: boolean): Reports {
  const [reports, setReports] = useState<Report[]>([]);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const signal = useRef(online);
  const [outbox] = useState(() => {
    const held = new Map<string, Report>();
    return createOutbox({
      all: async () => [...held.values()],
      get: async (id) => held.get(id),
      put: async (report) => void held.set(report.id, report),
    });
  });

  const refresh = useCallback(async () => setReports(await outbox.list(USER)), [outbox]);
  const flush = useCallback(async () => {
    await outbox.flush(USER, async (report) => {
      if (!signal.current) return { retry: "offline" };
      setSendingId(report.id);
      await new Promise((done) => setTimeout(done, SEND_MS));
      setSendingId(null);
      await refresh();
      return { sent: true };
    });
    await refresh();
  }, [outbox, refresh]);

  useEffect(() => {
    signal.current = online;
    if (!online) return;
    const first = setTimeout(flush, 0);
    return () => clearTimeout(first);
  }, [online, flush]);

  return {
    reports,
    sendingId,
    add: async (items) => {
      for (const item of items) await outbox.add({ ...item, userId: USER });
      await refresh();
      void flush().then(flush);
    },
    retry: (id) => void outbox.retry(id).then(flush),
    toldByRadio: (id) => void outbox.toldByRadio(id).then(refresh),
  };
}

/** A made-up boat that follows the sweep route while a sweep is on. */
function useDemoTracker(): Tracker {
  const route = useMemo(() => sweepRoute(DEMO_TEAM_ZONE.corners, DEMO_TEAM_ZONE.effort!), []);
  const [step, setStep] = useState(0);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const [time, setTime] = useState(() => Date.now());

  // one lane end to the next in eight steps
  const at = useCallback(
    (n: number) => {
      const leg = Math.floor(n / 8) % (route.length - 1);
      const share = (n % 8) / 8;
      const [from, to] = [route[leg], route[leg + 1]];
      return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share] as [
        number,
        number,
      ];
    },
    [route],
  );

  const sweeping = sweep !== null;
  useEffect(() => {
    if (!sweeping) return;
    let n = step;
    const timer = setInterval(() => {
      n += 1;
      const [lon, lat] = at(n);
      const now = Date.now();
      setStep(n);
      setTime(now);
      setSweep(
        (was) => was && { ...was, track: addPoint(was.track, [lon, lat, Math.round(now / 1000)]) },
      );
    }, 700);
    return () => clearInterval(timer);
    // `step` is only where this sweep starts from
  }, [sweeping, at]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    position: { at: at(step), time },
    denied: false,
    sweep,
    start: (assignmentId) => {
      setTime(Date.now());
      setSweep({ assignmentId, startedAt: new Date().toISOString(), track: [] });
    },
    finish: () => {
      setSweep(null);
      return sweep;
    },
  };
}

/** The search team's screen on made-up data: a reload starts again. */
export function DemoTeam({ start, account }: { start: number; account: ReactNode }) {
  const t = useTranslations("team");
  const [signal, setSignal] = useState<"on" | "off">("on");
  const queue = useDemoReports(signal === "on");
  const tracker = useDemoTracker();
  const zone = useMemo(
    () => ({ ...DEMO_TEAM_ZONE, searchAt: new Date(start + 3_600_000).toISOString() }),
    [start],
  );

  return (
    <TeamView
      account={account}
      zone={zone}
      empty=""
      moved={false}
      checkedAt={0}
      status={t("demoNote")}
      queue={queue}
      tracker={tracker}
      mapReady
      extra={
        <div>
          <p className="text-grey text-caption mb-1.5">{t("demoShow")}</p>
          <Segmented<"on" | "off">
            label={t("demoShow")}
            value={signal}
            onChange={setSignal}
            options={[
              { value: "on", label: t("demoSignal") },
              { value: "off", label: t("demoNoSignal") },
            ]}
          />
        </div>
      }
    />
  );
}
