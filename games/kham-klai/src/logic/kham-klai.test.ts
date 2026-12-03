import { runGameTestKit, seededRandom, type TestKitAdapter } from "@playhub/game-contract/testing";
import { describe, expect, it } from "vitest";
import { khamKlai, rolesFor } from "./index";
import { MAX_GUESS, PAIR_COUNT } from "./meta";
import type { Move, Options, Role, State, View } from "./types";

const random = seededRandom(11);
const seats = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);
const start = (count = 5, seed = 3): State => khamKlai.setup({ players: seats(count), options: {}, random: seededRandom(seed) });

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
  it("has no options (K1)", () => {
    expect(khamKlai.parseOptions({ any: 1 })).toEqual({});
    expect(khamKlai.parseOptions(null)).toBeNull();
  });

  it("deals the role counts for 5 to 10 players, one card each (K2, K4)", () => {
    const expected: Record<number, [number, number]> = { 5: [3, 1], 6: [3, 2], 7: [4, 2], 8: [5, 2], 9: [5, 3], 10: [6, 3] };
    for (let count = 5; count <= 10; count++) {
      const cards = start(count).cards;
      expect(cards).toHaveLength(count);
      expect(cards.filter((r) => r === "good")).toHaveLength(expected[count]![0]);
      expect(cards.filter((r) => r === "bad")).toHaveLength(expected[count]![1]);
      expect(cards.filter((r) => r === "blank")).toHaveLength(1);
      expect(rolesFor(count)).toHaveLength(count);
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
    for (let i = 0; i < count; i++) games.push(khamKlai.setup({ players: seats(5), options: {}, random: rand, previous: games.at(-1) }));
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
      const state = khamKlai.setup({ players: seats(5), options: {}, random: seededRandom(2), previous });
      expect(state.recent).toEqual([state.pair]);
    }
  });

  it("keeps only valid pairs from a partly malformed history", () => {
    const state = khamKlai.setup({ players: seats(5), options: {}, random: seededRandom(2), previous: { recent: [3, "x", 4] } });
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
  it("votes a player out and reveals their role (K9, K18)", () => {
    const state = out(fixed(), "p1");
    expect(state.out).toEqual(["p1"]);
    expect(khamKlai.eliminatedPlayers(state)).toEqual(["p1"]);
    expect(khamKlai.activePlayers(state)).toEqual(["p0", "p2", "p3", "p4"]);
    const view = khamKlai.viewFor(state, "p0");
    if (view.phase === "deal") throw new Error("still dealing");
    expect(view.seats.find((s) => s.id === "p1")).toEqual({ id: "p1", out: true, role: "good", word: { pair: state.pair, word: state.goodWord } });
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
  optionSets: [{}],
  playerCounts: [5, 6, 7, 8, 9, 10],
  maxMoves: 60,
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
    const alive = state.order.filter((p) => !state.out.includes(p));
    return { type: "out", player: alive[Math.floor(rand() * alive.length)]! };
  },
  secrets(state, viewer) {
    if (state.phase === "finished") return [];
    const hidden = state.order.filter((p) => p !== viewer && !state.out.includes(p));
    const secrets = hidden.map((p) => `"id":"${p}","out":false,"role"`);
    if (state.phase === "deal" && (viewer !== state.current || state.held[viewer] === undefined)) secrets.push(`"mine":{`);
    return secrets;
  },
};

describe("test kit (G4)", () => {
  it("finishes seeded random games without leaking a card", () => {
    for (let seed = 1; seed <= 20; seed++) {
      runGameTestKit(khamKlai, KIT, seed);
    }
  });
});
