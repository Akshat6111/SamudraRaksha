import { RolePlaceholder } from "@/components/auth/role-placeholder";
import { requireRole } from "@/lib/auth/account";

export default async function PhonePage() {
  const account = await requireRole("fisher", "family");
  return <RolePlaceholder screen="phone" account={account} step="3.3" />;
}
