import { describe, expect, it } from "vitest";
import { formatINR, keypad, rupeeParts, signedINR, toPaise } from "./money";

describe("formatINR", () => {
  it("uses Indian digit grouping and two decimals", () => {
    expect(formatINR(239900)).toBe("₹2,399.00");
    expect(formatINR(10000099)).toBe("₹1,00,000.99");
    expect(formatINR(7)).toBe("₹0.07");
  });
  it("splits rupees and paise for display", () => {
    expect(rupeeParts(1234567)).toEqual({ rupees: "12,345", paise: "67" });
  });
});

describe("signedINR", () => {
  it("prefixes money out with a minus sign and money in with a plus", () => {
    expect(signedINR(4500, "out")).toBe("−₹45.00");
    expect(signedINR(25000, "in")).toBe("+₹250.00");
    expect(signedINR(500000, "transfer")).toBe("₹5,000.00");
  });
});

describe("keypad", () => {
  it("builds an amount string with at most 2 decimals and one dot", () => {
    let s = "";
    for (const k of ["1", "2", "0", ".", "5", "0", "9", "."]) s = keypad(s, k);
    expect(s).toBe("120.50");
  });
  it("drops leading zeros and caps rupees at 7 digits", () => {
    expect(keypad("0", "5")).toBe("5");
    expect(keypad("", ".")).toBe("0.");
    expect(keypad("1234567", "8")).toBe("1234567");
  });
  it("deletes the last character", () => {
    expect(keypad("12.5", "del")).toBe("12.");
    expect(keypad("", "del")).toBe("");
  });
});

describe("toPaise", () => {
  it("converts typed strings to integer paise", () => {
    expect(toPaise("120.5")).toBe(12050);
    expect(toPaise("0.07")).toBe(7);
    expect(toPaise("99")).toBe(9900);
  });
  it("returns null for empty or zero", () => {
    expect(toPaise("")).toBeNull();
    expect(toPaise("0.")).toBeNull();
  });
});
