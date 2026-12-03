import { describe, expect, it } from "vitest";
import { PAIR_COUNT } from "../logic/meta";
import { messages } from "./messages";
import { WORDS } from "./words";

describe("messages (I1, I2, K3)", () => {
  it("has the same keys in Thai and English", () => {
    expect(Object.keys(messages.en).sort()).toEqual(Object.keys(messages.th).sort());
  });

  it("covers every rejection code", () => {
    for (const code of ["wrong_phase", "not_waiting", "card_taken", "off_deck", "not_in_game", "invalid_move"]) expect(messages.th[`error.${code}`]).toBeTruthy();
  });

  it("holds both words of every pair the logic can draw", () => {
    expect(WORDS).toHaveLength(PAIR_COUNT);
    for (let i = 0; i < PAIR_COUNT; i++) {
      for (const word of [0, 1]) {
        expect(messages.th[`word.${i}.${word}`]).toBeTruthy();
        expect(messages.en[`word.${i}.${word}`]).toBeTruthy();
      }
      expect(messages.th[`word.${i}.0`]).not.toBe(messages.th[`word.${i}.1`]);
    }
  });

  it("uses every word once, so no pair gives away another", () => {
    for (const locale of ["th", "en"] as const) {
      const words = WORDS.flatMap((pair) => pair[locale].map((w) => w.toLocaleLowerCase()));
      expect(words.filter((w, i) => words.indexOf(w) !== i)).toEqual([]);
    }
  });
});
