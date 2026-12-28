"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { ConfirmDialog } from "@/components/ui/dialog";
import { canSend, NOTE_LENGTH } from "@/lib/trips/logic";
import { type Report, REPORT_REASONS, type ReportReason } from "@/lib/trips/types";

const WORDS = {
  called_for_help: "reasonCalled",
  bad_weather: "reasonWeather",
  no_contact: "reasonNoContact",
  other: "reasonOther",
} as const;

/** Asks why before anything is sent. Mount it only while open, so it starts empty. */
export function ReportDialog({
  title,
  adding = false,
  onClose,
}: {
  title: string;
  /** a case is already open: nothing new is opened */
  adding?: boolean;
  onClose: (report: Report | null) => void;
}) {
  const t = useTranslations("phone");
  const id = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  return (
    <ConfirmDialog
      open
      title={title}
      cancelLabel={t("cancel")}
      confirmLabel={t("sendReport")}
      confirmDisabled={!canSend({ reason, note })}
      onClose={(yes) => onClose(yes && reason ? { reason, note: note.trim() } : null)}
    >
      <div className="text-ink text-left">
        <fieldset>
          <legend className="text-lg font-semibold">{t("reportWhy")}</legend>
          {REPORT_REASONS.map((value) => (
            <label key={value} className="flex min-h-12 items-center gap-3 text-[1.0625rem]">
              <input
                type="radio"
                name={id}
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="accent-ink size-5 flex-none"
              />
              {t(WORDS[value])}
            </label>
          ))}
        </fieldset>
        {reason === "other" && (
          <label className="mt-2 block font-semibold">
            {t("noteLabel")}
            <textarea
              value={note}
              maxLength={NOTE_LENGTH}
              rows={3}
              onChange={(event) => setNote(event.target.value)}
              className="border-line rounded-input mt-1 block w-full border p-3 text-base font-normal"
            />
          </label>
        )}
        <p className="text-grey mt-3 text-app">{t(adding ? "addTells" : "reportTells")}</p>
      </div>
    </ConfirmDialog>
  );
}
