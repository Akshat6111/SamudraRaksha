"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { DEMO_COOKIE, isDemoRole } from "./demo";
import { HOMES } from "./roles";

/** Open a role's screen on made-up data. No account, password or code is involved. */
export async function tryAs(form: FormData) {
  const role = form.get("role");
  if (!isDemoRole(role)) redirect("/signin");
  // no maxAge: the pass ends when the browser closes
  (await cookies()).set(DEMO_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  redirect(HOMES[role]);
}

export async function leaveDemo() {
  (await cookies()).delete(DEMO_COOKIE);
  redirect("/signin");
}
