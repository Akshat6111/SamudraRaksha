"use client";

import { Menu } from "lucide-react";

/** The phone's way to the page's sections; the browser's own popover opens and closes it. */
export function SectionMenu({ label, links }: { label: string; links: [string, string][] }) {
  return (
    <>
      <button
        type="button"
        popoverTarget="sections"
        aria-label={label}
        className="border-line grid size-11 place-items-center rounded-full border bg-white lg:hidden"
      >
        <Menu aria-hidden="true" className="size-5" />
      </button>
      <nav
        id="sections"
        popover="auto"
        aria-label={label}
        onClick={(event) => {
          if ((event.target as Element).closest("a")) event.currentTarget.hidePopover();
        }}
        className="border-line shadow-sheet fixed inset-[68px_16px_auto_auto] m-0 w-56 rounded-2xl border bg-white p-2 [&:popover-open]:grid"
      >
        {links.map(([href, text]) => (
          <a key={href} href={href} className="flex min-h-11 items-center px-3">
            {text}
          </a>
        ))}
      </nav>
    </>
  );
}
