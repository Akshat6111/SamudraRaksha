import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { RealTeam } from "@/components/team/real-team";
import { requireRole } from "@/lib/auth/account";

export default async function TeamPage() {
  const account = await requireRole("searcher");
  // the made-up team screen comes with Step 3.5
  if (account.demo) return <RolePlaceholder screen="team" account={account} step="3.5" />;
  return <RealTeam userId={account.id} />;
}
