import type { ReactNode } from "react";

import { Brand } from "./brand";

/** The 56px bar of every signed-in screen: brand, screen name, then whatever the screen needs. */
export function TopBar({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="border-line flex h-14 flex-none items-center gap-4 border-b px-4 text-app">
      <Brand className="text-base" />
      <h1 className="border-line text-grey border-l pl-4 font-medium whitespace-nowrap max-sm:sr-only">
        {title}
      </h1>
      <div className="ml-auto flex items-center gap-3">{children}</div>
    </header>
  );
}
