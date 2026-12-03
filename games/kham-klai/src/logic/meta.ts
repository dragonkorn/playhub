import type { GameMeta } from "@playhub/game-contract";

export const meta: GameMeta = {
  id: "kham-klai",
  minPlayers: 5,
  maxPlayers: 10,
  orientations: ["portrait", "landscape"],
  localPlay: true,
  localOnly: true,
};

/** Word pairs in the catalog. The logic draws a pair index and never holds text (K3). */
export const PAIR_COUNT = 100;

/** Games in a row that never share a pair (K3a). */
export const NO_REPEAT = 10;

/** Longest guess the blank player may type (K11). */
export const MAX_GUESS = 40;
