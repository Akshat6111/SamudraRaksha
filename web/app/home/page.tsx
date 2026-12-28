import { redirect } from "next/navigation";

import { getAccount } from "@/lib/auth/account";
import { HOMES } from "@/lib/auth/roles";

/** Sends the signed-in person to their role's screen; there is no role picker. */
export default async function HomeRedirect() {
  const account = await getAccount();
  redirect(account ? HOMES[account.role] : "/signin");
}
