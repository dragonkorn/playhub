import { Button, OptionCard, SectionLabel } from "@playhub/ui";
import { useTranslation } from "react-i18next";
import { maxBad, tableBad } from "../../logic";
import type { Options } from "../../logic/types";

export interface OptionsPanelProps {
  options: Options;
  editable: boolean;
  change: (options: Options) => void;
  playerCount: number;
}

/** K1, K1a: with or without the blank player, and how many bad players, chosen on local setup (O11). */
export function OptionsPanel({ options, editable, change, playerCount }: OptionsPanelProps) {
  const { t } = useTranslation("kham-klai");
  const most = maxBad(playerCount, options.blank);
  const recommended = tableBad(playerCount);
  const bad = Math.min(options.bad ?? recommended, most);
  // Choosing the table count stores null, so it keeps following the table (K1a).
  const setBad = (count: number) => change({ ...options, bad: count === recommended ? null : count });
  return (
    <section className="flex flex-col gap-2">
      <SectionLabel>{t("options.title")}</SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((blank) => (
          <OptionCard
            key={String(blank)}
            title={t(blank ? "options.blank" : "options.noBlank")}
            hint={t(blank ? "options.blankHint" : "options.noBlankHint")}
            selected={options.blank === blank}
            disabled={!editable}
            onClick={() => change({ ...options, blank })}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col">
          <span className="text-xl font-bold">{t("options.bad")}</span>
          <span className="text-base text-muted">{t("options.badHint", { count: recommended, most })}</span>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" aria-label={t("options.fewerBad")} disabled={!editable || bad <= 1} onClick={() => setBad(bad - 1)} className="w-14 text-2xl">
            −
          </Button>
          <span data-testid="bad-count" className="w-10 text-center font-display text-3xl font-bold">
            {bad}
          </span>
          <Button variant="secondary" size="sm" aria-label={t("options.moreBad")} disabled={!editable || bad >= most} onClick={() => setBad(bad + 1)} className="w-14 text-2xl">
            +
          </Button>
        </div>
      </div>
    </section>
  );
}
