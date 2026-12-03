const fold = (text: string) => text.normalize("NFC").toLocaleLowerCase().replace(/\s+/gu, "");

/** K21: the blank player's guess matches when it equals one of the good word's translations, folded. */
export function matchesWord(guess: string, answers: readonly string[]): boolean {
  const folded = fold(guess);
  return folded.length > 0 && answers.some((answer) => fold(answer) === folded);
}
