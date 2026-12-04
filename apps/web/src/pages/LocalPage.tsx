import type { ClientMessage } from "@playhub/game-contract";
import { Button, Field, FormLayout, TextInput, Toast } from "@playhub/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { games, localGames } from "../games";
import { LOCAL_HOST, checkNames, deviceRandom, localOptions, moveLocal, playAgainLocal, resizeSeats, snapshotOf, startLocal, type LocalRecord } from "../model/local-game";
import { BOTH } from "../model/frame";
import { clampName } from "../model/name";
import { navigate } from "../model/router";
import { useScreenOrientations } from "../model/screen";
import { sessions } from "../repositories/session-repository";
import { ResultPage } from "./ResultPage";

/** Spec O2 to O7: a whole game on this device, with no room and no network. */
export function LocalPage({ gameId }: { gameId: string }) {
  const { t } = useTranslation();
  const game = localGames[gameId];
  const ui = games[gameId];
  const [record, setRecord] = useState<LocalRecord | null>(() => {
    const saved = sessions.localGame() as LocalRecord | null;
    return saved?.gameId === gameId ? saved : null;
  });
  const [names, setNames] = useState<string[]>(() => (game ? resizeSeats(game.meta, [], game.meta.minPlayers) : []));
  // O11: setup starts from the options last chosen on this device.
  const [options, setOptions] = useState<unknown>(() => (game ? localOptions(game, sessions.lastLocalOptions(gameId)) : null));
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [boards, setBoards] = useState(false);
  const [released, setReleased] = useState(false);
  const release = useCallback(() => setReleased(true), []);

  const save = (next: LocalRecord | null) => {
    sessions.saveLocalGame(next);
    setRecord(next);
  };

  const snapshot = useMemo(() => (game && record ? snapshotOf(game, record) : null), [game, record]);
  const phase = snapshot?.phase;
  useEffect(() => {
    setBoards(false);
    setReleased(false);
  }, [phase]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const draft = useMemo(() => ({ load: () => null, save: () => {} }), []);
  const preferences = useMemo(() => ({ load: sessions.preference, save: sessions.savePreference }), []);

  const leave = useCallback(() => {
    // O10: the next local start of this game avoids what this one used.
    const current = sessions.localGame() as LocalRecord | null;
    if (current?.gameId === gameId) sessions.saveLastLocalState(gameId, current.state);
    sessions.saveLocalGame(null);
    navigate("/");
  }, [gameId]);

  const holding = snapshot?.phase === "finished" && Boolean(ui?.holdsFinish) && !released;
  const onBoard = snapshot?.phase === "playing" || boards || holding;
  useScreenOrientations(onBoard && ui ? ui.meta.orientations : BOTH);

  const playable = Boolean(game?.meta.localPlay && ui);
  useEffect(() => {
    if (!playable) navigate("/");
  }, [playable]);

  if (!game || !ui || !playable) return null;

  if (!record || !snapshot) {
    const start = () => {
      const checked = checkNames(game, names);
      if (!checked.ok) return setError(checked.code);
      const refused = game.startError?.(options, checked.names.length);
      if (refused) return setError(refused);
      sessions.saveLastLocalOptions(gameId, options);
      save(startLocal(game, gameId, checked.names, deviceRandom, 0, sessions.lastLocalState(gameId), options));
    };
    const OptionsPanel = ui.OptionsPanel;
    return (
      <FormLayout
        title={t("local.title")}
        back={
          <Button variant="quiet" size="sm" onClick={() => navigate("/")}>
            {t("common.back")}
          </Button>
        }
      >
        <p className="text-center text-2xl text-muted tall:text-left tall:text-xl">{t("name", { ns: gameId })}</p>
        {game.meta.minPlayers !== game.meta.maxPlayers && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-xl font-bold">{t("local.count")}</span>
            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                size="sm"
                aria-label={t("local.fewer")}
                disabled={names.length <= game.meta.minPlayers}
                onClick={() => setNames(resizeSeats(game.meta, names, names.length - 1))}
                className="w-14 text-2xl"
              >
                −
              </Button>
              <span data-testid="local-count" className="w-10 text-center font-display text-3xl font-bold">
                {names.length}
              </span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={t("local.more")}
                disabled={names.length >= game.meta.maxPlayers}
                onClick={() => setNames(resizeSeats(game.meta, names, names.length + 1))}
                className="w-14 text-2xl"
              >
                +
              </Button>
            </div>
          </div>
        )}
        {OptionsPanel && <OptionsPanel options={options} editable change={setOptions} playerCount={names.length} />}
        {/* O2: names scroll, so Start stays on screen, with less room when the game shows options (O11). */}
        <div className={`-mx-1 grid gap-x-4 gap-y-3 overflow-y-auto px-1 tall:grid-cols-1 ${OptionsPanel ? "max-h-[200px] tall:max-h-[290px]" : "max-h-[360px] tall:max-h-[400px]"} ${names.length > 4 ? "grid-cols-2" : "grid-cols-1"}`}>
          {names.map((name, i) => (
            <Field key={i} label={t("local.player", { number: i + 1 })}>
              <TextInput value={name} onChange={(e) => setNames(names.map((n, j) => (j === i ? clampName(e.target.value) : n)))} />
            </Field>
          ))}
        </div>
        {error && <p className="text-center text-lg text-hit">{t(`error.${error}`, { ns: gameId, defaultValue: t(`error.${error}`) })}</p>}
        <Button onClick={start}>{t("local.start")}</Button>
      </FormLayout>
    );
  }

  const send = (message: ClientMessage) => {
    if (message.type === "playAgain") save(playAgainLocal(game, record, deviceRandom));
  };

  const move = (raw: unknown) => {
    const result = moveLocal(game, record, raw, deviceRandom);
    if (result.ok) save(result.record);
    else setToast(result.code);
  };

  const Board = ui.Board;
  const message = (code: string) =>
    t(`error.${code}`, { ns: gameId, defaultValue: t(`error.${code}`, { defaultValue: t("error.generic") }) });

  return (
    <>
      {snapshot.phase === "finished" && !boards && !holding && (
        <ResultPage snapshot={snapshot} me={LOCAL_HOST} send={send} leave={leave} showBoards={() => setBoards(true)} />
      )}
      {onBoard && snapshot.view != null && (
        <Board
          view={snapshot.view}
          me={snapshot.activePlayers[0] ?? LOCAL_HOST}
          players={snapshot.players}
          send={move}
          leave={leave}
          draft={draft}
          preferences={preferences}
          online
          holding={holding}
          release={release}
          local
        />
      )}
      {boards && (
        <Button variant="secondary" size="sm" onClick={() => setBoards(false)} className="absolute bottom-6 left-1/2 -translate-x-1/2">
          {t("result.backToResult")}
        </Button>
      )}
      {toast && <Toast>{message(toast)}</Toast>}
    </>
  );
}
