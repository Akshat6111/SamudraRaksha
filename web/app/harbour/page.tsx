import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { requireRole } from "@/lib/auth/account";

export default async function HarbourPage() {
  const account = await requireRole("harbour_officer");
  return <RolePlaceholder screen="harbour" name={account.name} />;
}
