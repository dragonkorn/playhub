import { runGameTestKit, seededRandom, type TestKitAdapter } from "@playhub/game-contract/testing";
import { describe, expect, it } from "vitest";
import { khamKlai, maxBad, rolesFor } from "./index";
import { MAX_GUESS, PAIR_COUNT } from "./meta";
import type { Move, Options, Role, State, View } from "./types";

const random = seededRandom(11);
const seats = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);
const start = (count = 5, seed = 3, options: Options = { blank: true, bad: null }): State => khamKlai.setup({ players: seats(count), options, random: seededRandom(seed) });

function apply(state: State, player: string, move: Move): State {
  const result = khamKlai.applyMove(state, player, move, random);
  if (!result.ok) throw new Error(result.code);
  return result.state;
}

const rejection = (state: State, player: string, move: Move) => {
  const result = khamKlai.applyMove(state, player, move, random);
  return result.ok ? null : result.code;
};

/** One seat claims the phone, picks a card and passes it on. */
function dealOne(state: State, player: string, card: number): State {
  const claimed = apply(state, khamKlai.activePlayers(state)[0]!, { type: "claim", player });
  return apply(apply(claimed, player, { type: "pick", card }), player, { type: "pass" });
}

/** Deals every seat the lowest free card, in seat order, so seat i holds card i. */
function dealAll(state: State): State {
  let next = state;
  while (next.phase === "deal") {
    const player = next.order.find((p) => !next.dealt.includes(p))!;
    const taken = new Set(Object.values(next.held));
    next = dealOne(next, player, next.cards.findIndex((_, i) => !taken.has(i)));
  }
  return next;
}

/** A dealt 5-player game with fixed roles: p0 p1 p2 good, p3 bad, p4 blank. */
function fixed(roles: Role[] = ["good", "good", "good", "bad", "blank"]): State {
  const state = { ...start(roles.length), cards: roles };
  return dealAll(state);
}

const out = (state: State, player: string) => apply(state, state.order[0]!, { type: "out", player });

describe("setup", () => {
  it("has one option, blank, on by default (K1)", () => {
    expect(khamKlai.defaultOptions).toEqual({ blank: true, bad: null });
    expect(khamKlai.parseOptions({})).toEqual({ blank: true, bad: null });
    expect(khamKlai.parseOptions({ blank: false })).toEqual({ blank: false, bad: null });
    expect(khamKlai.parseOptions({ blank: true, any: 1 })).toEqual({ blank: true, bad: null });
    expect(khamKlai.parseOptions({ blank: "no" })).toBeNull();
    expect(khamKlai.parseOptions(null)).toBeNull();
  });

  it("supports 5 to 20 players", () => {
    expect([khamKlai.meta.minPlayers, khamKlai.meta.maxPlayers]).toEqual([5, 20]);
  });

  it("deals the role counts for 5 to 20 players, one card each, good ahead by at least 2 (K2, K4)", () => {
    const expected: Record<number, [number, number]> = {
      5: [3, 1], 6: [4, 1], 7: [4, 2], 8: [5, 2], 9: [5, 3], 10: [6, 3], 11: [7, 3], 12: [7, 4],
      13: [8, 4], 14: [9, 4], 15: [9, 5], 16: [10, 5], 17: [11, 5], 18: [11, 6], 19: [12, 6], 20: [13, 6],
    };
    for (let count = 5; count <= 20; count++) {
      expect(expected[count]![0] - expected[count]![1]).toBeGreaterThanOrEqual(2);
      const cards = start(count).cards;
      expect(cards).toHaveLength(count);
      expect(cards.filter((r) => r === "good")).toHaveLength(expected[count]![0]);
      expect(cards.filter((r) => r === "bad")).toHaveLength(expected[count]![1]);
      expect(cards.filter((r) => r === "blank")).toHaveLength(1);
      expect(rolesFor(count)).toHaveLength(count);
    }
  });

  it("with no blank player, deals the same bad count and one more good (K1, K2)", () => {
    for (let count = 5; count <= 20; count++) {
      const withBlank = start(count).cards;
      const cards = start(count, 3, { blank: false, bad: null }).cards;
      expect(cards).toHaveLength(count);
      expect(cards.filter((r) => r === "blank")).toHaveLength(0);
      expect(cards.filter((r) => r === "bad")).toHaveLength(withBlank.filter((r) => r === "bad").length);
      expect(cards.filter((r) => r === "good")).toHaveLength(withBlank.filter((r) => r === "good").length + 1);
      expect(start(count, 3, { blank: false, bad: null }).blank).toBe(false);
    }
  });

  it("shuffles the cards, and draws a pair and its good word with random (K3, K4)", () => {
    const decks = new Set<string>();
    const goods = new Set<number>();
    for (let seed = 1; seed < 30; seed++) {
      const state = start(5, seed);
      decks.add(state.cards.join());
      goods.add(state.goodWord);
      expect(state.pair >= 0 && state.pair < PAIR_COUNT).toBe(true);
    }
    expect(decks.size).toBeGreaterThan(5);
    expect([...goods].sort()).toEqual([0, 1]);
  });
});

describe("no repeated pairs (K3a)", () => {
  /** Plays games back to back on one device, each handed the one before. */
  function series(count: number, seed: number) {
    const rand = seededRandom(seed);
    const games: State[] = [];
    for (let i = 0; i < count; i++) games.push(khamKlai.setup({ players: seats(5), options: { blank: true, bad: null }, random: rand, previous: games.at(-1) }));
    return games;
  }

  it("has 100 pairs", () => {
    expect(PAIR_COUNT).toBe(100);
  });

  it("never repeats a pair within any 10 games in a row", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const pairs = series(60, seed).map((g) => g.pair);
      for (let i = 0; i + 10 <= pairs.length; i++) expect(new Set(pairs.slice(i, i + 10)).size).toBe(10);
    }
  });

  it("keeps the last 10 pairs, this game's last", () => {
    const games = series(12, 5);
    expect(games[0]!.recent).toEqual([games[0]!.pair]);
    expect(games[11]!.recent).toEqual(games.slice(2).map((g) => g.pair));
  });

  it("treats a missing or malformed previous game as none", () => {
    for (const previous of [undefined, null, "x", { recent: "x" }, { recent: [1.5, -1, 400, "2"] }]) {
      const state = khamKlai.setup({ players: seats(5), options: { blank: true, bad: null }, random: seededRandom(2), previous });
      expect(state.recent).toEqual([state.pair]);
    }
  });

  it("keeps only valid pairs from a partly malformed history", () => {
    const state = khamKlai.setup({ players: seats(5), options: { blank: true, bad: null }, random: seededRandom(2), previous: { recent: [3, "x", 4] } });
    expect(state.recent).toEqual([3, 4, state.pair]);
    expect([3, 4]).not.toContain(state.pair);
  });
});

describe("dealing", () => {
  it("starts with nobody holding the phone and every seat waiting (K5)", () => {
    const state = start();
    expect(state.phase).toBe("deal");
    expect(state.current).toBeNull();
    expect(khamKlai.activePlayers(state)).toEqual(seats(5));
  });

  it("lets any waiting seat claim the phone, then only they are active (K5)", () => {
    const state = apply(start(), "p0", { type: "claim", player: "p3" });
    expect(state.current).toBe("p3");
    expect(khamKlai.activePlayers(state)).toEqual(["p3"]);
    expect(rejection(state, "p3", { type: "claim", player: "p1" })).toBe("wrong_phase");
    expect(rejection(start(), "p0", { type: "claim", player: "zz" })).toBe("not_waiting");
  });

  it("hands the phone back with cancel before the pick only (K5)", () => {
    const claimed = apply(start(), "p0", { type: "claim", player: "p3" });
    const back = apply(claimed, "p3", { type: "cancel" });
    expect(back.current).toBeNull();
    expect(khamKlai.activePlayers(back)).toEqual(seats(5));
    const picked = apply(claimed, "p3", { type: "pick", card: 0 });
    expect(rejection(picked, "p3", { type: "cancel" })).toBe("wrong_phase");
  });

  it("picks a free card, then passes, leaving the seat dealt and the phone free (K6, K7)", () => {
    let state = apply(apply(start(), "p0", { type: "claim", player: "p2" }), "p2", { type: "pick", card: 2 });
    expect(state.held).toEqual({ p2: 2 });
    expect(rejection(state, "p2", { type: "pick", card: 1 })).toBe("wrong_phase");
    state = apply(state, "p2", { type: "pass" });
    expect(state.current).toBeNull();
    expect(state.dealt).toEqual(["p2"]);
    expect(khamKlai.activePlayers(state)).toEqual(["p0", "p1", "p3", "p4"]);
    expect(rejection(state, "p0", { type: "claim", player: "p2" })).toBe("not_waiting");
    state = apply(state, "p0", { type: "claim", player: "p4" });
    expect(rejection(state, "p4", { type: "pick", card: 2 })).toBe("card_taken");
    expect(rejection(state, "p4", { type: "pick", card: 5 })).toBe("off_deck");
    expect(rejection(state, "p4", { type: "pass" })).toBe("wrong_phase");
  });

  it("begins play after the last waiting seat passes, in any order (K7, K8)", () => {
    let state = start();
    for (const [card, player] of ["p4", "p1", "p3", "p0", "p2"].entries()) state = dealOne(state, player, card);
    expect(state.phase).toBe("play");
    expect(state.held).toEqual({ p4: 0, p1: 1, p3: 2, p0: 3, p2: 4 });
    expect(khamKlai.activePlayers(state)).toEqual(seats(5));
    expect(rejection(state, "p0", { type: "pick", card: 0 })).toBe("wrong_phase");
  });
});

describe("play", () => {
  it("votes a player out and reveals their role, but not their word (K9, K18)", () => {
    const state = out(fixed(), "p1");
    expect(state.out).toEqual(["p1"]);
    expect(khamKlai.eliminatedPlayers(state)).toEqual(["p1"]);
    expect(khamKlai.activePlayers(state)).toEqual(["p0", "p2", "p3", "p4"]);
    const view = khamKlai.viewFor(state, "p0");
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.seats.find((s) => s.id === "p1")).toEqual({ id: "p1", out: true, role: "good" });
    expect(view.goodWord).toBeNull();
    expect(view.badWord).toBeNull();
    expect(view.seats.find((s) => s.id === "p0")).toEqual({ id: "p0", out: false });
    expect(view.lastOut).toBe("p1");
  });

  it("rejects a vote on an out or unknown player (K9)", () => {
    const state = out(fixed(), "p1");
    expect(rejection(state, "p0", { type: "out", player: "p1" })).toBe("not_in_game");
    expect(rejection(state, "p0", { type: "out", player: "zz" })).toBe("not_in_game");
  });

  it("waits for the blank player's guess, who alone is active (K10)", () => {
    const state = out(fixed(), "p4");
    expect(state.phase).toBe("guess");
    expect(khamKlai.activePlayers(state)).toEqual(["p4"]);
    expect(rejection(state, "p4", { type: "out", player: "p0" })).toBe("wrong_phase");
    const view = khamKlai.viewFor(state, "p4");
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.goodWord).toEqual({ pair: state.pair, word: state.goodWord });
  });

  it("ends at once with a right guess, the blank player winning alone (K11, K14)", () => {
    const state = apply(out(fixed(), "p4"), "p4", { type: "guess", text: "ฟ้าร้อง", correct: true });
    expect(state.phase).toBe("finished");
    expect(state.winner).toBe("blank");
    expect(khamKlai.outcome(state)).toEqual({ done: true, ranking: [["p4"], ["p0", "p1", "p2", "p3"]] });
  });

  it("goes on after a wrong guess, hiding the good word again (K11)", () => {
    const state = apply(out(fixed(), "p4"), "p4", { type: "guess", text: "ฝน", correct: false });
    expect(state.phase).toBe("play");
    expect(state.guess).toEqual({ text: "ฝน", correct: false });
    expect(khamKlai.activePlayers(state)).toEqual(["p0", "p1", "p2", "p3"]);
    const view = khamKlai.viewFor(state, "p0");
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.goodWord).toBeNull();
  });

  it("parses guesses of 1 to 40 trimmed characters (K11)", () => {
    expect(khamKlai.parseMove({ type: "guess", text: "  ฟ้า  ", correct: true })).toEqual({ type: "guess", text: "ฟ้า", correct: true });
    expect(khamKlai.parseMove({ type: "guess", text: "   ", correct: true })).toBeNull();
    expect(khamKlai.parseMove({ type: "guess", text: "ก".repeat(MAX_GUESS + 1), correct: true })).toBeNull();
    expect(khamKlai.parseMove({ type: "guess", text: "ฟ้า", correct: "yes" })).toBeNull();
    expect(khamKlai.parseMove({ type: "pick", card: 1.5 })).toBeNull();
    expect(khamKlai.parseMove({ type: "out", player: 3 })).toBeNull();
    expect(khamKlai.parseMove({ type: "pass" })).toEqual({ type: "pass" });
  });
});

describe("who starts each round (K24)", () => {
  it("draws a starter when play begins, never the blank player", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const state = dealAll({ ...start(5, seed), cards: ["good", "good", "good", "bad", "blank"] });
      expect(state.starter).not.toBeNull();
      expect(state.starter).not.toBe("p4");
    }
  });

  it("can start with any seat still in but the blank one", () => {
    const starters = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) starters.add(dealAll({ ...start(5, seed), cards: ["good", "good", "good", "bad", "blank"] }).starter!);
    expect([...starters].sort()).toEqual(["p0", "p1", "p2", "p3"]);
  });

  it("redraws after a vote, from those still in, never the blank player", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rand = seededRandom(seed);
      const state = dealAll({ ...start(7, seed), cards: ["good", "good", "good", "good", "bad", "bad", "blank"] });
      const result = khamKlai.applyMove(state, "p0", { type: "out", player: "p0" }, rand);
      if (!result.ok) throw new Error(result.code);
      expect(["p1", "p2", "p3", "p4", "p5"]).toContain(result.state.starter);
    }
  });

  it("redraws after a wrong guess, once the blank player is out", () => {
    const state = apply(out(fixed(), "p4"), "p4", { type: "guess", text: "x", correct: false });
    expect(["p0", "p1", "p2", "p3"]).toContain(state.starter);
    const view = khamKlai.viewFor(state, "p0");
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.starter).toBe(state.starter);
  });
});

describe("looking again (K25)", () => {
  it("shows only the peeking seat its own card, and makes them the only active seat", () => {
    const state = apply(fixed(), "p0", { type: "peek", player: "p3" });
    expect(state.peeking).toBe("p3");
    expect(khamKlai.activePlayers(state)).toEqual(["p3"]);
    const own = khamKlai.viewFor(state, "p3");
    if (own.phase === "deal") throw new Error("still dealing");
    expect(own.peek).toEqual({ player: "p3", word: { pair: state.pair, word: state.goodWord === 0 ? 1 : 0 } });
    expect(JSON.stringify(own)).not.toMatch(/"role"/);
    const other = khamKlai.viewFor(state, "p0");
    if (other.phase === "deal") throw new Error("still dealing");
    expect(other.peek).toBeNull();
  });

  it("shows the blank player that they have no word", () => {
    const view = khamKlai.viewFor(apply(fixed(), "p0", { type: "peek", player: "p4" }), "p4");
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.peek).toEqual({ player: "p4", word: null });
  });

  it("blocks votes and other peeks until unpeek", () => {
    const state = apply(fixed(), "p0", { type: "peek", player: "p1" });
    expect(rejection(state, "p1", { type: "out", player: "p2" })).toBe("wrong_phase");
    expect(rejection(state, "p1", { type: "peek", player: "p2" })).toBe("wrong_phase");
    const done = apply(state, "p1", { type: "unpeek" });
    expect(done.peeking).toBeNull();
    expect(khamKlai.activePlayers(done)).toEqual(seats(5));
    expect(rejection(done, "p0", { type: "unpeek" })).toBe("wrong_phase");
  });

  it("refuses a seat that is out or unknown, and peeks outside play", () => {
    const state = out(fixed(), "p1");
    expect(rejection(state, "p0", { type: "peek", player: "p1" })).toBe("not_in_game");
    expect(rejection(state, "p0", { type: "peek", player: "zz" })).toBe("not_in_game");
    expect(rejection(apply(start(), "p0", { type: "claim", player: "p0" }), "p0", { type: "peek", player: "p0" })).toBe("wrong_phase");
  });

  it("parses peek moves", () => {
    expect(khamKlai.parseMove({ type: "peek", player: "p1" })).toEqual({ type: "peek", player: "p1" });
    expect(khamKlai.parseMove({ type: "peek", player: 1 })).toBeNull();
    expect(khamKlai.parseMove({ type: "unpeek" })).toEqual({ type: "unpeek" });
  });
});

describe("winning", () => {
  it("is a good win once every bad player is out, shared with a surviving blank player (K12, K13)", () => {
    const state = out(fixed(), "p3");
    expect(state.phase).toBe("finished");
    expect(state.winner).toBe("good");
    expect(state.survived).toBe(true);
    expect(khamKlai.outcome(state)).toEqual({ done: true, ranking: [["p0", "p1", "p2", "p4"], ["p3"]] });
  });

  it("is a bad win once good players still in are no more than bad ones (K12)", () => {
    let state = out(fixed(), "p0");
    expect(state.phase).toBe("play");
    state = out(state, "p1");
    expect(state.winner).toBe("bad");
    expect(state.survived).toBe(true);
    expect(khamKlai.outcome(state)).toEqual({ done: true, ranking: [["p3", "p4"], ["p0", "p1", "p2"]] });
  });

  it("leaves the blank player out of a win after a wrong guess (K13)", () => {
    let state = apply(out(fixed(), "p4"), "p4", { type: "guess", text: "x", correct: false });
    state = out(state, "p3");
    expect(state.winner).toBe("good");
    expect(state.survived).toBe(false);
    expect(khamKlai.outcome(state)).toEqual({ done: true, ranking: [["p0", "p1", "p2"], ["p3", "p4"]] });
  });

  it("rejects every move after the end, and shows every role and both words (K15, K18)", () => {
    const state = out(fixed(), "p3");
    expect(rejection(state, "p0", { type: "out", player: "p0" })).toBe("wrong_phase");
    const view = khamKlai.viewFor(state, null);
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.seats.map((s) => s.role)).toEqual(["good", "good", "good", "bad", "blank"]);
    expect(view.goodWord).toEqual({ pair: state.pair, word: state.goodWord });
    expect(view.badWord).toEqual({ pair: state.pair, word: 1 - state.goodWord });
  });
});

describe("removals (K16)", () => {
  it("takes a removed seat off the waiting list, and frees the phone they held", () => {
    const state = khamKlai.removePlayer(start(), "p0", random);
    expect(khamKlai.activePlayers(state)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(state.out).toEqual(["p0"]);
    const held = khamKlai.removePlayer(apply(start(), "p0", { type: "claim", player: "p1" }), "p1", random);
    expect(held.current).toBeNull();
    expect(khamKlai.activePlayers(held)).toEqual(["p0", "p2", "p3", "p4"]);
  });

  it("takes a player out with no guess during play", () => {
    const state = khamKlai.removePlayer(fixed(), "p4", random);
    expect(state.phase).toBe("play");
    expect(state.out).toEqual(["p4"]);
  });

  it("changes nothing after the end", () => {
    const state = out(fixed(), "p3");
    expect(khamKlai.removePlayer(state, "p0", random)).toEqual(state);
  });
});

describe("what the screen shows (K17)", () => {
  it("shows only the current seat its own word, after picking, never its role", () => {
    const state = { ...start(), cards: ["good", "bad", "blank", "good", "good"] as Role[] };
    const before = khamKlai.viewFor(state, "p0") as Extract<View, { phase: "deal" }>;
    expect(before).toEqual({ phase: "deal", current: null, waiting: seats(5), taken: [false, false, false, false, false], mine: null });
    const claimed = apply(state, "p0", { type: "claim", player: "p0" });
    expect((khamKlai.viewFor(claimed, "p0") as Extract<View, { phase: "deal" }>).mine).toBeNull();
    const picked = apply(claimed, "p0", { type: "pick", card: 1 });
    const mine = khamKlai.viewFor(picked, "p0") as Extract<View, { phase: "deal" }>;
    expect(mine.mine).toEqual({ card: 1, word: { pair: picked.pair, word: 1 - picked.goodWord } });
    expect(mine.taken).toEqual([false, true, false, false, false]);
    expect(JSON.stringify(mine)).not.toMatch(/good|bad|blank/);
    expect((khamKlai.viewFor(picked, "p1") as Extract<View, { phase: "deal" }>).mine).toBeNull();
    const blank = apply(apply(apply(picked, "p0", { type: "pass" }), "p1", { type: "claim", player: "p1" }), "p1", { type: "pick", card: 2 });
    expect((khamKlai.viewFor(blank, "p1") as Extract<View, { phase: "deal" }>).mine).toEqual({ card: 2, word: null });
  });
});

const KIT: TestKitAdapter<State, Move, Options> = {
  optionSets: [{ blank: true, bad: null }, { blank: false, bad: null }, { blank: true, bad: 99 }],
  playerCounts: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
  maxMoves: 300,
  randomMove(state, player, rand) {
    if (state.phase === "deal") {
      if (state.current === null) {
        const waiting = state.order.filter((p) => !state.dealt.includes(p) && !state.out.includes(p));
        return { type: "claim", player: waiting[Math.floor(rand() * waiting.length)]! };
      }
      if (state.held[player] === undefined) {
        const taken = new Set(Object.values(state.held));
        const free = state.cards.map((_, i) => i).filter((i) => !taken.has(i));
        return { type: "pick", card: free[Math.floor(rand() * free.length)]! };
      }
      return { type: "pass" };
    }
    if (state.phase === "guess") return { type: "guess", text: "คำ", correct: rand() < 0.3 };
    if (state.peeking) return { type: "unpeek" };
    const alive = state.order.filter((p) => !state.out.includes(p));
    const target = alive[Math.floor(rand() * alive.length)]!;
    return rand() < 0.2 ? { type: "peek", player: target } : { type: "out", player: target };
  },
  secrets(state, viewer) {
    if (state.phase === "finished") return [];
    const hidden = state.order.filter((p) => p !== viewer && !state.out.includes(p));
    const secrets = hidden.map((p) => `"id":"${p}","out":false,"role"`);
    if (state.phase === "deal" && (viewer !== state.current || state.held[viewer] === undefined)) secrets.push(`"mine":{`);
    if (viewer !== state.peeking) secrets.push(`"peek":{`);
    // K18: no out seat carries a word until the game ends.
    for (const role of ["good", "bad", "blank"]) secrets.push(`"role":"${role}","word"`);
    return secrets;
  },
};

describe("test kit (G4)", () => {
  it("finishes seeded random games without leaking a card", () => {
    for (let seed = 1; seed <= 20; seed++) {
      runGameTestKit(khamKlai, KIT, seed);
    }
    // 20 seeds × 16 player counts × 2 modes: slower CI runners need more than the 5 s default.
  }, 30_000);
});

describe("no blank player (K1)", () => {
  const plain = (roles: Role[] = ["good", "good", "good", "good", "bad"]) => dealAll({ ...start(roles.length, 3, { blank: false, bad: null }), cards: roles });

  it("shows the mode on the play view (K28)", () => {
    const view = khamKlai.viewFor(plain(), "p0");
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.blank).toBe(false);
    const withBlank = khamKlai.viewFor(fixed(), "p0");
    if (withBlank.phase === "deal") throw new Error("still dealing");
    expect(withBlank.blank).toBe(true);
  });

  it("ends with a good win and no survivor when the bad player is out (K12, K13)", () => {
    const state = out(plain(), "p4");
    expect(state.phase).toBe("finished");
    expect(state.winner).toBe("good");
    expect(state.survived).toBe(false);
    expect(khamKlai.outcome(state)).toEqual({ done: true, ranking: [["p0", "p1", "p2", "p3"], ["p4"]] });
  });

  it("ends with a bad win once good no longer outnumber bad (K12)", () => {
    let state = plain();
    for (const p of ["p0", "p1", "p2"]) state = out(state, p);
    expect(state.winner).toBe("bad");
    expect(state.survived).toBe(false);
  });
});

describe("choosing the bad count (K1a)", () => {
  const bads = (state: State) => state.cards.filter((r) => r === "bad").length;

  it("parses bad as null, missing, or a whole number of at least 1", () => {
    expect(khamKlai.parseOptions({ blank: true, bad: 3 })).toEqual({ blank: true, bad: 3 });
    expect(khamKlai.parseOptions({ blank: true, bad: null })).toEqual({ blank: true, bad: null });
    for (const bad of [0, -1, 1.5, "2"]) expect(khamKlai.parseOptions({ blank: true, bad })).toBeNull();
  });

  it("keeps good ahead of bad at the most bad players", () => {
    expect([maxBad(5, true), maxBad(5, false), maxBad(6, true), maxBad(10, true), maxBad(20, true), maxBad(20, false)]).toEqual([1, 2, 2, 4, 9, 9]);
    for (let count = 5; count <= 20; count++) {
      for (const blank of [true, false]) {
        const words = count - (blank ? 1 : 0);
        expect(words - maxBad(count, blank)).toBeGreaterThan(maxBad(count, blank));
      }
    }
  });

  it("deals the chosen bad count, and good fills the rest", () => {
    const state = start(10, 3, { blank: true, bad: 4 });
    expect(bads(state)).toBe(4);
    expect(state.cards.filter((r) => r === "good")).toHaveLength(5);
    expect(state.cards.filter((r) => r === "blank")).toHaveLength(1);
    expect(bads(start(5, 3, { blank: false, bad: 2 }))).toBe(2);
  });

  it("clamps a count too big for the table, and null follows the K2 table", () => {
    expect(bads(start(5, 3, { blank: true, bad: 9 }))).toBe(1);
    expect(bads(start(20, 3, { blank: true, bad: 99 }))).toBe(9);
    expect(bads(start(10, 3, { blank: true, bad: null }))).toBe(3);
    expect(rolesFor(10, true, 4).filter((r) => r === "bad")).toHaveLength(4);
  });
});
