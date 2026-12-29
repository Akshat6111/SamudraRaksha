import { getTranslations } from "next-intl/server";

import demo from "@/public/demo/drift.json";
import { km2, proof } from "@/lib/proof/data";

import { Areas } from "./areas";
import { WRAP } from "./layout";

export async function AiSection() {
  const t = await getTranslations("landing");
  const ai = km2(proof.methods.find((m) => m.id === "ai")!.areaKm2["48"][0]);
  const note = "border-line border-t pt-4";
  return (
    <section
      id="ai"
      aria-labelledby="h-ai"
      className={`${WRAP} scroll-mt-20 pt-20 text-center lg:pt-32`}
    >
      <p
        data-reveal
        className="font-figure text-[clamp(84px,12vw,168px)] leading-none font-extralight tracking-[-0.045em]"
      >
        <span data-count={ai}>{ai}</span>
        <small className="text-grey ml-[0.12em] text-[0.26em] font-light tracking-normal">
          km²
        </small>
      </p>
      <h2
        id="h-ai"
        data-reveal
        className="text-soft before:bg-accent mx-auto mt-3.5 mb-9 max-w-[520px] text-lg font-medium tracking-tight text-balance before:mx-auto before:mb-4 before:block before:h-0.5 before:w-8 lg:mb-16 lg:text-[21px]"
      >
        {t("aiTitle")}
      </h2>
      <Areas />
      <div
        data-reveal
        className="text-grey mx-auto mt-9 grid max-w-[1120px] gap-4 text-left text-[13.5px] lg:mt-16 lg:grid-cols-[1fr_1fr_1.3fr] lg:gap-10"
      >
        <p className={note}>{t("noteCases", { cases: km2(proof.cases), buoys: proof.buoys })}</p>
        <p className={`${note} text-ink font-semibold`}>{t("noteNoTrack")}</p>
        <p className={note}>{t("noteDemo", { hero: km2(demo.ai.frames[48].area50), ai })}</p>
      </div>
    </section>
  );
}
