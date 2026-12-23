import { describe, expect, it } from "vitest";
import { profilePlanStatus } from "@/lib/profile-rules";

const now = new Date("2026-12-08T12:00:00Z").getTime();
const future = "2026-12-31T23:59:59Z";
const past = "2026-12-01T00:00:00Z";

describe("plan displayed on the user profile", () => {
  it("shows Plan gratuit when neither VIP access is active", () => {
    expect(profilePlanStatus({ vip_afro_until: null, vip_general_until: null }, now)).toMatchObject({ label: "Plan gratuit", isPremium: false });
  });

  it("shows Plan premium when either VIP access is active", () => {
    expect(profilePlanStatus({ vip_afro_until: future, vip_general_until: null }, now)).toMatchObject({ label: "Plan premium", isPremium: true, afroActive: true });
    expect(profilePlanStatus({ vip_afro_until: null, vip_general_until: future }, now)).toMatchObject({ label: "Plan premium", isPremium: true, generalActive: true });
  });

  it("does not call an expired subscription premium", () => {
    expect(profilePlanStatus({ vip_afro_until: past, vip_general_until: past }, now)).toMatchObject({ label: "Plan gratuit", isPremium: false });
  });
});
