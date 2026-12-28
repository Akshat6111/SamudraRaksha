// @vitest-environment node
import { describe, expect, it } from "vitest";

import { DEMO_ROLES, isDemoRole } from "./demo";
import { HOMES, isRole, redirectFor, type Role } from "./roles";
import { signInProblem, toIndianNumber } from "./sign-in";

const ROLES = Object.keys(HOMES) as Role[];

describe("roles", () => {
  it("lets each role into its own page and sends it home from every other", () => {
    for (const home of new Set(Object.values(HOMES))) {
      const allowed = ROLES.filter((role) => HOMES[role] === home);
      for (const role of ROLES) {
        const expected = HOMES[role] === home ? null : HOMES[role];
        expect(redirectFor(allowed, role), `${role} -> ${home}`).toBe(expected);
      }
    }
  });

  it("sends a signed-out visitor to sign in", () => {
    expect(redirectFor(["controller"], null)).toBe("/signin");
  });

  it("does not mistake other text for a role", () => {
    expect(isRole("controller")).toBe(true);
    expect(isRole("superuser")).toBe(false);
    expect(isRole("toString")).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});

describe("demo pass", () => {
  it("offers every role that has a screen", () => {
    expect([...DEMO_ROLES].sort()).toEqual(ROLES.filter((role) => role !== "public").sort());
  });

  it("accepts nothing else", () => {
    expect(isDemoRole("family")).toBe(true);
    expect(isDemoRole("public")).toBe(false);
    expect(isDemoRole("superuser")).toBe(false);
    expect(isDemoRole(undefined)).toBe(false);
  });
});

describe("phone numbers", () => {
  it("accepts ten digits, with or without +91", () => {
    expect(toIndianNumber("00000 00007")).toBe("+910000000007");
    expect(toIndianNumber("+91 98765-43210")).toBe("+919876543210");
  });

  it("refuses anything else", () => {
    expect(toIndianNumber("12345")).toBeNull();
    expect(toIndianNumber("")).toBeNull();
    expect(toIndianNumber("+44 7911 123456 9")).toBeNull();
  });
});

describe("sign-in errors", () => {
  it("names the problem in words the screen has", () => {
    expect(signInProblem({ code: "otp_disabled" })).toBe("notDemo");
    expect(signInProblem({ code: "sms_send_failed" })).toBe("notDemo");
    expect(signInProblem({ code: "otp_expired" })).toBe("wrongCode");
    expect(signInProblem({ code: "invalid_credentials" })).toBe("wrongPassword");
    expect(signInProblem({ name: "AuthRetryableFetchError" })).toBe("network");
    expect(signInProblem({ code: "something_new" })).toBe("failed");
  });
});
