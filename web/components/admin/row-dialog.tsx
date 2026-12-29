"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Field as TextField } from "@/components/ui/field";
import type { Field } from "@/lib/admin/demo";

export type Editing = { title: string; values: string[] } | null;

/** Adds or changes one row. The first column names the row, so it may not be empty. */
export function RowDialog({
  editing,
  fields,
  say,
  onClose,
}: {
  editing: Editing;
  fields: Field[];
  /** how a column's option reads on screen */
  say: (field: Field, value: string) => string;
  onClose: (values: string[] | null) => void;
}) {
  const t = useTranslations("admin");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open === Boolean(editing)) return;
    if (editing) dialog.showModal();
    else dialog.close();
  }, [editing]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onClose(fields.map((field) => String(data.get(field.id) ?? "").trim()));
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={() => onClose(null)}
      className="border-line rounded-dialog backdrop:bg-ink-a40 m-auto w-[420px] max-w-[calc(100vw-32px)] border p-5"
    >
      {editing && (
        // a new key starts the boxes afresh for each row
        <form key={editing.title + editing.values.join()} onSubmit={save} className="grid gap-3">
          <h2 id={titleId} className="text-lg font-semibold">
            {editing.title}
          </h2>
          {fields.map((field, i) =>
            field.options ? (
              <label key={field.id} className="grid gap-1.5 font-semibold">
                {t(field.id)}
                <select
                  name={field.id}
                  defaultValue={editing.values[i]}
                  className="border-line rounded-input h-[50px] border bg-white px-3 font-normal"
                >
                  {field.options.map((option) => (
                    <option key={option} value={option}>
                      {say(field, option)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <TextField
                key={field.id}
                label={t(field.id)}
                name={field.id}
                defaultValue={editing.values[i]}
                maxLength={60}
                required={i === 0}
                // spaces alone are not a name
                pattern={i === 0 ? ".*\\S.*" : undefined}
              />
            ),
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button onClick={() => onClose(null)}>{t("cancel")}</Button>
            <Button type="submit" variant="dark">
              {t("save")}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
