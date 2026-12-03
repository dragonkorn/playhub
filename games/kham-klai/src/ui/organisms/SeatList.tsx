import type { PlayerId } from "@playhub/game-contract";
import { Button, PlayerRow } from "@playhub/ui";
import { useTranslation } from "react-i18next";
import type { Seat } from "../../logic/types";
import { RoleTag } from "../atoms/RoleTag";

interface Props {
  seats: readonly Seat[];
  nameOf: (id: PlayerId) => string;
  wordOf: (seat: Seat) => string;
  /** Present during play: the Out button for each seat still in (K20). */
  vote?: (id: PlayerId) => void;
}

/** Every seat, with the role of those out, and the word only once the game ends (K18, K20). */
export function SeatList({ seats, nameOf, wordOf, vote }: Props) {
  const { t } = useTranslation("kham-klai");
  return (
    <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto">
      {seats.map((seat) => (
        <li key={seat.id}>
          <PlayerRow
            size="md"
            name={nameOf(seat.id)}
            dimmed={seat.out}
            trailing={seat.word !== undefined ? wordOf(seat) : seat.out ? t("play.isOut") : undefined}
            action={
              seat.role ? (
                <RoleTag role={seat.role} label={t(`role.${seat.role}`)} />
              ) : vote && !seat.out ? (
                <Button variant="dangerOutline" size="sm" onClick={() => vote(seat.id)} className="h-10">
                  {t("play.out")}
                </Button>
              ) : undefined
            }
          />
        </li>
      ))}
    </ul>
  );
}
