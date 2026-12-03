import type { PlayerId } from "@playhub/game-contract";

export type Options = Record<string, never>;
export type Role = "good" | "bad" | "blank";
export type Side = Role;

export type Move =
  | { type: "pick"; card: number }
  | { type: "pass" }
  | { type: "out"; player: PlayerId }
  | { type: "guess"; text: string; correct: boolean };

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
  current: PlayerId | null;
  out: PlayerId[];
  guess: Guess | null;
  winner: Side | null;
  survived: boolean;
}

export interface Seat {
  id: PlayerId;
  out: boolean;
  role?: Role;
  word?: Word | null;
}

export type View =
  | { phase: "deal"; current: PlayerId; taken: boolean[]; mine: { card: number; word: Word | null } | null }
  | {
      phase: "play" | "guess" | "finished";
      seats: Seat[];
      lastOut: PlayerId | null;
      guess: Guess | null;
      goodWord: Word | null;
      badWord: Word | null;
      winner: Side | null;
      survived: boolean;
    };
