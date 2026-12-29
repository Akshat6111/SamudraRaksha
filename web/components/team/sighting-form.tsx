"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { stamp } from "@/lib/i18n/stamp";
import type { LngLat } from "@/lib/map/geometry";
import type { SightingKind } from "@/lib/team/outbox";
import { shrinkPhoto } from "@/lib/team/photo";
import type { Position } from "@/lib/team/use-tracker";

/** A GPS position older than this is not offered as "where I am". */
const FRESH_MS = 10 * 60_000;

export const place = ([lon, lat]: LngLat) => `${lat.toFixed(3)}° N, ${lon.toFixed(3)}° E`;

export type SightingValues = {
  seen: SightingKind;
  position: LngLat;
  jpeg: ArrayBuffer | null;
  at: string;
};

/** What was seen and where. It takes the place of the buttons, so the map stays in reach. */
export function SightingForm({
  firstKind,
  position,
  tapped,
  openedAt,
  onClearTap,
  onSend,
  onCancel,
}: {
  firstKind: SightingKind;
  position: Position | null;
  tapped: LngLat | null;
  /** when the searcher pressed the button: the time of what they saw */
  openedAt: number;
  onClearTap: () => void;
  onSend: (values: SightingValues) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("team");
  const locale = useLocale();
  const [seen, setSeen] = useState<SightingKind>(firstKind);
  const [jpeg, setJpeg] = useState<ArrayBuffer | null>(null);
  const [photo, setPhoto] = useState<"none" | "reading" | "failed">("none");

  const mine = position && openedAt - position.time < FRESH_MS ? position : null;
  const at = tapped ?? mine?.at ?? null;

  async function choose(file: File | undefined) {
    setJpeg(null);
    if (!file) return setPhoto("none");
    setPhoto("reading");
    try {
      setJpeg(await shrinkPhoto(file));
      setPhoto("none");
    } catch {
      setPhoto("failed");
    }
  }

  return (
    <div className="grid gap-3">
      <h2 className="text-lg font-semibold">{t("sightingTitle")}</h2>
      <Segmented<SightingKind>
        label={t("kindLabel")}
        value={seen}
        onChange={setSeen}
        options={[
          { value: "boat", label: t("boat") },
          { value: "debris", label: t("debris") },
          { value: "other", label: t("other") },
        ]}
      />
      <p>
        {tapped
          ? t("atTap", { position: place(tapped) })
          : mine
            ? t("atMe", { position: place(mine.at), time: stamp(locale, mine.time, false) })
            : t("noPosition")}
      </p>
      <p className="text-grey text-caption">{t("tapHint")}</p>
      {tapped && mine && (
        <Button size="large" onClick={onClearTap}>
          {t("useMine")}
        </Button>
      )}
      <label className="grid gap-1.5">
        <span className="font-semibold">{t("photo")}</span>
        <input
          type="file"
          accept="image/*"
          className="min-h-11 py-2"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </label>
      {photo === "failed" && (
        <p role="alert" className="text-accent-deep">
          {t("photoFailed")}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button size="tall" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button
          variant="dark"
          size="tall"
          disabled={!at || photo === "reading"}
          onClick={() =>
            at && onSend({ seen, position: at, jpeg, at: new Date(openedAt).toISOString() })
          }
        >
          {t("send")}
        </Button>
      </div>
    </div>
  );
}
