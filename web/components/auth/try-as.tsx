import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { tryAs } from "@/lib/auth/demo-actions";
import { DEMO_ROLES } from "@/lib/auth/demo";

/** The "Demo accounts" fold-out: one button per role, with no password or code anywhere. */
export async function TryAs() {
  const t = await getTranslations("signin");
  return (
    <details className="text-center">
      <summary className="text-grey text-caption cursor-pointer touch:py-[13px]">
        {t("demoAccounts")}
      </summary>
      <p className="text-grey mt-2 text-caption">{t("tryAs")}</p>
      <form action={tryAs} className="mt-2 grid grid-cols-2 gap-2">
        {DEMO_ROLES.map((role) => (
          <Button key={role} type="submit" name="role" value={role} size="small">
            {t(`roles.${role}`)}
          </Button>
        ))}
      </form>
    </details>
  );
}
