import { Check, Sailboat } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { PhoneScreen } from "@/components/phone/screen";
import { Button } from "@/components/ui/button";

export function BackSafe({
  name,
  time,
  account,
  onNew,
}: {
  name: string;
  time: string;
  account: ReactNode;
  onNew: () => void;
}) {
  const t = useTranslations("phone");
  return (
    <PhoneScreen
      tone="safe"
      centre
      account={account}
      actions={
        <Button variant="light" size="field" onClick={onNew}>
          <Sailboat aria-hidden="true" className="size-6" />
          {t("newTrip")}
        </Button>
      }
    >
      <span className="bg-white-a16 mt-14 mb-7 grid size-42 place-items-center rounded-full [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:mb-3 [@media(max-height:700px)]:size-28">
        <Check aria-hidden="true" strokeWidth={1.5} className="size-23" />
      </span>
      <h1 className="text-[2.5rem] leading-tight font-bold">{t("welcomeName", { name })}</h1>
      <p className="mt-2.5 text-[1.1875rem] leading-normal">{t("familyCanSee")}</p>
      <p className="mt-6 text-lg font-semibold">{t("returnedLabel")}</p>
      <p className="font-figure mt-1 text-[4.25rem] leading-none font-extralight">{time}</p>
    </PhoneScreen>
  );
}
