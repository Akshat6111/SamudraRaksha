import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { LeaveDemoButton } from "@/components/auth/sign-out-button";
import { ControlRoom } from "@/components/demo/control-room";
import { requireRole } from "@/lib/auth/account";

export default async function ControlPage() {
  const account = await requireRole("controller");
  // the real control room is Step 3.4; demo visitors get the finished made-up one
  if (account.demo) return <ControlRoom leave={<LeaveDemoButton />} />;
  return <RolePlaceholder screen="control" account={account} step="3.4" />;
}
