"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { OfflineBanner } from "@/components/states/offline-banner";
import { TopBar } from "@/components/ui/top-bar";
import { cn } from "@/lib/cn";

import { useMedia } from "./use-media";

export type Panes = {
  /** the phone layout: a case drawer and a bottom sheet */
  narrow: boolean;
  sheet: boolean;
  closeDrawer: () => void;
};

/**
 * The control room's three columns. On a phone: a full map, the list in a drawer and the case in a
 * bottom sheet.
 */
export function RoomFrame({
  lead,
  actions,
  list,
  map,
  mapLabel,
  detail,
}: {
  lead: ReactNode;
  actions: ReactNode;
  list: (panes: Panes) => ReactNode;
  map: (panes: Panes) => ReactNode;
  mapLabel: string;
  detail: (panes: Panes) => ReactNode;
}) {
  const t = useTranslations();
  const narrow = useMedia("(max-width: 900px)");
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const aside = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const panes = { narrow, sheet, closeDrawer };

  // the open drawer takes the keyboard, closes on Escape and hands focus back
  const hidden = drawer && narrow;
  useEffect(() => {
    if (!hidden) return;
    const opener = menu.current;
    aside.current?.querySelector("button")?.focus();
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("keydown", escape);
      opener?.focus();
    };
  }, [hidden]);

  return (
    <div className="text-app flex h-dvh flex-col overflow-hidden">
      <div inert={hidden}>
        <TopBar title={t("screens.control")} lead={lead}>
          {actions}
        </TopBar>
        <OfflineBanner />
      </div>

      <main className="relative grid min-h-0 flex-1 grid-cols-[250px_1fr_300px] xl:grid-cols-[300px_1fr_340px] max-lg:block max-lg:overflow-hidden">
        <aside
          ref={aside}
          aria-label={t("room.cases")}
          className={cn(
            "border-line flex min-h-0 flex-col border-r bg-white max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:w-[min(316px,88%)] max-lg:rounded-r-card",
            !drawer && "max-lg:invisible max-lg:-translate-x-full",
          )}
        >
          {list(panes)}
        </aside>

        {hidden && (
          <button
            type="button"
            aria-label={t("room.closeList")}
            onClick={closeDrawer}
            className="bg-scrim-a45 absolute inset-0 z-20"
          />
        )}

        <section
          inert={hidden}
          aria-label={mapLabel}
          className="relative min-w-0 max-lg:absolute max-lg:inset-0"
        >
          {map(panes)}
          <button
            ref={menu}
            type="button"
            aria-label={t("room.openList")}
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
            className="shadow-float absolute top-3 left-3 z-10 hidden size-[46px] place-items-center rounded-full bg-white max-lg:grid"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
        </section>

        <aside
          inert={hidden}
          aria-label={t("room.caseDetails")}
          className={cn(
            "border-line flex min-h-0 flex-col border-l bg-white",
            "max-lg:shadow-sheet max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:rounded-t-card max-lg:border-0",
            sheet ? "max-lg:h-[min(560px,82%)]" : "max-lg:h-52",
          )}
        >
          <button
            type="button"
            aria-expanded={sheet}
            aria-label={sheet ? t("room.hideDetails") : t("room.showDetails")}
            onClick={() => setSheet(!sheet)}
            className="hidden h-11 w-full flex-none place-items-center max-lg:grid"
          >
            <i className="bg-handle h-[5px] w-10 rounded-full" />
          </button>
          <div className={cn("min-h-0 flex-1 overflow-auto", !sheet && "max-lg:overflow-hidden")}>
            {detail(panes)}
          </div>
        </aside>
      </main>
    </div>
  );
}

/** The white label at the top left of the map. */
export function MapChip({ children }: { children: ReactNode }) {
  return (
    <div className="border-line shadow-float absolute top-3.5 left-3.5 z-10 flex items-center gap-2 rounded-xl border bg-white px-3.5 py-2.5 font-medium whitespace-nowrap max-lg:top-3 max-lg:left-[68px] max-lg:min-h-[46px]">
      {children}
    </div>
  );
}
