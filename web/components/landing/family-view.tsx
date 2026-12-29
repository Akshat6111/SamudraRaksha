"use client";

import { CircleCheck, Sailboat, Search, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { cn } from "@/lib/cn";
import { type Locale, LOCALE_NAMES, LOCALES } from "@/lib/i18n/locales";
import { FAMILY } from "@/lib/landing/family";

type State = "sea" | "late" | "safe";
type Note = "left" | "isLate" | "team" | "back";

const NOTES = {
  left: { time: "06:10", icon: Sailboat, look: "bg-wash" },
  isLate: { time: "18:30", icon: TriangleAlert, look: "bg-late-wash text-accent-deep" },
  team: { time: "18:42", icon: Search, look: "bg-wash" },
  back: { time: "21:10", icon: CircleCheck, look: "bg-safe-wash text-safe" },
};
const STORY = {
  sea: {
    clock: "14:05",
    icon: Sailboat,
    title: "atSea",
    line: "due",
    notes: ["left"],
    screen: "bg-sand-deep text-ink",
  },
  late: {
    clock: "18:42",
    icon: TriangleAlert,
    title: "late",
    line: "opened",
    notes: ["isLate", "team"],
    screen: "bg-late-screen text-white",
  },
  safe: {
    clock: "21:10",
    icon: CircleCheck,
    title: "safe",
    line: "home",
    notes: ["isLate", "team", "back"],
    screen: "bg-safe text-white",
  },
} as const;

const DEVICE =
  "border-device h-[500px] w-full max-w-[310px] justify-self-center overflow-hidden rounded-[44px] border-8 shadow-sheet lg:h-[540px]";

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; text: string; lang?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="bg-wash mt-2.5 grid auto-cols-fr grid-flow-col gap-1 rounded-full p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          lang={option.lang}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="aria-pressed:bg-ink font-device min-h-11 rounded-full text-small font-semibold aria-pressed:text-white"
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}

/** What a family's phone shows, in each language and at each stage of a trip. */
export function FamilyView() {
  const t = useTranslations("landing");
  const tc = useTranslations("common");
  const [lang, setLang] = useState<Locale>("en");
  const [state, setState] = useState<State>("late");
  const words = FAMILY[lang];
  const story = STORY[state];
  const Icon = story.icon;
  return (
    <article
      data-reveal
      className="bg-sand rounded-art mt-20 grid items-center gap-4 bg-[url(/art/coast.svg)] bg-cover bg-center px-3 py-5 max-lg:-mx-2 lg:mt-32 lg:grid-cols-[1.15fr_1fr_1fr] lg:gap-8 lg:p-12"
    >
      <div data-lift className="rounded-[20px] bg-white p-[22px] lg:p-8">
        <h3 className="mb-1.5 text-2xl font-semibold tracking-tight">{t("familyTitle")}</h3>
        <p className="text-grey mb-5 text-[1.0625rem]">{t("familyText")}</p>
        <Choice
          label={tc("language")}
          value={lang}
          onChange={setLang}
          options={LOCALES.map((value) => ({ value, text: LOCALE_NAMES[value], lang: value }))}
        />
        <Choice
          label={t("demoState")}
          value={state}
          onChange={setState}
          options={(["sea", "late", "safe"] as const).map((value) => ({
            value,
            text: t(value === "sea" ? "stateSea" : value === "late" ? "stateLate" : "stateSafe"),
          }))}
        />
        <p className="text-grey mt-5 text-caption">{t("familyNote")}</p>
      </div>
      <div className={cn(DEVICE, "bg-lock-screen px-3 py-7 text-white")}>
        <p className="font-figure mb-6 text-center text-[68px] leading-none font-extralight tracking-tight">
          {story.clock}
        </p>
        <ol aria-live="polite" lang={lang} className="grid gap-2">
          {[...story.notes].reverse().map((key: Note, i) => {
            const note = NOTES[key];
            const NoteIcon = note.icon;
            return (
              <li
                key={`${state}-${key}`}
                className={cn(
                  "text-ink grid grid-cols-[34px_1fr] gap-2.5 rounded-[18px] bg-white p-3",
                  i === 0 && "animate-slide-in",
                )}
              >
                <NoteIcon
                  aria-hidden="true"
                  className={cn("size-[34px] rounded-[9px] p-[7px]", note.look)}
                />
                <div>
                  <small className="text-grey block text-[11px]">SamudraRaksha · {note.time}</small>
                  <p className="mt-0.5 text-app leading-snug font-semibold">{words[key]}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <div
        aria-live="polite"
        lang={lang}
        className={cn(
          DEVICE,
          "flex flex-col items-center justify-center gap-1.5 p-6 text-center",
          story.screen,
        )}
      >
        <small className="text-small">{words.now}</small>
        <Icon aria-hidden="true" strokeWidth={1.5} className="mt-9 mb-3 size-[84px]" />
        <b className="text-[40px] leading-tight">{words[story.title]}</b>
        <strong className="mt-7 text-2xl">{words.name}</strong>
        <span className="text-body">{words[story.line]}</span>
      </div>
    </article>
  );
}
