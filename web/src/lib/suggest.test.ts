import { describe, expect, it } from "vitest";
import { lastCategory, type Past } from "./suggest";

const past = (payee: string, category_id: number, direction: Past["direction"] = "debit"): Past => ({ payee, category_id, direction });
const t = { payee: " Campus Canteen ", direction: "debit" as const };

describe("lastCategory", () => {
  it("takes the newest match on payee (trimmed, any case) and direction", () => {
    expect(lastCategory([past("x", 9), past("CAMPUS CANTEEN", 1), past("campus canteen", 2)], t, [1, 2])).toBe(1);
  });
  it("never crosses directions", () => {
    expect(lastCategory([past("CAMPUS CANTEEN", 14, "credit")], t, [1, 14])).toBeNull();
  });
  it("suggests nothing outside the grid, without a payee or without history", () => {
    expect(lastCategory([past("CAMPUS CANTEEN", 99), past("CAMPUS CANTEEN", 1)], t, [1])).toBeNull();
    expect(lastCategory([past("", 1)], { payee: null, direction: "debit" }, [1])).toBeNull();
    expect(lastCategory(undefined, t, [1])).toBeNull();
  });
});
