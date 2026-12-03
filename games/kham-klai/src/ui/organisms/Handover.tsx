import { Button, PlayerRow } from "@playhub/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  names: readonly { id: string; name: string }[];
  choose: (id: string) => void;
  /** Defaults to the dealing handover (K19). A peek passes its own (K26). */
  title?: string;
  body?: string;
  footer?: ReactNode;
}

/** Whoever holds the phone taps their own name: between turns to deal (K5, K19), or to look again (K25, K26). */
export function Handover({ names, choose, title, body, footer }: Props) {
  const { t } = useTranslation("kham-klai");
  return (
    <section className="mx-auto flex min-h-0 w-full max-w-[560px] grow flex-col gap-4">
      <div className="flex flex-col gap-1 text-center">
        <h2 className="font-display text-5xl leading-tight font-bold tall:text-4xl">{title ?? t("handover.title")}</h2>
        <p className="text-xl text-muted tall:text-lg">{body ?? t("handover.body")}</p>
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
      {footer}
    </section>
  );
}
