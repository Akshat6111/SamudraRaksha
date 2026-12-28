/** The roles of public.app_role, and the screen each one opens on. */
export const HOMES = {
  fisher: "/phone",
  family: "/phone",
  searcher: "/team",
  harbour_officer: "/harbour",
  controller: "/control",
  admin: "/admin",
  public: "/no-access",
} as const;

export type Role = keyof typeof HOMES;

export const isRole = (value: unknown): value is Role =>
  typeof value === "string" && Object.hasOwn(HOMES, value);

/**
 * Where to send someone who asked for a page, or null when they may see it. `null` is someone
 * signed out.
 */
export function redirectFor(allowed: readonly Role[], role: Role | null): string | null {
  if (role === null) return "/signin";
  return allowed.includes(role) ? null : HOMES[role];
}
