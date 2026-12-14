/** Gomme montée d'une voiture (« M », « S/M »), colorée, pour le relatif et le classement. */

import type { LiveStanding } from "@/lib/api";
import { compoundColor, compoundShort } from "@/lib/overlayExtras";

export function CompoundTag({ s }: { s: Pick<LiveStanding, "front_compound" | "rear_compound"> }) {
  const short = compoundShort(s);
  if (!short) return null;
  return <span style={{ color: compoundColor(short.split("/")[0]) }}>{short}</span>;
}
