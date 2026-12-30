import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAccount } from "./account";

const db = vi.hoisted(() => ({
  profile: null as { role: string; name: string } | null,
  disabled: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  serverClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "someone" } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: db.profile, error: null }) }),
      }),
    }),
    rpc: async () => ({ data: db.disabled }),
  }),
}));

describe("getAccount", () => {
  beforeEach(() => {
    db.profile = null;
    db.disabled = false;
  });

  it("marks a disabled account, which gets no screen of its old role", async () => {
    db.disabled = true;
    expect(await getAccount()).toMatchObject({ role: "public", disabled: true });
  });

  it("does not call an account with a profile disabled", async () => {
    db.profile = { role: "fisher", name: "A" };
    const account = await getAccount();
    expect(account).toMatchObject({ role: "fisher" });
    expect(account).not.toHaveProperty("disabled");
  });
});
