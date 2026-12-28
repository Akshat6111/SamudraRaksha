"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { StateCard } from "@/components/states/state-card";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { retry: () => void }) {
  const t = useTranslations();
  return (
    <main className="grid min-h-dvh place-items-center">
      <StateCard
        tone="bad"
        icon={TriangleAlert}
        title={t("states.errorTitle")}
        text={t("states.errorText")}
        action={
          <Button variant="dark" size="large" onClick={retry}>
            {t("common.retry")}
          </Button>
        }
      />
    </main>
  );
}
