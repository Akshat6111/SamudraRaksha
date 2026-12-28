import type { ReactNode } from "react";

import { Brand } from "./brand";

/** The 56px bar of every signed-in screen: brand, screen name, then whatever the screen needs. */
export function TopBar({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="border-line flex h-14 flex-none items-center gap-4 border-b px-4 text-app max-lg:gap-1.5 max-lg:px-2">
      <Brand className="text-base max-lg:[&>span]:sr-only" />
      <h1 className="border-line text-grey border-l pl-4 font-medium whitespace-nowrap max-xl:sr-only">
        {title}
      </h1>
      {lead}
      <div className="ml-auto flex items-center gap-3 max-lg:gap-1.5">{children}</div>
    </header>
  );
}
