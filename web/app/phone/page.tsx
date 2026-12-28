import type { Viewport } from "next";
import { getTranslations } from "next-intl/server";

import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { LeaveDemoButton } from "@/components/auth/sign-out-button";
import { DemoFamily } from "@/components/phone/demo/demo-family";
import { DemoFisher } from "@/components/phone/demo/demo-fisher";
import { DemoBadge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/account";
import { demoClock } from "@/lib/demo/clock";

export const viewport: Viewport = { viewportFit: "cover" };

export default async function PhonePage() {
  const account = await requireRole("fisher", "family");
  // demo and real never share a screen: a demo visitor gets components that reach no server
  if (!account.demo) return <RolePlaceholder screen="phone" account={account} step="3.3" />;
  const t = await getTranslations("common");
  const controls = (
    <>
      <span className="rounded-full bg-white">
        <DemoBadge label={t("demo")} />
      </span>
      <LeaveDemoButton />
    </>
  );
  const Screen = account.role === "fisher" ? DemoFisher : DemoFamily;
  return <Screen start={demoClock()} account={controls} />;
}
