"use client";

import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, buttonClass } from "@/components/ui/button";

/** The Coast Guard's search and rescue number. A demo never dials it. */
export function CallButton({ demo, variant }: { demo: boolean; variant: "dark" | "light" }) {
  const t = useTranslations("phone");
  const [pressed, setPressed] = useState(false);
  const label = (
    <>
      <Phone aria-hidden="true" className="size-6" />
      {t("callCoastGuard")}
    </>
  );
  if (!demo) {
    return (
      <a href="tel:1554" className={buttonClass({ variant, size: "field" })}>
        {label}
      </a>
    );
  }
  return (
    <div className="text-center">
      <Button variant={variant} size="field" onClick={() => setPressed(true)}>
        {label}
      </Button>
      <p role="status" className="text-body font-semibold empty:hidden">
        {pressed && <span className="mt-1.5 block">{t("noCall")}</span>}
      </p>
    </div>
  );
}
