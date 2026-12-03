import type { Role } from "../../logic/types";

const TONES: Record<Role, string> = {
  good: "bg-online text-ground",
  bad: "bg-hit text-ground",
  blank: "bg-signal text-ground",
};

/** A revealed role (K18). */
export function RoleTag({ role, label }: { role: Role; label: string }) {
  return <span className={`flex-none rounded-lg px-2.5 py-0.5 text-base font-bold ${TONES[role]}`}>{label}</span>;
}
