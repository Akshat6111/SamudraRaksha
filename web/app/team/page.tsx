import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { requireRole } from "@/lib/auth/account";

export default async function TeamPage() {
  const account = await requireRole("searcher");
  return <RolePlaceholder screen="team" account={account} step="3.5" />;
}
