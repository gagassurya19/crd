import { describe, expect, it } from "vitest";
import { APP_ROLES } from "@/lib/auth/access";
import { DEMO_ACCOUNTS, ROLE_TUTORIALS, SEED_ACCOUNTS, demoPassword } from "@/app/login/demo-accounts";

describe("demo login", () => {
  it("hides the password unless DEMO_LOGIN=true", () => {
    expect(demoPassword({ SEED_PASSWORD: "secret-123" })).toBeNull();
    expect(demoPassword({ DEMO_LOGIN: "1", SEED_PASSWORD: "secret-123" })).toBeNull();
    expect(demoPassword({ DEMO_LOGIN: "true" })).toBeNull();
    expect(demoPassword({ DEMO_LOGIN: "true", SEED_PASSWORD: "secret-123" })).toBe("secret-123");
  });

  it("covers every role with a demo account and a tutorial", () => {
    for (const role of APP_ROLES) {
      expect(DEMO_ACCOUNTS.some((a) => a.role === role)).toBe(true);
      expect(ROLE_TUTORIALS.some((t) => t.role === role)).toBe(true);
    }
    expect(DEMO_ACCOUNTS.every((a) => a.email.endsWith("@branchx.test"))).toBe(true);
  });

  it("lists all 23 seed accounts with unique codes and dummy emails", () => {
    expect(SEED_ACCOUNTS).toHaveLength(23);
    expect(new Set(SEED_ACCOUNTS.map((a) => a.email)).size).toBe(23);
    expect(SEED_ACCOUNTS[0]).toMatchObject({ staffCode: "KCP-001", name: "Branch Manager", email: "bm@branchx.test" });
    expect(SEED_ACCOUNTS[22]).toMatchObject({ staffCode: "KCP-023", name: "Driver 2", email: "driver2@branchx.test" });
    expect(SEED_ACCOUNTS.every((a) => a.email.endsWith("@branchx.test") && a.roles.includes("perujuk"))).toBe(true);
  });

  it("includes every quick demo account with its role", () => {
    for (const demo of DEMO_ACCOUNTS) {
      const account = SEED_ACCOUNTS.find((a) => a.email === demo.email);
      expect(account?.roles).toContain(demo.role);
    }
  });
});
