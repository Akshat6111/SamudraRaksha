import type { Viewport } from "next";
import { getTranslations } from "next-intl/server";

import { LeaveDemoButton } from "@/components/auth/sign-out-button";
import { DemoTeam } from "@/components/team/demo/demo-team";
import { RealTeam } from "@/components/team/real-team";
import { DemoBadge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/account";
import { serverClock } from "@/lib/phone/server-clock";

export const viewport: Viewport = { viewportFit: "cover" };

export default async function TeamPage() {
  const account = await requireRole("searcher");
  // demo and real never share a screen: the demo's components reach no server
  if (!account.demo) return <RealTeam userId={account.id} />;
  const t = await getTranslations("common");
  return (
    <DemoTeam
      start={serverClock()}
      account={
        <>
          <DemoBadge label={t("demo")} />
          <LeaveDemoButton />
        </>
      }
    />
  );
}
