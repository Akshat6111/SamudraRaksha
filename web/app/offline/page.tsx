import { CloudOff } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { StateCard } from "@/components/states/state-card";

/** What the service worker shows for any page it has not saved. */
export default async function OfflinePage() {
  const t = await getTranslations("states");
  return (
    <main className="grid min-h-dvh place-items-center">
      <StateCard icon={CloudOff} title={t("offlinePageTitle")} text={t("offlinePageText")} />
    </main>
  );
}
