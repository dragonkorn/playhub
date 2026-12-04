import type { GameUi } from "@playhub/game-contract";
import { meta } from "../logic/meta";
import type { Move, Options, View } from "../logic/types";
import { messages } from "./messages";
import { OptionsPanel } from "./organisms/OptionsPanel";
import { PlayPage } from "./pages/PlayPage";

type BoardProps = Parameters<GameUi<View, Move, Options>["Board"]>[0];

function Board({ view, players, send, leave, holding, release }: BoardProps) {
  return <PlayPage view={view} players={players} send={send} leave={leave} holding={holding} release={release} />;
}

const finalOf = (view: View) => (view.phase === "deal" ? null : view);

export const khamKlaiUi: GameUi<View, Move, Options> = {
  meta,
  Board,
  messages,
  OptionsPanel,
  holdsFinish: true,
  // L12: the winning side names the result.
  resultTitle: (view) => ({ code: `result.${finalOf(view)?.winner ?? "good"}` }),
  // L9: how the clueless player won, if they did.
  resultLine: (view) => {
    const final = finalOf(view);
    if (final?.winner === "blank" && final.guess) return { code: "result.guessed", params: { text: final.guess.text } };
    return final?.survived ? { code: "result.survived" } : { code: "" };
  },
};
