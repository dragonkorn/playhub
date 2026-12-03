import { Button, Dialog } from "@playhub/ui";
import { useTranslation } from "react-i18next";

/** "Are you {name}?" before a card shows, so a wrong tap reveals nothing (K19, K26). */
export function ConfirmName({ name, yes, no }: { name: string; yes: () => void; no: () => void }) {
  const { t } = useTranslation("kham-klai");
  return (
    <Dialog title={t("handover.confirm", { name })} body={t("handover.confirmBody", { name })}>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={no}>
          {t("handover.no")}
        </Button>
        <Button size="lg" onClick={yes}>
          {t("handover.yes")}
        </Button>
      </div>
    </Dialog>
  );
}
