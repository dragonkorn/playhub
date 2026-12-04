import type { PlayerId } from "@playhub/game-contract";

/** K1: whether the deal includes the blank player. */
export interface Options {
  blank: boolean;
  /** K1a: how many bad players, or null for the K2 table. */
  bad: number | null;
}
export type Role = "good" | "bad" | "blank";
export type Side = Role;

export type Move =
  | { type: "claim"; player: PlayerId }
  | { type: "cancel" }
  | { type: "pick"; card: number }
  | { type: "pass" }
  | { type: "out"; player: PlayerId }
  | { type: "guess"; text: string; correct: boolean }
  | { type: "peek"; player: PlayerId }
  | { type: "unpeek" };

/** A word as the catalog stores it: pair index and which word of the pair. */
export interface Word {
  pair: number;
  word: 0 | 1;
}

export interface Guess {
  text: string;
  correct: boolean;
}

export interface State {
  phase: "deal" | "play" | "guess" | "finished";
  order: PlayerId[];
  pair: number;
  /** Which word of the pair is the good word. */
  goodWord: 0 | 1;
  /** Role on each face-down card, by card index. */
  cards: Role[];
  /** Card index held by each seat. */
  held: Record<PlayerId, number>;
  /** Who holds the phone while dealing, or the blank player while guessing. */
  current: PlayerId | null;
  /** Seats that have looked at their card and passed. */
  dealt: PlayerId[];
  out: PlayerId[];
  guess: Guess | null;
  winner: Side | null;
  survived: boolean;
  /** Pairs of the last games on this device, oldest first, this game's last (K3a). */
  recent: number[];
  /** Who gives the first clue this round (K24). */
  starter: PlayerId | null;
  /** Whether this deal has a blank player (K1). */
  blank: boolean;
  /** The seat looking at their card again during play (K25). */
  peeking: PlayerId | null;
}

export interface Seat {
  id: PlayerId;
  out: boolean;
  role?: Role;
  word?: Word | null;
}

export type View =
  | { phase: "deal"; current: PlayerId | null; waiting: PlayerId[]; taken: boolean[]; mine: { card: number; word: Word | null } | null }
  | {
      phase: "play" | "guess" | "finished";
      seats: Seat[];
      lastOut: PlayerId | null;
      starter: PlayerId | null;
      /** Whether this deal has a blank player (K28). */
      blank: boolean;
      /** Only in the peeking seat's own view (K25). */
      peek: { player: PlayerId; word: Word | null } | null;
      guess: Guess | null;
      goodWord: Word | null;
      badWord: Word | null;
      winner: Side | null;
      survived: boolean;
    };
