import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BarList } from "@/components/proof/bar-list";
import { CoverageChart, type CoverageRow } from "@/components/proof/coverage-chart";
import { LanguageSwitch } from "@/components/i18n/language-switch";
import { Brand } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { km2, LEADS, percent, proof } from "@/lib/proof/data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("proof");
  return { title: `${t("title")} · SamudraRaksha` };
}

const WRAP = "mx-auto w-[calc(100%-32px)] max-w-[1080px]";
const H2 = "mb-2 text-2xl font-semibold tracking-tight";

/** The test results of docs/EVALUATION.md as charts. Public: no sign-in, no database. */
export default async function ProofPage() {
  const t = await getTranslations();
  const { calibration, noTrack, replay } = proof;
  const name = (id: (typeof proof.methods)[number]["id"]) => t(`proof.${id}`);
  const area = (value: number) => t("proof.km2", { value: km2(value) });
  const widest = Math.max(...proof.methods.flatMap((m) => LEADS.map((h) => m.areaKm2[h][2])));
  const areaBars = (lead: (typeof LEADS)[number]) =>
    proof.methods.map((m) => ({
      id: m.id,
      label: name(m.id),
      value: m.areaKm2[lead][0],
      range: [m.areaKm2[lead][1], m.areaKm2[lead][2]] as [number, number],
      text: area(m.areaKm2[lead][0]),
      ours: m.id === "ai",
    }));
  const coverageRows = (level: "inside50" | "inside90"): CoverageRow[] =>
    (
      [
        ["ai", "calAi"],
        ["physics", "calPhysics"],
        ["aiUndrogued", "calUndrogued"],
      ] as const
    ).flatMap(([key, label]) =>
      LEADS.map((lead) => {
        const share = calibration[key].leads[lead][level];
        return {
          id: `${key}-${lead}`,
          group: `${t(`proof.${label}`)} · ${t("proof.calNumbers", {
            cases: km2(calibration[key].cases),
            buoys: calibration[key].buoys,
          })}`,
          lead: t("proof.hours", { hours: lead }),
          share,
          text: t("proof.measured", {
            share: percent(share[0]),
            low: percent(share[1]),
            high: percent(share[2]),
          }),
        };
      }),
    );
  const limits = [
    t("proof.limitBuoys"),
    t("proof.limitWeather"),
    t("proof.limitNoTrack", {
      ai: km2(noTrack.areaKm2),
      physics: km2(noTrack.physicsAreaKm2),
      cases: km2(noTrack.cases),
    }),
    t("proof.limitUndrogued", {
      share: percent(calibration.aiUndrogued.leads["24"].inside90[0]),
    }),
    t("proof.limitReplay", {
      share: percent(replay.leads["24"].inside90[0]),
      expected: percent(replay.leads["24"].expected90),
    }),
    t("proof.limitLeeway"),
    t("proof.limitSearch"),
  ];

  return (
    <>
      <header className={`${WRAP} flex h-16 items-center justify-between gap-3`}>
        <Link href="/" aria-label={t("proof.home")} className="inline-flex min-h-11 items-center">
          <Brand className="text-lead" />
        </Link>
        <ButtonLink href="/demo" variant="dark" size="small">
          {t("common.tryDemo")}
        </ButtonLink>
      </header>
      <main className={`${WRAP} grid gap-20 py-10 *:min-w-0`}>
        <div>
          <p className="bg-wash inline-block rounded-full px-3 py-1 text-caption font-semibold">
            {t("proof.badge")}
          </p>
          <h1 className="mt-3 text-[clamp(30px,4.5vw,46px)] leading-tight font-semibold tracking-tight text-balance">
            {t("proof.title")}
          </h1>
          <p className="text-soft mt-3 max-w-[640px] text-lead">{t("proof.intro")}</p>
          <p className="mt-2">
            <Link href="/replay" className="inline-block py-2.5 font-semibold underline">
              {t("replay.link")}
            </Link>
          </p>
        </div>

        <section aria-labelledby="h-main">
          <h2 id="h-main" className={H2}>
            {t("proof.mainTitle")}
          </h2>
          <p className="text-grey mb-6 max-w-[640px]">
            {t("proof.mainNote", { cases: km2(proof.cases), buoys: proof.buoys })}
          </p>
          <BarList
            bars={areaBars("48")}
            max={Math.max(...proof.methods.map((m) => m.areaKm2["48"][2]))}
          />
        </section>

        <section aria-labelledby="h-lead">
          <h2 id="h-lead" className={`${H2} mb-6`}>
            {t("proof.leadTitle")}
          </h2>
          <div className="grid gap-10 lg:grid-cols-3">
            {LEADS.map((lead) => (
              <div key={lead}>
                <h3 className="mb-3 text-lead font-semibold">
                  {t("proof.hours", { hours: lead })}
                </h3>
                <BarList bars={areaBars(lead)} max={widest} />
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="h-found">
          <h2 id="h-found" className={`${H2} mb-6`}>
            {t("proof.foundTitle")}
          </h2>
          <div className="grid gap-10 sm:grid-cols-2">
            {proof.foundKm2.map((size, i) => (
              <div key={size}>
                <h3 className="mb-3 text-lead font-semibold">
                  {t("proof.within", { value: km2(size) })}
                </h3>
                <BarList
                  max={1}
                  bars={proof.methods.map((m) => ({
                    id: m.id,
                    label: name(m.id),
                    value: m.found["48"][i],
                    text: percent(m.found["48"][i]),
                    ours: m.id === "ai",
                  }))}
                />
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="h-cal">
          <h2 id="h-cal" className={H2}>
            {t("proof.calTitle")}
          </h2>
          <p className="text-grey mb-6 max-w-[640px]">{t("proof.calNote")}</p>
          <div className="grid gap-10 lg:grid-cols-2">
            <CoverageChart title={t("proof.area50")} target={0.5} rows={coverageRows("inside50")} />
            <CoverageChart title={t("proof.area90")} target={0.9} rows={coverageRows("inside90")} />
          </div>
        </section>

        <section aria-labelledby="h-table">
          <h2 id="h-table" className={`${H2} mb-4`}>
            {t("proof.tableTitle")}
          </h2>
          <table className="w-full text-left">
            <thead>
              <tr className="border-line text-grey border-b text-caption">
                <th className="py-2 pr-3 font-semibold">{t("proof.method")}</th>
                <th className="py-2 pr-3 font-semibold">{t("proof.ahead")}</th>
                <th className="py-2 text-right font-semibold">{t("proof.tableArea")}</th>
              </tr>
            </thead>
            <tbody>
              {proof.methods.flatMap((m) =>
                LEADS.map((lead) => (
                  <tr key={`${m.id}-${lead}`} className="border-line border-b">
                    <td className="py-2 pr-3">{name(m.id)}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {t("proof.hours", { hours: lead })}
                    </td>
                    <td className="py-2 text-right">
                      {km2(m.areaKm2[lead][0])}{" "}
                      <span className="text-grey whitespace-nowrap max-sm:block max-sm:text-caption">
                        ({km2(m.areaKm2[lead][1])} – {km2(m.areaKm2[lead][2])})
                      </span>
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="h-limits" className="bg-wash rounded-card p-6 lg:p-8">
          <h2 id="h-limits" className={`${H2} mb-4`}>
            {t("proof.limitsTitle")}
          </h2>
          <ul className="grid list-disc gap-3 pl-5">
            {limits.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          <p className="text-grey mt-5 text-caption">{t("proof.source")}</p>
        </section>
      </main>
      <footer className={`${WRAP} border-line border-t py-8`}>
        <LanguageSwitch className="max-w-sm" />
      </footer>
    </>
  );
}
