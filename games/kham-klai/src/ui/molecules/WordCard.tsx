export interface WordCardProps {
  label: string;
  word: string;
  body?: string;
  blank?: boolean;
}

/** The card a seat turned over: their word, or that they have none (K19). */
export function WordCard({ label, word, body, blank }: WordCardProps) {
  return (
    <div
      className={`flex min-h-[320px] flex-col items-center justify-center gap-4 rounded-3xl border-3 p-6 text-center tall:min-h-[300px] ${
        blank ? "border-signal bg-panel" : "border-text bg-text text-ground"
      }`}
    >
      <p className={`text-xl font-bold ${blank ? "text-muted" : "opacity-70"}`}>{label}</p>
      <p data-testid="word" className={`font-display leading-tight font-extrabold break-words ${blank ? "text-5xl text-signal tall:text-4xl" : "text-7xl tall:text-6xl"}`}>
        {word}
      </p>
      {body && <p className="text-lg text-muted">{body}</p>}
    </div>
  );
}
