import { describe, expect, it } from "vitest";
import { matchesWord } from "./guess";

describe("guess check (K21)", () => {
  it("accepts the good word in any listed language", () => {
    expect(matchesWord("ฟ้าร้อง", ["ฟ้าร้อง", "Thunder"])).toBe(true);
    expect(matchesWord("thunder", ["ฟ้าร้อง", "Thunder"])).toBe(true);
  });

  it("ignores spaces, case and Unicode form", () => {
    expect(matchesWord("  Ice  Cream ", ["ไอศกรีม", "ice cream"])).toBe(true);
    expect(matchesWord("ฟ้า ร้อง", ["ฟ้าร้อง"])).toBe(true);
    expect(matchesWord("éclair", ["éclair"])).toBe(true);
  });

  it("rejects any other word, and an empty guess", () => {
    expect(matchesWord("ฟ้าแลบ", ["ฟ้าร้อง", "Thunder"])).toBe(false);
    expect(matchesWord("   ", [""])).toBe(false);
  });
});
