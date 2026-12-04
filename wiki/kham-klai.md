---
status: implemented
sources:
  - specs/games/kham-klai/spec.md
  - games/kham-klai/
  - docs/adr/0008-pass-and-play-hidden-information.md
  - docs/changes/2026-12-03-kham-klai.md
---

# คำใกล้

A social deduction party game for 5 to 20 players (English: Close Words), played on one phone passed around the table. It is [local play](local-play.md) only, so it has no online room (O9). Rules: [คำใกล้ spec](../specs/games/kham-klai/spec.md). Screenshots: `docs/changes/2026-12-03-kham-klai.md`.

## Sides

Most players are good and share one word. A few are bad and get a word close in meaning, such as บันไดเลื่อน and ลิฟต์. One blank player gets no word. Nobody is told whether they are good or bad, only their word (K2, K17). The counts by player number are in K2 and in `rolesFor` in `games/kham-klai/src/logic/index.ts`; good always stays at least 2 ahead of bad, so one wrong vote never ends the game (6 players deal only 1 bad).

The setup screen offers two modes (K1): with the blank player (default) or without. Without, the bad count is the same and the blank seat becomes one more good player, so there is no guess and no survivor line; the play screen says "ตานี้ไม่มีคนไม่รู้เรื่อง" (K28). Play again keeps the mode, and the next setup remembers it (O11).

Setup also sets the number of bad players with − and +, starting at the K2 count and marking it as recommended. It goes up only while good players still outnumber bad ones (`maxBad`), and setup clamps a count left over from a bigger table. Picking the recommended count stores `null`, so it keeps following the table as the player count changes (K1a).

## Flow

1. **Deal:** in any order, so seating can change between games. A handover screen lists everyone who hasn't looked yet. Whoever holds the phone taps their own name and confirms, picks one face-down card, reads their word, and taps to hide it before passing to anyone. A wrong name can go back before a card is picked (K5 to K7, K19).
2. **Play:** the app names who gives the first clue, drawn at random from players still in but never the blank player, and drawn again each round; after that the table goes round however it likes (K24, K26). Players give clues and vote out loud. The app lists everyone, and any player still in can be voted out with a confirm. Each vote reveals that player's role, but no word: words stay hidden until someone wins (K8, K9, K18, K20). Anyone still in who forgets their word can tap "ลืมคำ? ดูคำของฉัน", pick their name, confirm, see their card alone, and hide it; nothing else can happen until they do (K25, K26).
3. **Guess:** voting out the blank player asks them to type the good word. A right guess wins at once. A wrong one goes on without showing the word (K10, K11, K21).
4. **End:** all bad players out is a good win. Good players still in no more than bad ones is a bad win. A blank player still in shares either win (K12, K13). The board shows every role and both words, then the result screen names the winning side through `resultTitle` (L12).

Play again keeps the names and deals at once (K23).

## Words and the guess check

The logic draws a pair index and which word is good, and holds no text (K3). The 100 pairs live in `games/kham-klai/src/ui/words.ts`, in Thai and English, and no word appears twice. No 10 games in a row on one device share a pair: each game keeps the last pairs in `recent`, and local play hands the previous game's state to the next setup, even after leaving (K3a, O10). Because the logic can't compare text, the UI checks the guess in `ui/model/guess.ts`. It folds case, spaces and Unicode form, accepts the good word in either language, and sends the result as `correct` (K11, K21).

## What the screen shows

The phone is shared, so `viewFor` decides what anyone looking may see. While dealing, only the seat holding the phone, after picking, gets their own card. During play, only voted-out seats show a role, never a word, and a peek shows the word only in the peeking seat's view. All roles show at the end (K17, K18). Saved local state still holds every card. [ADR-0008](../docs/adr/0008-pass-and-play-hidden-information.md) accepts that trade-off.
