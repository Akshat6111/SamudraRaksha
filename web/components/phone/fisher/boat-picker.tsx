import { useTranslations } from "next-intl";
import { useId } from "react";

import type { Boat } from "@/lib/trips/types";

/** Shown only to an owner of several boats. The phone's own list is the easiest to use. */
export function BoatPicker({
  boats,
  selected,
  onSelect,
}: {
  boats: Boat[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("phone");
  const id = useId();
  if (boats.length < 2) return null;
  return (
    <div className="mt-3 flex items-center gap-3">
      <label htmlFor={id} className="text-lg font-semibold">
        {t("boat")}
      </label>
      <select
        id={id}
        value={selected}
        onChange={(event) => onSelect(event.target.value)}
        className="border-line rounded-input min-h-12 min-w-0 flex-1 border bg-white px-3 text-lg"
      >
        {boats.map((boat) => (
          <option key={boat.id} value={boat.id}>
            {boat.regNo} · {boat.name}
          </option>
        ))}
      </select>
    </div>
  );
}
