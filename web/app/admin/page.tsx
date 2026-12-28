import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { requireRole } from "@/lib/auth/account";

export default async function AdminPage() {
  const account = await requireRole("admin");
  return <RolePlaceholder screen="admin" name={account.name} />;
}
