import { OptionCard, SectionLabel } from "@playhub/ui";
import { useTranslation } from "react-i18next";
import type { Options } from "../../logic/types";

export interface OptionsPanelProps {
  options: Options;
  editable: boolean;
  change: (options: Options) => void;
}

/** K1: with or without the blank player, chosen on local setup (O11). */
export function OptionsPanel({ options, editable, change }: OptionsPanelProps) {
  const { t } = useTranslation("kham-klai");
  return (
    <section className="flex flex-col gap-1">
      <SectionLabel>{t("options.title")}</SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((blank) => (
          <OptionCard
            key={String(blank)}
            title={t(blank ? "options.blank" : "options.noBlank")}
            hint={t(blank ? "options.blankHint" : "options.noBlankHint")}
            selected={options.blank === blank}
            disabled={!editable}
            onClick={() => change({ blank })}
          />
        ))}
      </div>
    </section>
  );
}
