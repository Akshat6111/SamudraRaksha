import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { requireRole } from "@/lib/auth/account";

export default async function ControlPage() {
  const account = await requireRole("controller");
  return <RolePlaceholder screen="control" name={account.name} step="3.4" />;
}
