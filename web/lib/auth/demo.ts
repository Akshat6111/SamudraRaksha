import { isRole, type Role } from "./roles";

/**
 * The "Try as…" demo pass: a cookie holding only a role name. It signs nobody in, so the database
 * and the drift API treat its holder as a signed-out visitor. Forging it opens only the made-up
 * pages the sign-in screen already offers.
 */
export const DEMO_COOKIE = "sr-demo";

export const DEMO_ROLES = [
  "fisher",
  "family",
  "searcher",
  "controller",
  "harbour_officer",
  "admin",
] as const satisfies readonly Role[];

export type DemoRole = (typeof DEMO_ROLES)[number];

export const isDemoRole = (value: unknown): value is DemoRole =>
  isRole(value) && (DEMO_ROLES as readonly Role[]).includes(value);
