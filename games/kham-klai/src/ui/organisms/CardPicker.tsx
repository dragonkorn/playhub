import { Button } from "@playhub/ui";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { CardBack } from "../atoms/CardBack";

/** Columns for a deck of this size: 3 to 5 on a phone, 5 to 7 on an iPad (K27). */
function columns(cards: number, frame: "wide" | "tall"): number {
  if (frame === "tall") return cards <= 9 ? 3 : cards <= 16 ? 4 : 5;
  return cards <= 10 ? 5 : 7;
}

/** Face-down cards for the current seat to pick from (K6, K19). */
export function CardPicker({ name, taken, pick, cancel }: { name: string; taken: readonly boolean[]; pick: (card: number) => void; cancel: () => void }) {
  const { t } = useTranslation("kham-klai");
  return (
    <section className="flex min-h-0 grow flex-col gap-5">
      <h2 className="text-center font-display text-4xl font-bold tall:text-3xl">{t("pick.title", { name })}</h2>
      {/* K27: more columns as the deck grows, so up to 20 cards fit without pushing the back button off screen. */}
      <div
        className={`mx-auto grid min-h-0 w-full ${taken.length <= 10 ? "max-w-[640px]" : "max-w-[880px]"} grid-cols-[repeat(var(--wide),minmax(0,1fr))] gap-3 overflow-y-auto p-1 tall:grid-cols-[repeat(var(--tall),minmax(0,1fr))] tall:gap-2`}
        style={{ "--wide": columns(taken.length, "wide"), "--tall": columns(taken.length, "tall") } as CSSProperties}
      >
        {taken.map((isTaken, i) => (
          <CardBack
            key={i}
            number={i + 1}
            taken={isTaken}
            label={t(isTaken ? "pick.taken" : "pick.card", { number: i + 1 })}
            onClick={() => pick(i)}
          />
        ))}
      </div>
      {/* K5: a wrong name goes back before any card is seen. */}
      <Button variant="secondary" size="md" onClick={cancel} className="mx-auto mt-auto w-full max-w-[480px]">
        {t("pick.notMe", { name })}
      </Button>
    </section>
  );
}
