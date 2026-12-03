import { Button } from "@playhub/ui";
import { useTranslation } from "react-i18next";
import { CardBack } from "../atoms/CardBack";

/** Face-down cards for the current seat to pick from (K6, K19). */
export function CardPicker({ name, taken, pick, cancel }: { name: string; taken: readonly boolean[]; pick: (card: number) => void; cancel: () => void }) {
  const { t } = useTranslation("kham-klai");
  return (
    <section className="flex grow flex-col gap-5">
      <h2 className="text-center font-display text-4xl font-bold tall:text-3xl">{t("pick.title", { name })}</h2>
      <div className="mx-auto grid w-full max-w-[640px] grid-cols-5 gap-3 tall:grid-cols-3">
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
