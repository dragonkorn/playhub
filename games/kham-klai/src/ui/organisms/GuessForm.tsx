import { Button, Field, TextInput } from "@playhub/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MAX_GUESS } from "../../logic/meta";

/** The voted-out blank player's one guess at the good word (K11, K21). */
export function GuessForm({ name, submit }: { name: string; submit: (text: string) => void }) {
  const { t } = useTranslation("kham-klai");
  const [text, setText] = useState("");
  const ready = text.trim().length > 0;
  return (
    <form
      className="mx-auto flex w-full max-w-[520px] grow flex-col justify-center gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) submit(text.trim());
      }}
    >
      <h2 className="font-display text-5xl leading-tight font-bold text-signal tall:text-4xl">{t("guess.title", { name })}</h2>
      <p className="text-xl text-muted">{t("guess.body")}</p>
      <Field label={t("guess.label")}>
        <TextInput value={text} maxLength={MAX_GUESS} onChange={(e) => setText(e.target.value)} />
      </Field>
      <Button type="submit" disabled={!ready}>
        {t("guess.submit")}
      </Button>
    </form>
  );
}
