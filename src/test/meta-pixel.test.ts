import { describe, expect, it } from "vitest";
import { priceValue } from "@/lib/meta-pixel";
describe("priceValue", () => {
  it("lit le montant du forfait", () => { expect(priceValue("1 500 FCFA")).toBe(1500); expect(priceValue("")).toBe(0); });
});
