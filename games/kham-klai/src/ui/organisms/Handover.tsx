import { Button } from "@playhub/ui";
import { useTranslation } from "react-i18next";

/** The screen before each seat's turn to deal, so the right person holds the phone (K19, O1). */
export function Handover({ name, onReady }: { name: string; onReady: () => void }) {
  const { t } = useTranslation("kham-klai");
  return (
    <section className="flex grow flex-col items-center justify-center gap-6 text-center">
      <p className="text-8xl" aria-hidden>
        📱
      </p>
      <h2 className="font-display text-6xl leading-tight font-bold tall:text-4xl">{t("handover.title", { name })}</h2>
      <p className="text-xl text-muted">{t("handover.body")}</p>
      <Button onClick={onReady} className="w-full max-w-[480px]">
        {t("handover.ready", { name })}
      </Button>
    </section>
  );
}
