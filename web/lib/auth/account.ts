import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { serverClient } from "@/lib/supabase/server";

import { DEMO_COOKIE, type DemoRole, isDemoRole } from "./demo";
import { isRole, redirectFor, type Role } from "./roles";

/** A demo visitor has no id, so nothing can be read or written in their name. */
export type Account =
  | { demo: false; id: string; role: Role; name: string; disabled?: true }
  | { demo: true; id: null; role: DemoRole; name: "" };

/**
 * The signed-in person, else the demo visitor, else null. The token's signature is checked, and a
 * real account's role comes from our own profiles table, never from anything the user can edit.
 */
export const getAccount = cache(async (): Promise<Account | null> => {
  const supabase = await serverClient();
  const { data: claims } = await supabase.auth.getClaims();
  const id = claims?.claims.sub;
  if (!id) {
    const role = (await cookies()).get(DEMO_COOKIE)?.value;
    return isDemoRole(role) ? { demo: true, id: null, role, name: "" } : null;
  }
  const { data, error } = await supabase
    .from("profiles")
    .select("role, name")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`cannot read the profile: ${error.message}`);
  // a disabled account cannot read even its own profile, so the database is asked why
  if (!data) {
    const asked = await supabase.rpc("account_disabled");
    if (asked.data === true) {
      return { demo: false, id, role: "public", name: "", disabled: true };
    }
  }
  // a role this version does not know gets no screen
  return {
    demo: false,
    id,
    role: isRole(data?.role) ? data.role : "public",
    name: data?.name ?? "",
  };
});

/** Call at the top of every protected page: it redirects anyone who may not see it. */
export async function requireRole(...allowed: Role[]): Promise<Account> {
  const account = await getAccount();
  const elsewhere = redirectFor(allowed, account?.role ?? null);
  if (elsewhere || !account) redirect(elsewhere ?? "/signin");
  return account;
}
