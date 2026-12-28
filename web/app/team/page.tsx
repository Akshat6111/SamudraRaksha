import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { requireRole } from "@/lib/auth/account";

export default async function TeamPage() {
  const account = await requireRole("searcher");
  return <RolePlaceholder screen="team" name={account.name} step="3.5" />;
}
