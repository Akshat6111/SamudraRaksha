import {
  Anchor,
  Bell,
  MapPin,
  Radio,
  Sailboat,
  TriangleAlert,
  Users,
  Waves,
  Wind,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import demo from "@/public/demo/drift.json";
import type { DemoPlan } from "@/lib/demo/data";
import { LATE_BOAT } from "@/lib/landing/demo";
import type { LngLat } from "@/lib/map/geometry";

import { FamilyView } from "./family-view";
import { TITLE, WINDOW, WRAP } from "./layout";
import { Planner } from "./planner";
import { TripRegister } from "./trip-register";

const CARD = "bg-wash rounded-card flex flex-col overflow-hidden px-4 py-6 lg:px-8 lg:py-8";
const UI = "border-line flex-1 rounded-2xl border bg-white p-4 shadow-sheet lg:p-[22px]";
const H3 = "mb-1.5 text-2xl font-semibold tracking-tight";
const BOAT = LATE_BOAT;

const ALERTS = [
  ["18:00", Bell, "alertDue"],
  ["18:30", TriangleAlert, "alertLate"],
  ["18:30", MapPin, "alertCase"],
  ["18:30", Sailboat, "alertOwner"],
  ["18:30", Users, "alertFamily"],
  ["18:30", Anchor, "alertHarbour"],
  ["18:30", Radio, "alertControl"],
] as const;

const source = (href: string) =>
  function Source(chunks: React.ReactNode) {
    return (
      <a href={href} className="underline" rel="noopener">
        {chunks}
      </a>
    );
  };

const towns = (names: string[]) =>
  demo.harbours
    .filter((h) => names.includes(h.name))
    .map((h) => ({ name: h.name, at: h.at as LngLat }));

export async function HowSection() {
  const t = await getTranslations("landing");
  const p = await getTranslations("phone");
  const { plan, after, planHour } = demo.ai;
  const before = demo.ai.frames[planHour];
  return (
    <section id="how" aria-labelledby="h-how" className={`${WRAP} scroll-mt-20 pt-24 lg:pt-40`}>
      <h2 id="h-how" data-reveal className={`${TITLE} mb-9 lg:mb-14`}>
        {t("howTitle")}
      </h2>
      <div className="grid gap-6 lg:grid-cols-[5fr_7fr]">
        <article data-reveal data-lift className={CARD}>
          <h3 className={H3}>{t("riskTitle")}</h3>
          <p className="text-grey mb-6">{t("riskText")}</p>
          <div className={UI}>
            <div className="border-line flex justify-between gap-3 border-b py-2">
              <span lang="te">కాకినాడ · ఈ రోజు సముద్రం</span>
              <span>{t("riskHere")}</span>
            </div>
            <div className="bg-careful text-careful-ink mt-3.5 mb-1.5 grid justify-items-center rounded-[14px] p-5 leading-snug">
              <TriangleAlert aria-hidden="true" className="size-11" />
              <b lang="te" className="text-[34px]">
                జాగ్రత్త
              </b>
              <span className="font-bold tracking-wider">{p("riskCareful").toUpperCase()}</span>
            </div>
            {(
              [
                [Waves, "అలలు", p("waves"), "1.8 m"],
                [Wind, "గాలి", p("wind"), "32 km/h"],
              ] as const
            ).map(([Icon, local, name, value]) => (
              <div key={local} className="border-line flex justify-between gap-3 border-b py-2">
                <span className="flex items-center gap-1.5">
                  <Icon aria-hidden="true" className="size-4" />
                  <span lang="te">{local}</span> · {name}
                </span>
                <b>{value}</b>
              </div>
            ))}
            <p className="text-grey py-3 text-caption">
              {t.rich("demoValues", {
                incois: source("https://incois.gov.in"),
                imd: source("https://mausam.imd.gov.in"),
              })}
            </p>
          </div>
        </article>
        <article data-reveal data-lift className={CARD}>
          <h3 className={H3}>{t("registerTitle")}</h3>
          <p className="text-grey mb-6">{t("registerText")}</p>
          <div className={`${UI} flex flex-col`}>
            <TripRegister towns={towns(["Kakinada", "Uppada"])} />
          </div>
        </article>
      </div>

      <article className="mt-20 grid items-center gap-6 lg:mx-10 lg:mt-32 lg:grid-cols-[4fr_6fr] lg:gap-16">
        <div data-reveal>
          <h3 className={H3}>{t("alertTitle")}</h3>
          <p className="text-grey text-[1.0625rem]">{t("alertText")}</p>
        </div>
        <div data-reveal data-lift className={WINDOW}>
          <div className="border-line text-grey border-b px-5 py-3 text-small">
            {t("alertHead", { boat: BOAT })}
          </div>
          <ol className="px-5 py-2">
            {ALERTS.map(([time, Icon, key], i) => (
              <li
                key={key}
                className="border-line grid grid-cols-[46px_20px_1fr] items-center gap-2.5 border-t py-3 first:border-t-0 lg:grid-cols-[56px_20px_1fr] lg:gap-3"
              >
                <time className="font-semibold">{time}</time>
                <Icon
                  aria-hidden="true"
                  className={i === 1 ? "text-accent size-[18px]" : "size-[18px]"}
                />
                <span>{t(key, { boat: BOAT })}</span>
              </li>
            ))}
          </ol>
        </div>
      </article>

      <FamilyView />

      <Planner
        before={{
          plan: plan as DemoPlan,
          ring50: before.ring50 as LngLat[],
          ring90: before.ring90 as LngLat[],
        }}
        after={{
          plan: after.plan as DemoPlan,
          ring50: after.ring50 as LngLat[],
          ring90: after.ring90 as LngLat[],
        }}
        towns={towns(["Antervedi", "Kakinada"])}
      />
    </section>
  );
}
