---
status: implemented
sources:
  - specs/platform/spec.md
  - docs/adr/0006-local-play-runs-logic-in-the-browser.md
  - docs/adr/0008-pass-and-play-hidden-information.md
  - apps/web/src/model/local-game.ts
  - apps/web/src/pages/LocalPage.tsx
  - apps/web/src/games.ts
---

# Local play

Two or more people can play one game on one device, with no room, no server and no network (spec section 13). Only games that set `meta.localPlay` offer it (O1). A game with no hidden information may opt in, such as [Four in a Row](four-in-a-row.md). A game with secrets may opt in only as pass-and-play, showing a secret only to the current seat after a handover screen, such as [คำใกล้](kham-klai.md) ([ADR-0008](../docs/adr/0008-pass-and-play-hidden-information.md)). A game that sets `meta.localOnly` offers nothing else: its home card shows only Play on this device, and the server doesn't register it (O9).

## Why the browser runs the rules

Normally the web app never imports a game's `logic` (G3), so secrets stay on the server. Local play has no referee to protect, and it must work offline, so the web app runs the `logic` of local-play games itself ([ADR-0006](../docs/adr/0006-local-play-runs-logic-in-the-browser.md)). Each such game needs one extra line in `localGames` in `apps/web/src/games.ts` (O8).

## How it works

1. The home page shows Play on this device for a local-play game. The player enters one name per seat. A game with a player range gets a count picker, starting at its minimum, and `resizeSeats` keeps names already typed (O2). Names follow the same rule as online play, through `normalizeName` in `game-contract`, and must differ (O2).
2. `apps/web/src/model/local-game.ts` sets up and applies moves with the game's own functions, using browser randomness from `crypto.getRandomValues` (O3).
3. It builds the same `RoomSnapshot` shape as a room, so the board and the result screen are shared. The board gets the active seat as `me`, plus `local: true` (O4).
4. A refused move shows the game's translated toast (O5).
5. The game is saved in `SessionRepository` after every move, so a reload resumes it. Leaving deletes it (O6).

There is no lobby, room code, host or disconnect handling. Play again restarts with the same names (O7). Play again, and a new start after leaving, hand the game its previous state as `previous`, so a game such as [คำใกล้](kham-klai.md) can avoid repeating itself. Leaving keeps that state by game id in `SessionRepository` (O10).

A game with an `OptionsPanel` shows it on the setup screen, above the names. The chosen options go to `setup`, are saved in the local game so play again keeps them, and are remembered by game id for the next setup, read back through `parseOptions` (O11, `localOptions` in `apps/web/src/model/local-game.ts`). The names list takes whatever height is left and scrolls, so Start stays on screen however much the options need.

Screen: `apps/web/src/pages/LocalPage.tsx`, at `/local/<gameId>`.
