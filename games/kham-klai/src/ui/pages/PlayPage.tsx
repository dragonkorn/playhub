import type { PlayerId, RoomPlayer } from "@playhub/game-contract";
import { Button, Dialog, HeaderBar } from "@playhub/ui";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Move, Seat, View, Word } from "../../logic/types";
import { matchesWord } from "../model/guess";
import { CardPicker } from "../organisms/CardPicker";
import { GuessForm } from "../organisms/GuessForm";
import { Handover } from "../organisms/Handover";
import { MyCard } from "../organisms/MyCard";
import { SeatList } from "../organisms/SeatList";

interface Props {
  view: View;
  players: readonly RoomPlayer[];
  send: (move: Move) => void;
  leave: () => void;
  holding: boolean;
  release: () => void;
}

const wordKey = (word: Word) => `word.${word.pair}.${word.word}`;

export function PlayPage({ view, players, send, leave, holding, release }: Props) {
  const { t } = useTranslation("kham-klai");
  /** The name tapped on the handover list, waiting for its confirm (K19). */
  const [claiming, setClaiming] = useState<PlayerId | null>(null);
  const [confirm, setConfirm] = useState<PlayerId | null>(null);
  /** The last reveal the table dismissed, so each vote shows once (K20). */
  const [seen, setSeen] = useState<string | null>(null);

  const nameOf = (id: PlayerId) => players.find((p) => p.id === id)?.name ?? "?";
  const say = (word: Word | null | undefined) => (word ? t(wordKey(word)) : t("reveal.noWord"));

  const header = (title: string, detail?: string) => (
    <HeaderBar
      title={title}
      detail={detail}
      action={
        <Button variant="quiet" size="sm" onClick={leave}>
          ✕
        </Button>
      }
    />
  );

  const frame = (title: string, detail: string | undefined, body: ReactNode) => (
    <main className="relative flex h-full flex-col gap-5 overflow-hidden px-10 pt-6 pb-8 tall:px-4 tall:pt-4 tall:pb-6">
      {header(title, detail)}
      {body}
    </main>
  );

  if (view.phase === "deal") {
    const detail = t("deal.progress", { done: players.length - view.waiting.length, count: players.length });
    const current = view.current;
    if (current === null) {
      const names = view.waiting.map((id) => ({ id, name: nameOf(id) }));
      return (
        <main className="relative flex h-full flex-col gap-5 overflow-hidden px-10 pt-6 pb-8 tall:px-4 tall:pt-4 tall:pb-6">
          {header(t("deal.title"), detail)}
          <Handover names={names} choose={setClaiming} />
          {claiming && (
            <Dialog title={t("handover.confirm", { name: nameOf(claiming) })} body={t("handover.confirmBody", { name: nameOf(claiming) })}>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" size="lg" onClick={() => setClaiming(null)}>
                  {t("handover.no")}
                </Button>
                <Button
                  size="lg"
                  onClick={() => {
                    send({ type: "claim", player: claiming });
                    setClaiming(null);
                  }}
                >
                  {t("handover.yes")}
                </Button>
              </div>
            </Dialog>
          )}
        </main>
      );
    }
    if (!view.mine)
      return frame(
        t("deal.title"),
        detail,
        <CardPicker name={nameOf(current)} taken={view.taken} pick={(card) => send({ type: "pick", card })} cancel={() => send({ type: "cancel" })} />,
      );
    return frame(t("deal.title"), detail, <MyCard word={view.mine.word ? t(wordKey(view.mine.word)) : null} done={() => send({ type: "pass" })} />);
  }

  const left = view.seats.filter((s) => !s.out).length;
  const wordOf = (seat: Seat) => say(seat.word);

  if (view.phase === "guess" && view.lastOut && view.goodWord) {
    const good = view.goodWord;
    const answers = [t(wordKey(good), { lng: "th" }), t(wordKey(good), { lng: "en" })];
    return frame(t("play.title"), undefined, <GuessForm name={nameOf(view.lastOut)} submit={(text) => send({ type: "guess", text, correct: matchesWord(text, answers) })} />);
  }

  if (view.phase === "finished") {
    return frame(
      t("finish.title"),
      undefined,
      <section className="mx-auto flex min-h-0 w-full max-w-[640px] grow flex-col gap-4">
        <div className="flex flex-col gap-1 rounded-2xl bg-panel p-4 text-xl font-bold">
          <p className="text-online">{t("finish.good", { word: say(view.goodWord) })}</p>
          <p className="text-hit">{t("finish.bad", { word: say(view.badWord) })}</p>
        </div>
        <SeatList seats={view.seats} nameOf={nameOf} wordOf={wordOf} />
        {holding && (
          <Button onClick={release} className="mt-auto flex-none">
            {t("finish.result")}
          </Button>
        )}
      </section>,
    );
  }

  const lastSeat = view.seats.find((s) => s.id === view.lastOut);
  const revealKey = view.lastOut ? `${view.lastOut}:${view.guess?.text ?? ""}` : null;
  const showReveal = lastSeat?.role !== undefined && revealKey !== seen;

  return (
    <main className="relative flex h-full flex-col gap-5 overflow-hidden px-10 pt-6 pb-8 tall:px-4 tall:pt-4 tall:pb-6">
      {header(t("play.title"), t("play.left", { count: left }))}
      <p className="text-xl text-muted tall:text-lg">{t("play.body")}</p>
      <div className="mx-auto flex min-h-0 w-full max-w-[640px] flex-col">
        <SeatList seats={view.seats} nameOf={nameOf} wordOf={wordOf} vote={setConfirm} />
      </div>
      {confirm && (
        <Dialog tone="danger" title={t("confirm.title", { name: nameOf(confirm) })} body={t("confirm.body", { name: nameOf(confirm) })}>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" size="lg" onClick={() => setConfirm(null)}>
              {t("confirm.no")}
            </Button>
            <Button
              variant="danger"
              size="lg"
              onClick={() => {
                send({ type: "out", player: confirm });
                setConfirm(null);
              }}
            >
              {t("confirm.yes")}
            </Button>
          </div>
        </Dialog>
      )}
      {!confirm && showReveal && lastSeat?.role && (
        <Dialog
          title={t("reveal.title", { name: nameOf(lastSeat.id), role: t(`role.${lastSeat.role}`) })}
          body={view.guess && !view.guess.correct ? t("guess.wrong", { text: view.guess.text }) : t("reveal.word", { word: wordOf(lastSeat) })}
        >
          <Button onClick={() => setSeen(revealKey)}>{t("reveal.ok")}</Button>
        </Dialog>
      )}
    </main>
  );
}
