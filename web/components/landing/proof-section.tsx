import Link from "next/link";
import { getTranslations } from "next-intl/server";

import type { Replay } from "@/lib/replay/data";
import saved from "@/public/replay/300234066310410.json";

import { BuoyProof } from "./buoy-proof";
import { TITLE, WRAP } from "./layout";

/**
 * The 48 hour part of a replay file written by ml/08_replays.py; the rest stays on the server. The
 * buoy is the median-error one of the six, picked by that script's rule.
 */
function at48() {
  const replay = saved as unknown as Replay;
  const frame = replay.frames.find((f) => f.hour === 48)!;
  const truth = [replay.start, ...replay.frames.filter((f) => f.hour <= 48).map((f) => f.truth)];
  return { replay, frame, truth };
}

export async function ProofSection() {
  const t = await getTranslations();
  const { replay, frame, truth } = at48();
  const start = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(replay.startUtc));
  const facts = [
    [t("landing.factBuoy"), replay.buoy],
    [t("landing.factStart"), `${start} UTC`],
    [t("landing.factError"), t("replay.km", { km: frame.errorKm.toFixed(1) })],
    [t("landing.factInside"), t(frame.inside90 ? "replay.in90" : "replay.out90")],
  ];
  return (
    <section
      id="proof"
      aria-labelledby="h-proof"
      className={`${WRAP} scroll-mt-20 pt-24 text-center lg:pt-40`}
    >
      <h2 id="h-proof" data-reveal className={`${TITLE} mb-3`}>
        {t("landing.proofTitle")}
      </h2>
      <p data-reveal className="text-grey mb-10 text-[1.0625rem]">
        {t("landing.proofSub")}
      </p>
      <div className="grid items-center gap-8 text-left lg:grid-cols-[8fr_4fr] lg:gap-12">
        <BuoyProof
          data={{
            start: replay.start,
            past: replay.past,
            truth,
            ring50: frame.ring50,
            ring90: frame.ring90,
          }}
        />
        <div data-reveal>
          <dl>
            {facts.map(([name, value]) => (
              <div key={name} className="border-line border-b py-3.5">
                <dt className="text-grey text-small">{name}</dt>
                <dd className="mt-0.5 text-xl font-semibold break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-grey mt-3 text-caption">{t("landing.proofNote")}</p>
          <p className="mt-3 flex flex-wrap gap-x-6">
            <Link href="/proof" className="inline-block py-2.5 font-semibold underline">
              {t("landing.allResults")}
            </Link>
            <Link href="/replay" className="inline-block py-2.5 font-semibold underline">
              {t("replay.link")}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
