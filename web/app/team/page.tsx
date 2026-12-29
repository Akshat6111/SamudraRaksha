import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { TeamScreen } from "@/components/team/team-screen";
import { requireRole } from "@/lib/auth/account";

export default async function TeamPage() {
  const account = await requireRole("searcher");
  // the made-up team screen comes with Step 3.5
  if (account.demo) return <RolePlaceholder screen="team" account={account} step="3.5" />;
  return <TeamScreen account={<SignOutButton />} />;
}
