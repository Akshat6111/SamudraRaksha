import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { serverClient } from "@/lib/supabase/server";

import { isRole, redirectFor, type Role } from "./roles";

export type Account = { id: string; role: Role; name: string };

/**
 * The signed-in person, or null. The token's signature is checked, and the role comes from our
 * own profiles table, never from anything the user can edit.
 */
export const getAccount = cache(async (): Promise<Account | null> => {
  const supabase = await serverClient();
  const { data: claims } = await supabase.auth.getClaims();
  const id = claims?.claims.sub;
  if (!id) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("role, name")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`cannot read the profile: ${error.message}`);
  // a role this version does not know gets no screen
  return { id, role: isRole(data?.role) ? data.role : "public", name: data?.name ?? "" };
});

/** Call at the top of every protected page: it redirects anyone who may not see it. */
export async function requireRole(...allowed: Role[]): Promise<Account> {
  const account = await getAccount();
  const elsewhere = redirectFor(allowed, account?.role ?? null);
  if (elsewhere || !account) redirect(elsewhere ?? "/signin");
  return account;
}
