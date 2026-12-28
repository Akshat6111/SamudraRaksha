"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";

import { Button } from "./button";

/** The confirmation asked before a closing or destructive action. */
export function ConfirmDialog({
  open,
  title,
  children,
  cancelLabel,
  confirmLabel,
  confirmDisabled = false,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  confirmDisabled?: boolean;
  onClose: (confirmed: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open === open) return;
    if (open) dialog.showModal();
    else dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape closes the native dialog; report it as "no"
      onCancel={() => onClose(false)}
      className="border-line rounded-dialog backdrop:bg-ink-a40 m-auto w-[360px] max-w-[calc(100vw-48px)] border p-5"
    >
      <h2 id={titleId} className="mb-2 text-lg font-semibold">
        {title}
      </h2>
      <div className="text-grey">{children}</div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={() => onClose(false)}>{cancelLabel}</Button>
        <Button variant="dark" disabled={confirmDisabled} onClick={() => onClose(true)}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
