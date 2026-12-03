import { Button } from "@playhub/ui";
import { useTranslation } from "react-i18next";
import { WordCard } from "../molecules/WordCard";

/** The seat's own card, shown until they hide it and pass (K7, K19). */
export function MyCard({ word, done }: { word: string | null; done: () => void }) {
  const { t } = useTranslation("kham-klai");
  return (
    <section className="mx-auto flex w-full max-w-[520px] grow flex-col justify-center gap-5">
      {word === null ? (
        <WordCard blank label={t("card.yours")} word={t("card.blank")} body={t("card.blankBody")} />
      ) : (
        <WordCard label={t("card.yours")} word={word} />
      )}
      <p className="text-center text-lg text-muted">{t("card.hint")}</p>
      <Button onClick={done}>{t("card.done")}</Button>
    </section>
  );
}
