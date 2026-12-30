import { WakeUp } from "@/components/api/wake-up";
import { LiveControlRoom } from "@/components/control/live/control-room";
import { LeaveDemoButton, SignOutButton } from "@/components/auth/sign-out-button";
import { ControlRoom } from "@/components/demo/control-room";
import { requireRole } from "@/lib/auth/account";
import { serverClock } from "@/lib/phone/server-clock";

export default async function ControlPage() {
  const account = await requireRole("controller");
  // demo visitors get the made-up control room; only a real controller reaches live data
  if (account.demo) return <ControlRoom leave={<LeaveDemoButton />} />;
  return (
    <>
      <WakeUp />
      <LiveControlRoom
        userId={account.id}
        start={serverClock()}
        account={
          <>
            <span className="text-grey max-xl:sr-only">{account.name}</span>
            <SignOutButton />
          </>
        }
      />
    </>
  );
}
