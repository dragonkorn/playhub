export interface CardBackProps {
  number: number;
  label: string;
  taken: boolean;
  onClick: () => void;
}

/** One face-down card in the deal grid (K19). */
export function CardBack({ number, label, taken, onClick }: CardBackProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={taken}
      onClick={onClick}
      className={`flex aspect-[3/4] items-center justify-center rounded-2xl border-3 font-display text-4xl font-bold tall:text-3xl ${
        taken ? "border-line bg-ground text-line" : "border-signal bg-panel text-signal"
      }`}
    >
      {taken ? "—" : number}
    </button>
  );
}
