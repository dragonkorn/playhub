# คำใกล้ spec

Status: accepted. Covers the rules, data and screens of คำใกล้ (English: Close Words). It is played on one device only, through [local play](../../platform/spec.md#13-local-play), and has no online rooms (O9). This game implements the platform's `GameDefinition` contract.

คำใกล้ is a social deduction party game. Most players share one word and a few get a word close in meaning, but nobody knows which group they are in. One player gets no word at all. Players pass one phone around to look at a card in secret, then give clues and vote out loud at the table. The app keeps the cards and reveals each voted-out player. The game is original; only the general idea of hidden close words is shared with the genre.

## 1. Game setup

```ts
meta = { id: "kham-klai", minPlayers: 5, maxPlayers: 20, orientations: ["portrait", "landscape"], localPlay: true, localOnly: true };
```

- **K1** One option, `blank`: whether the deal includes the blank player. It defaults to `true`. `parseOptions` accepts an object whose `blank` is a boolean or missing (then `true`), and refuses anything else. Local setup shows it as two choices: "มีคนไม่รู้เรื่อง" and "ไม่มีคนไม่รู้เรื่อง" (O11).
- **K1a** A second option, `bad`: how many bad players, or `null` for the K2 count. It defaults to `null`. `parseOptions` accepts `bad` as `null`, missing (then `null`) or a whole number of at least 1, and refuses anything else. Good players must outnumber bad ones, so the most bad players is `floor((n - 1) / 2)`, where `n` is the players who get a word (all players, less 1 with a blank player). Setup clamps `bad` to 1 up to that most, so a count chosen for a bigger table still deals a legal game. Local setup shows the count with − and + buttons, starting at the K2 count, and notes that count as recommended. Choosing the K2 count stores `null`, so it keeps following the table as the player count changes.
- **K2** There are three roles. `good` players get the good word, `bad` players get the bad word, and exactly one `blank` player gets no word. Good players always outnumber bad ones by at least 2, so one wrong vote never ends the game, and the margin grows with the table. With `blank: false`, the bad count stays the same and the blank seat becomes one more good player, so the margin grows by 1. Both modes take 5 to 20 players. The count by players, with the blank player:

  | Players | good | bad | blank | margin |
  |---|---|---|---|---|
  | 5 | 3 | 1 | 1 | 2 |
  | 6 | 4 | 1 | 1 | 3 |
  | 7 | 4 | 2 | 1 | 2 |
  | 8 | 5 | 2 | 1 | 3 |
  | 9 | 5 | 3 | 1 | 2 |
  | 10 | 6 | 3 | 1 | 3 |
  | 11 | 7 | 3 | 1 | 4 |
  | 12 | 7 | 4 | 1 | 3 |
  | 13 | 8 | 4 | 1 | 4 |
  | 14 | 9 | 4 | 1 | 5 |
  | 15 | 9 | 5 | 1 | 4 |
  | 16 | 10 | 5 | 1 | 5 |
  | 17 | 11 | 5 | 1 | 6 |
  | 18 | 11 | 6 | 1 | 5 |
  | 19 | 12 | 6 | 1 | 6 |
  | 20 | 13 | 6 | 1 | 7 |

- **K3** At setup, `random` draws one word pair out of `PAIR_COUNT` (100), and a coin flip decides which word of the pair is the good word. The words themselves live in the game's catalog by pair index, because the logic holds no text (I2).
- **K3a** No two games within any 10 in a row on one device share a pair. Setup reads `recent` from the previous game (O10) and draws only from pairs not among its last 9. The new state's `recent` is those 9 plus its own pair. A missing or malformed previous game counts as none.
- **K4** At setup, the roles are shuffled with `random` onto face-down cards, one card per player, numbered from 1.

## 2. Dealing

- **K5** Players deal in any order, so the phone can go to whoever sits next, however the table is seated. While nobody holds the phone, every seat still waiting to deal is active, and `{ type: "claim", player }` names who holds it. The named seat becomes current and the only active seat. A seat that has dealt, is out or is unknown is rejected with `not_waiting`, and a claim while someone holds the phone with `wrong_phase`. `{ type: "cancel" }` before the current seat picks hands the phone back, for a wrong claim. After the pick it is rejected with `wrong_phase`.
- **K6** `{ type: "pick", card }` turns over one face-down card for the current seat. A card someone already holds is rejected with `card_taken`, a card outside the deck with `off_deck`, and a second pick with `wrong_phase`.
- **K7** `{ type: "pass" }` ends the current seat's look, marks them dealt, and leaves nobody holding the phone. It is rejected with `wrong_phase` before the seat has picked. After the last waiting seat passes, play begins.

## 3. Play

Players give clues and argue out loud. The app names who starts each round, records the vote, and lets a player look at their word again.

- **K8** During play every seat still in the game is active, because anyone may tap the button on the shared phone.
- **K24** Each round, `random` draws who gives the first clue, from the seats still in the game, never the blank player (with no blank player, from all of them). The rest go around the table, or however the table likes. A round starts when play begins, after each vote that doesn't end the game or wait for a guess, and after a wrong guess.
- **K25** `{ type: "peek", player }` lets a seat still in the game look at their own card again. That seat becomes the only active one until `{ type: "unpeek" }`. While someone peeks, `out` and another `peek` are rejected with `wrong_phase`. A seat that is out or unknown is rejected with `not_in_game`.
- **K9** `{ type: "out", player }` removes a voted-out player and reveals their role, with their word. A player who is unknown or already out is rejected with `not_in_game`.
- **K10** When the player voted out is the blank player, the game waits for a guess. The blank player is then the only active seat, and `out` is rejected with `wrong_phase`.
- **K11** `{ type: "guess", text, correct }` records the blank player's guess at the good word. `text` is trimmed and holds 1 to 40 characters. The UI decides `correct` (K19), because the words live in the catalog and the logic can't compare text (K3). A correct guess ends the game at once and the blank player wins alone. A wrong guess leaves the blank player out, and play goes on without showing the good word.

## 4. Winning

- **K12** After each vote and each wrong guess, the game checks the teams. When every bad player is out, the good team wins. When the good players still in the game are no more than the bad players still in, the bad team wins. The blank player counts for neither team.
- **K13** When the good or the bad team wins while the blank player is still in the game, the blank player survived and wins with them.
- **K14** The outcome ranks the winners together first and everyone else together second. The final view says which side won (`winner`: `good`, `bad` or `blank`) and whether the blank player survived (`survived`).
- **K15** After the game ends, every move is rejected with `wrong_phase`.

Rejection codes: `wrong_phase`, `not_waiting`, `card_taken`, `off_deck`, `not_in_game`, `invalid_move`.

## 5. Removals

- **K16** `removePlayer` exists for the contract, because local play never removes a seat. A removal while dealing takes the seat off the waiting list, and frees the phone if they held it. Their card stays face down, or held if they picked one. A removal during play takes the player out with no guess, then checks K12. A removal after the end changes nothing.

## 6. What players see

The phone is shared, so the view decides what everyone looking at the screen may see.

- **K17** While dealing, the view shows which cards are taken, who is still waiting, and who holds the phone. Only the current seat, after their pick, also gets their own card: the word, or that they are the blank player. It never shows a role as good or bad, because players must not know their side. No other seat's card shows to anyone.
- **K18** During play, the view lists every seat as in or out, and names who starts the round. While a seat peeks, only that seat's view holds its card, as in K17. An out seat shows its role only, never its word, so a vote never gives the words away. A seat still in shows nothing. Words stay hidden until the game has a winner; then every role and both words are shown. The guess phase alone carries the good word, so the UI can check the guess (K21), and the screen never shows it.

The test kit's secrets for a viewer are every other seat's role while it is still hidden, and any card the viewer is not allowed to see.

## 7. Screens

Pass-and-play screens, portrait first, on one phone.

- **K19** Between turns, a handover screen lists everyone still waiting: "ส่งเครื่องให้คนถัดไป". Whoever holds the phone taps their own name and confirms "คุณคือ {name} ใช่ไหม", which sends `claim`. A wrong name can still go back with "ไม่ใช่ฉัน" (`cancel`) before a card is picked. Then they pick one face-down card from a grid. Their card shows the word in large type, or "คุณคือคนไม่รู้เรื่อง" with no word. "จำแล้ว" hides the card and sends `pass`, so the next screen is the handover list again.
- **K20** During play, the screen lists every player. Each player still in has an Out button, which asks to confirm, then reveals that player's role, and says words are revealed when the game ends. The table plays its own rounds of clues and votes.
- **K21** When the blank player is voted out, the screen asks them to type the good word. The UI compares the guess to the good word in Thai and English after NFC, trimming, case folding and removing spaces, then shows whether it was right.
- **K22** At the end the board stays until the table taps See result (`holdsFinish`), showing every role and both words. The result title names the winning side (`resultTitle`, L12), and the line notes when the blank player survived (`resultLine`, L9).
- **K26** The play screen shows "{name} เริ่มใบ้ แล้ววนต่อกันไป" above the list, and a "ลืมคำ? ดูคำของฉัน" button. It lists the players still in. The player taps their own name and confirms, sees their word or that they have none, and taps to hide it again (K25).
- **K27** Every screen works from 5 to 20 players on a phone and an iPad. Lists of names scroll, and the card grid grows more columns as the deck grows, so main buttons stay on screen.
- **K28** The play screen shows which mode is on: "ไม่มีคนไม่รู้เรื่อง" when `blank` is false, so the table knows nobody is wordless.
- **K23** Play again keeps the same players and names, and goes straight to dealing (O7). Seating can change between games, because the deal order is free (K5).

## 8. Data

```ts
interface Options { blank: boolean; bad: number | null }
type Role = "good" | "bad" | "blank";
type Side = "good" | "bad" | "blank";

type Move =
  | { type: "claim"; player: PlayerId }
  | { type: "cancel" }
  | { type: "pick"; card: number }
  | { type: "pass" }
  | { type: "out"; player: PlayerId }
  | { type: "guess"; text: string; correct: boolean }
  | { type: "peek"; player: PlayerId }
  | { type: "unpeek" };

/** A word as the catalog stores it: pair index and which word of the pair. */
interface Word { pair: number; word: 0 | 1 }

interface State {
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
  guess: { text: string; correct: boolean } | null;
  winner: Side | null;
  survived: boolean;
  /** Pairs of the last games on this device, oldest first, this game's last. At most 10 (K3a). */
  recent: number[];
  /** Who gives the first clue this round (K24). */
  starter: PlayerId | null;
  blank: boolean; // K1: whether this deal has a blank player
  /** The seat looking at their card again during play (K25). */
  peeking: PlayerId | null;
}

type View =
  | { phase: "deal"; current: PlayerId | null; waiting: PlayerId[]; taken: boolean[]; mine: { card: number; word: Word | null } | null }
  | {
      phase: "play" | "guess" | "finished";
      seats: { id: PlayerId; out: boolean; role?: Role; word?: Word | null }[];
      lastOut: PlayerId | null;
      starter: PlayerId | null;
      blank: boolean; // K28
      /** Only in the peeking seat's own view (K25). */
      peek: { player: PlayerId; word: Word | null } | null;
      guess: { text: string; correct: boolean } | null;
      /** Set only while the blank player guesses, for the guess check, and after the end. A wrong guess hides it again, so the table can't tell its sides. */
      goodWord: Word | null;
      badWord: Word | null;
      winner: Side | null;
      survived: boolean;
    };
```

## 9. Acceptance criteria

1. Every player count from 5 to 20 deals the K2 roles, one card each, from a shuffled deck. (K2, K4)
2. Dealing goes in any order: claim, pick, then pass, with a cancel before the pick, and `not_waiting`, `card_taken`, `off_deck` and `wrong_phase` rejections. (K5 to K7)
3. While dealing, only the current seat sees its own card, never its role, and only after picking. (K17)
4. Voting out reveals the role but no word until the game ends, and a vote on an out or unknown player is `not_in_game`. (K9, K18)
5. Voting out the blank player waits for a guess. Right wins alone, wrong goes on. (K10, K11)
6. All bad out is a good win, and good no more than bad is a bad win, with the blank player sharing the win when still in. (K12 to K14)
7. The game passes the shared test kit. (G4)
8. In e2e on a phone, five names deal out of seat order through the handover list, a vote reveals a role, and the game reaches the result screen. (K19 to K22)
9. Each round's first clue never goes to the blank player, and the starter is redrawn each round. (K24)
10. A peek shows only the peeking seat its word, and blocks votes until it ends. (K25)
11. In e2e, 20 players deal, peek and vote to the end on a phone, with main buttons on screen. (K26, K27)
12. With `blank: false`, every count from 5 to 20 deals the K2 bad count and no blank card, no vote waits for a guess, and no result says the blank player survived. (K1, K2)
13. Any chosen bad count deals that many bad cards when legal, and is clamped to keep good ahead otherwise; `null` deals the K2 count. (K1a)
14. In e2e, the bad count is raised on setup, dealt as chosen, kept on play again, and can't pass the most. (K1a, O11)
15. In e2e, the no-blank mode is chosen on setup, deals no "ไม่มีคำ" card, plays to the end, and play again keeps the mode. (K1, K28, O11)
