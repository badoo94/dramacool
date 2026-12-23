import { describe, expect, it } from "vitest";
import { funnelComparison, ratioPercent, visitSource } from "@/lib/funnel-rules";

describe("funnel rules", () => {
  it("compares signups to visits", () => {
    expect(ratioPercent(5, 10)).toBe(50);
    expect(ratioPercent(3, 0)).toBe(0);
    expect(funnelComparison(10, 5, 3)).toBe("5 inscriptions sur 10 visites · 3 premium");
  });
  it("detects the visit source", () => {
    expect(visitSource("?utm_source=facebook", "", "app.test")).toBe("facebook");
    expect(visitSource("", "https://www.whatsapp.com/x", "app.test")).toBe("whatsapp.com");
    expect(visitSource("", "https://app.test/a", "app.test")).toBe("Accès direct");
  });
});
