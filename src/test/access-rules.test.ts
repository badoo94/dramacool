import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, hasVipAccess, isEpisodeUnlocked } from "@/lib/app-store";
import { scopeForCategory } from "@/lib/series";

const now = Date.parse("2026-11-27T12:00:00Z");
const future = "2026-12-04T12:00:00Z";
const past = "2026-11-20T12:00:00Z";

describe("VIP plans per catalogue", () => {
  it("starts without simulated or purchased points", () => {
    expect(DEFAULT_STATE.coins).toBe(0);
  });
  it("a browser VIP flag never grants access", () => {
    expect(hasVipAccess("general", { localVip: true, afroUntil: null, generalUntil: null }, now)).toBe(false);
  });
  it("Afro Drama plan unlocks Afro Drama series only", () => {
    const access = { localVip: false, afroUntil: future, generalUntil: null };
    expect(hasVipAccess("afro", access, now)).toBe(true);
    expect(hasVipAccess("general", access, now)).toBe(false);
  });
  it("General plan unlocks the APIShort catalogue", () => {
    const access = { localVip: false, afroUntil: null, generalUntil: future };
    expect(hasVipAccess("general", access, now)).toBe(true);
  });
  it("expired plans no longer unlock", () => {
    expect(hasVipAccess("afro", { localVip: false, afroUntil: past, generalUntil: null }, now)).toBe(false);
  });
  it("Afro Drama category maps to the Afro plan", () => {
    expect(scopeForCategory("Afro Drama")).toBe("afro");
    expect(scopeForCategory("Romance")).toBe("general");
  });
  it("episodes marked Gratuit are open, VIP ones locked without access", () => {
    const st = { isVip: false, unlockedEpisodes: {} };
    expect(isEpisodeUnlocked(st, "db-1", 7, { isFree: true })).toBe(true);
    expect(isEpisodeUnlocked(st, "db-1", 0, { isFree: false })).toBe(false);
  });
});
