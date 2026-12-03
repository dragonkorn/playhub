import { Button, PlayerRow } from "@playhub/ui";
import { useTranslation } from "react-i18next";

/** Between turns: whoever holds the phone taps their own name, in any order (K5, K19). */
export function Handover({ names, choose }: { names: readonly { id: string; name: string }[]; choose: (id: string) => void }) {
  const { t } = useTranslation("kham-klai");
  return (
    <section className="mx-auto flex min-h-0 w-full max-w-[560px] grow flex-col gap-4">
      <div className="flex flex-col gap-1 text-center">
        <h2 className="font-display text-5xl leading-tight font-bold tall:text-4xl">{t("handover.title")}</h2>
        <p className="text-xl text-muted tall:text-lg">{t("handover.body")}</p>
      </div>
      <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto">
        {names.map(({ id, name }) => (
          <li key={id}>
            <PlayerRow
              size="md"
              name={name}
              action={
                <Button size="sm" onClick={() => choose(id)} className="h-10">
                  {t("handover.me")}
                </Button>
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
