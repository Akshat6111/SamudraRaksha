"use client";

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";

export type Tab = { id: string; label: string; content: ReactNode };

/** Underlined tabs with arrow-key movement. */
export function Tabs({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: Tab[];
  /** give both to keep the choice outside, such as when a map follows it */
  value?: string;
  onChange?: (id: string) => void;
}) {
  const [own, setOwn] = useState(tabs[0]?.id);
  const current = value ?? own;
  const setCurrent = (id: string) => {
    setOwn(id);
    onChange?.(id);
  };
  const base = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === current),
  );

  function move(event: KeyboardEvent) {
    const last = tabs.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setCurrent(tabs[next].id);
    buttons.current[next]?.focus();
  }

  return (
    <>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={move}
        className="border-line flex border-b px-3"
      >
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            ref={(node) => {
              buttons.current[i] = node;
            }}
            type="button"
            role="tab"
            id={`${base}-${tab.id}`}
            aria-selected={i === index}
            aria-controls={`${base}-panel`}
            tabIndex={i === index ? 0 : -1}
            onClick={() => setCurrent(tab.id)}
            className="text-grey aria-selected:border-ink aria-selected:text-ink h-11 flex-auto border-b-2 border-transparent text-small font-semibold whitespace-nowrap"
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${tabs[index]?.id}`}>
        {tabs[index]?.content}
      </div>
    </>
  );
}
