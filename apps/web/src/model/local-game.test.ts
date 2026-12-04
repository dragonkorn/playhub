import { fourInARow } from "@playhub/game-four-in-a-row/logic";
import type { GameDefinition } from "@playhub/game-contract";
import { seededRandom } from "@playhub/game-contract/testing";
import { describe, expect, it } from "vitest";
import { khamKlai } from "@playhub/game-kham-klai/logic";
import { LOCAL_HOST, checkNames, localOptions, moveLocal, playAgainLocal, resizeSeats, snapshotOf, startLocal } from "./local-game";

const game = fourInARow as unknown as GameDefinition<unknown, unknown, unknown, unknown>;
const random = seededRandom(3);

function play(columns: number[]) {
  let record = startLocal(game, "four-in-a-row", ["มีนา", "Arm"], random);
  for (const column of columns) {
    const result = moveLocal(game, record, { type: "drop", column }, random);
    if (!result.ok) throw new Error(result.code);
    record = result.record;
  }
  return record;
}

describe("local play names (O2)", () => {
  it("accepts one valid, distinct name per seat", () => {
    expect(checkNames(game, [" มีนา ", "Arm"])).toEqual({ ok: true, names: ["มีนา", "Arm"] });
  });

  it("refuses a seat count outside the game's range", () => {
    expect(checkNames(game, ["มีนา"])).toEqual({ ok: false, code: "not_enough_players" });
  });

  it("refuses an empty or too long name", () => {
    expect(checkNames(game, ["", "Arm"])).toEqual({ ok: false, code: "name_invalid" });
    expect(checkNames(game, ["a".repeat(17), "Arm"])).toEqual({ ok: false, code: "name_invalid" });
  });

  it("refuses the same name twice, ignoring case", () => {
    expect(checkNames(game, ["Arm", "arm"])).toEqual({ ok: false, code: "name_taken" });
  });
});

describe("local player count (O2)", () => {
  it("starts at the game's minimum and keeps typed names when the count changes", () => {
    const range = { minPlayers: 5, maxPlayers: 10 };
    expect(resizeSeats(range, [], 5)).toEqual(["", "", "", "", ""]);
    expect(resizeSeats(range, ["a", "b", "c", "d", "e"], 7)).toEqual(["a", "b", "c", "d", "e", "", ""]);
    expect(resizeSeats(range, ["a", "b", "c", "d", "e", "f"], 5)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("stays within the game's range", () => {
    const range = { minPlayers: 5, maxPlayers: 10 };
    expect(resizeSeats(range, [], 3)).toHaveLength(5);
    expect(resizeSeats(range, [], 12)).toHaveLength(10);
  });
});

describe("local play (O3, O4)", () => {
  it("seats every name with a local id, and shows the active seat's view", () => {
    const snapshot = snapshotOf(game, startLocal(game, "four-in-a-row", ["มีนา", "Arm"], random));
    expect(snapshot.players.map((p) => [p.id, p.name])).toEqual([
      ["local-1", "มีนา"],
      ["local-2", "Arm"],
    ]);
    expect(snapshot.phase).toBe("playing");
    expect(snapshot.activePlayers).toHaveLength(1);
    expect(snapshot.hostId).toBe(LOCAL_HOST);
    expect(snapshot.view).not.toBeNull();
  });

  it("plays a move as the active seat, and bumps the version", () => {
    const start = startLocal(game, "four-in-a-row", ["มีนา", "Arm"], random);
    const before = snapshotOf(game, start).activePlayers[0];
    const result = moveLocal(game, start, { type: "drop", column: 3 }, random);
    if (!result.ok) throw new Error(result.code);
    expect(result.record.version).toBe(start.version + 1);
    expect(snapshotOf(game, result.record).activePlayers[0]).not.toBe(before);
  });

  it("survives a JSON round trip, so a reload resumes it (O6)", () => {
    const record = play([3, 3]);
    expect(snapshotOf(game, JSON.parse(JSON.stringify(record)))).toEqual(snapshotOf(game, record));
  });
});

describe("rejected local moves (O5)", () => {
  it("returns the game's code and keeps the record", () => {
    const record = play([0, 0, 0, 0, 0, 0]);
    expect(moveLocal(game, record, { type: "drop", column: 0 }, random)).toEqual({ ok: false, code: "column_full" });
  });

  it("refuses a move the game can't parse", () => {
    expect(moveLocal(game, play([]), { type: "fire" }, random)).toEqual({ ok: false, code: "invalid_move" });
  });
});

describe("end of a local game (O7)", () => {
  const won = play([0, 1, 0, 1, 0, 1, 0]);

  it("finishes with a ranking", () => {
    const snapshot = snapshotOf(game, won);
    expect(snapshot.phase).toBe("finished");
    expect(snapshot.ranking?.flat().sort()).toEqual(["local-1", "local-2"]);
    expect(snapshot.team).toBeNull();
    expect(moveLocal(game, won, { type: "drop", column: 5 }, random)).toEqual({ ok: false, code: "wrong_phase" });
  });

  it("plays again with the same names", () => {
    const again = playAgainLocal(game, won, random);
    expect(again.names).toEqual(won.names);
    expect(snapshotOf(game, again).phase).toBe("playing");
    expect(again.version).toBeGreaterThan(won.version);
  });
});

describe("previous game (O10)", () => {
  const seen: unknown[] = [];
  const spy = {
    ...game,
    setup: (ctx: Parameters<typeof game.setup>[0]) => {
      seen.push(ctx.previous);
      return game.setup(ctx);
    },
  } as typeof game;

  it("hands a new start the previous state, and play again the game just played", () => {
    seen.length = 0;
    const first = startLocal(spy, "four-in-a-row", ["มีนา", "Arm"], random, 0, { last: 1 });
    playAgainLocal(spy, first, random);
    expect(seen).toEqual([{ last: 1 }, first.state]);
  });
});

describe("local options (O11)", () => {
  const kham = khamKlai as unknown as GameDefinition<unknown, unknown, unknown, unknown>;
  const names = ["มีนา", "Arm", "ต้น", "Bee", "ปอ"];

  it("starts with the chosen options, shows them in the snapshot, and keeps them on play again", () => {
    const first = startLocal(kham, "kham-klai", names, random, 0, undefined, { blank: false, bad: null });
    expect(first.options).toEqual({ blank: false, bad: null });
    expect((first.state as { cards: string[] }).cards).not.toContain("blank");
    expect(snapshotOf(kham, first).options).toEqual({ blank: false, bad: null });
    const again = playAgainLocal(kham, first, random);
    expect(again.options).toEqual({ blank: false, bad: null });
    expect((again.state as { cards: string[] }).cards).not.toContain("blank");
  });

  it("falls back to the game's defaults when no options are given", () => {
    expect(startLocal(kham, "kham-klai", names, random).options).toEqual({ blank: true, bad: null });
  });

  it("reads remembered options through parseOptions, falling back to the defaults", () => {
    expect(localOptions(kham, { blank: false })).toEqual({ blank: false, bad: null });
    expect(localOptions(kham, { blank: "x" })).toEqual({ blank: true, bad: null });
    expect(localOptions(kham, null)).toEqual({ blank: true, bad: null });
  });

  it("plays again with the defaults for a game saved before options were kept", () => {
    const { options: _, ...old } = startLocal(kham, "kham-klai", names, random);
    expect(playAgainLocal(kham, old as never, random).options).toEqual({ blank: true, bad: null });
  });
});
