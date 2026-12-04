import type { GameDefinition, MoveResult, Outcome, PlayerId } from "@playhub/game-contract";
import { MAX_GUESS, NO_REPEAT, PAIR_COUNT, meta } from "./meta";
import type { Move, Options, Role, Seat, State, View, Word } from "./types";

export type { Guess, Move, Options, Role, Seat, Side, View, Word } from "./types";

/** Bad players by player count (K2). One blank player always, and good fills the rest, at least 2 ahead. */
const BAD: Record<number, number> = { 5: 1, 6: 1, 7: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 4, 13: 4, 14: 4, 15: 5, 16: 5, 17: 5, 18: 6, 19: 6, 20: 6 };

/** K1a: the most bad players that still leaves good ahead, among the players who get a word. */
export function maxBad(count: number, blank = true): number {
  return Math.max(1, Math.floor((count - (blank ? 1 : 0) - 1) / 2));
}

/** The roles dealt for this many players, unshuffled (K2). With no blank player, that seat is good (K1).
 * A chosen bad count is clamped to keep good ahead (K1a). */
export function rolesFor(count: number, blank = true, chosen: number | null = null): Role[] {
  const table = BAD[count] ?? Math.max(1, Math.floor((count - 1) / 3));
  const bad = chosen === null ? table : Math.min(Math.max(1, chosen), maxBad(count, blank));
  const blanks: Role[] = blank ? ["blank"] : [];
  return [...Array<Role>(count - bad - blanks.length).fill("good"), ...Array<Role>(bad).fill("bad"), ...blanks];
}

/** The K2 count of bad players, which setup shows as recommended (K1a). */
export const tableBad = (count: number): number => rolesFor(count).filter((r) => r === "bad").length;

/** K3a: the pairs of the previous games, read from untrusted storage, keeping only valid ones. */
function recentOf(previous: unknown): number[] {
  if (typeof previous !== "object" || previous === null) return [];
  const recent = (previous as { recent?: unknown }).recent;
  if (!Array.isArray(recent)) return [];
  return recent.filter((p): p is number => Number.isInteger(p) && p >= 0 && p < PAIR_COUNT).slice(-(NO_REPEAT - 1));
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const roleOf = (state: State, player: PlayerId): Role | undefined => {
  const card = state.held[player];
  return card === undefined ? undefined : state.cards[card];
};
const alive = (state: State) => state.order.filter((p) => !state.out.includes(p));
const wordOf = (state: State, role: Role | undefined): Word | null =>
  role === "good" ? { pair: state.pair, word: state.goodWord } : role === "bad" ? { pair: state.pair, word: state.goodWord === 0 ? 1 : 0 } : null;

/** Seats still to look at their card (K5, K16). */
const waiting = (state: State) => state.order.filter((p) => !state.dealt.includes(p) && !state.out.includes(p));

/** Who may act while dealing: the seat holding the phone, or anyone waiting when nobody does (K5). */
const dealers = (state: State) => (state.current ? [state.current] : waiting(state));

/** Ends the deal once nobody is left waiting (K7, K16). */
const afterDeal = (state: State, random: () => number): State => (waiting(state).length === 0 ? settle({ ...state, current: null }, random) : state);

/** K24: the first clue of a round goes to anyone still in but the blank player. */
function drawStarter(state: State, random: () => number): PlayerId | null {
  const pool = alive(state).filter((p) => roleOf(state, p) !== "blank");
  return pool[Math.floor(random() * pool.length)] ?? null;
}

/** K12, K13: settles a win after a vote, a wrong guess or a removal. */
function settle(state: State, random: () => number): State {
  const left = alive(state);
  const good = left.filter((p) => roleOf(state, p) === "good").length;
  const bad = left.filter((p) => roleOf(state, p) === "bad").length;
  const blankIn = left.some((p) => roleOf(state, p) === "blank");
  const winner = bad === 0 ? "good" : good <= bad ? "bad" : null;
  if (!winner) return { ...state, phase: "play", starter: drawStarter(state, random) };
  return { ...state, phase: "finished", current: null, winner, survived: blankIn };
}

function deal(state: State, move: Move, random: () => number): MoveResult<State> {
  if (move.type === "claim") {
    if (state.current !== null) return { ok: false, code: "wrong_phase" };
    if (!waiting(state).includes(move.player)) return { ok: false, code: "not_waiting" };
    return { ok: true, state: { ...state, current: move.player } };
  }
  const player = state.current;
  if (player === null) return { ok: false, code: "wrong_phase" };
  const picked = state.held[player] !== undefined;
  if (move.type === "cancel") return picked ? { ok: false, code: "wrong_phase" } : { ok: true, state: { ...state, current: null } };
  if (move.type === "pick") {
    if (picked) return { ok: false, code: "wrong_phase" };
    if (move.card < 0 || move.card >= state.cards.length) return { ok: false, code: "off_deck" };
    if (Object.values(state.held).includes(move.card)) return { ok: false, code: "card_taken" };
    return { ok: true, state: { ...state, held: { ...state.held, [player]: move.card } } };
  }
  if (move.type === "pass") {
    if (!picked) return { ok: false, code: "wrong_phase" };
    return { ok: true, state: afterDeal({ ...state, current: null, dealt: [...state.dealt, player] }, random) };
  }
  return { ok: false, code: "wrong_phase" };
}

function vote(state: State, player: PlayerId, random: () => number): MoveResult<State> {
  if (!alive(state).includes(player)) return { ok: false, code: "not_in_game" };
  const next = { ...state, out: [...state.out, player], guess: null };
  if (roleOf(state, player) === "blank") return { ok: true, state: { ...next, phase: "guess", current: player } };
  return { ok: true, state: settle(next, random) };
}

function guess(state: State, text: string, correct: boolean, random: () => number): MoveResult<State> {
  const next = { ...state, current: null, guess: { text, correct } };
  if (correct) return { ok: true, state: { ...next, phase: "finished", winner: "blank", survived: false } };
  return { ok: true, state: settle(next, random) };
}

/** K8, K9, K25: what the table can do during play. */
function play(state: State, move: Move, random: () => number): MoveResult<State> {
  if (move.type === "unpeek") return state.peeking ? { ok: true, state: { ...state, peeking: null } } : { ok: false, code: "wrong_phase" };
  if (state.peeking) return { ok: false, code: "wrong_phase" };
  if (move.type === "peek") return alive(state).includes(move.player) ? { ok: true, state: { ...state, peeking: move.player } } : { ok: false, code: "not_in_game" };
  if (move.type === "out") return vote(state, move.player, random);
  return { ok: false, code: "wrong_phase" };
}

function publicView(state: State): View {
  const finished = state.phase === "finished";
  const seats: Seat[] = state.order.map((id) => {
    const out = state.out.includes(id);
    if (!out && !finished) return { id, out };
    const role = roleOf(state, id);
    if (role === undefined) return { id, out };
    // K18: words stay hidden until the game has a winner.
    return finished ? { id, out, role, word: wordOf(state, role) } : { id, out, role };
  });
  const showWords = finished || state.phase === "guess";
  return {
    phase: state.phase as "play" | "guess" | "finished",
    seats,
    lastOut: state.out.at(-1) ?? null,
    starter: state.phase === "play" ? state.starter : null,
    // A game saved before K1 has no flag, and had a blank player.
    blank: state.blank !== false,
    peek: null,
    guess: state.guess,
    goodWord: showWords ? wordOf(state, "good") : null,
    badWord: finished ? wordOf(state, "bad") : null,
    winner: state.winner,
    survived: state.survived,
  };
}

export const khamKlai: GameDefinition<State, Move, View, Options> = {
  meta,
  defaultOptions: { blank: true, bad: null },

  parseOptions(raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const { blank = true, bad = null } = raw as { blank?: unknown; bad?: unknown };
    if (typeof blank !== "boolean") return null;
    if (bad !== null && !(Number.isInteger(bad) && (bad as number) >= 1)) return null;
    return { blank, bad: bad as number | null };
  },

  parseMove(raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const move = raw as Record<string, unknown>;
    switch (move.type) {
      case "claim":
        return typeof move.player === "string" ? { type: "claim", player: move.player } : null;
      case "cancel":
        return { type: "cancel" };
      case "pick":
        return Number.isInteger(move.card) ? { type: "pick", card: move.card as number } : null;
      case "pass":
        return { type: "pass" };
      case "peek":
        return typeof move.player === "string" ? { type: "peek", player: move.player } : null;
      case "unpeek":
        return { type: "unpeek" };
      case "out":
        return typeof move.player === "string" ? { type: "out", player: move.player } : null;
      case "guess": {
        if (typeof move.text !== "string" || typeof move.correct !== "boolean") return null;
        const text = move.text.normalize("NFC").trim();
        return text.length >= 1 && [...text].length <= MAX_GUESS ? { type: "guess", text, correct: move.correct } : null;
      }
      default:
        return null;
    }
  },

  setup({ players, options, random, previous }) {
    const recent = recentOf(previous);
    const fresh = Array.from({ length: PAIR_COUNT }, (_, i) => i).filter((i) => !recent.includes(i));
    const pair = fresh[Math.floor(random() * fresh.length)] as number;
    const goodWord = random() < 0.5 ? 0 : 1;
    const cards = shuffle(rolesFor(players.length, options.blank, options.bad ?? null), random);
    return { phase: "deal", order: [...players], pair, goodWord, cards, held: {}, current: null, dealt: [], out: [], guess: null, winner: null, survived: false, recent: [...recent, pair], starter: null, blank: options.blank, peeking: null };
  },

  applyMove(state, player, move, random) {
    if (state.phase === "deal") return dealers(state).includes(player) ? deal(state, move, random) : { ok: false, code: "not_your_turn" };
    if (state.phase === "play") return play(state, move, random);
    if (state.phase === "guess") return move.type === "guess" ? guess(state, move.text, move.correct, random) : { ok: false, code: "wrong_phase" };
    return { ok: false, code: "wrong_phase" };
  },

  activePlayers(state) {
    if (state.phase === "deal") return dealers(state);
    if (state.phase === "guess") return state.current ? [state.current] : [];
    if (state.phase === "play") return state.peeking ? [state.peeking] : alive(state);
    return [];
  },

  eliminatedPlayers(state) {
    return state.out;
  },

  removePlayer(state, player, random) {
    if (state.phase === "finished" || state.out.includes(player) || !state.order.includes(player)) return state;
    const out = [...state.out, player];
    // K16: off the waiting list, and the phone is free again if they held it.
    if (state.phase === "deal") return afterDeal({ ...state, out, current: state.current === player ? null : state.current }, random);
    // A removal mid-guess drops the guess, and a removed blank player gets none (K16).
    return settle({ ...state, out, current: null, peeking: state.peeking === player ? null : state.peeking }, random);
  },

  outcome(state): Outcome {
    if (state.phase !== "finished") return { done: false };
    const wins = (p: PlayerId) => {
      const role = roleOf(state, p);
      if (state.winner === "blank") return role === "blank";
      if (role === "blank") return state.survived;
      return role === state.winner;
    };
    const winners = state.order.filter(wins);
    const losers = state.order.filter((p) => !wins(p));
    return { done: true, ranking: losers.length > 0 ? [winners, losers] : [winners] };
  },

  viewFor(state, viewer) {
    if (state.phase !== "deal") {
      const view = publicView(state);
      // K25: a peeking seat sees its own card again, and nobody else does.
      if (view.phase === "deal" || !state.peeking || viewer !== state.peeking) return view;
      return { ...view, peek: { player: viewer, word: wordOf(state, roleOf(state, viewer)) } };
    }
    const taken = state.cards.map((_, i) => Object.values(state.held).includes(i));
    const card = viewer !== null && viewer === state.current ? state.held[viewer] : undefined;
    const mine = card === undefined ? null : { card, word: wordOf(state, state.cards[card]) };
    return { phase: "deal", current: state.current, waiting: waiting(state), taken, mine };
  },
};
