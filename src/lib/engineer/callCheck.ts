/**
 * Prévisions d'arrêt vérifiées (module pur).
 *
 * Quand le rival devant s'arrête, l'ingénieur dit où il devrait ressortir. Ici on regarde où
 * il ressort vraiment, et le bilan au damier le reconnaît : une erreur est dite, une série
 * juste aussi. Seules comptent les prévisions **réellement dites** (`markSaid`). Prévision
 * abandonnée, sans verdict, si le joueur s'arrête entre-temps ou si le rival ne repart pas.
 */
import type { LiveStanding } from "@/lib/api";

/** Délai après la sortie des stands avant de juger (le classement se met à jour). */
export const SETTLE_S = 8;

interface Call {
  key: string;
  driver: string;
  outcome: "behind" | "front";
  myStops: number;
  said: boolean;
  outAt: number | null;
}

export interface CallSummary {
  right: number;
  wrong: number;
  /** Dernière erreur : pilote et ce qui avait été annoncé. */
  miss: { driver: string; said: "behind" | "front" } | null;
}

export class CallCheck {
  private open: Call[] = [];
  private sum: CallSummary = { right: 0, wrong: 0, miss: null };

  reset(): void {
    this.open = [];
    this.sum = { right: 0, wrong: 0, miss: null };
  }

  predict(key: string, driver: string, outcome: "behind" | "front", myStops: number): void {
    this.open = this.open.filter((c) => c.driver !== driver);
    this.open.push({ key, driver, outcome, myStops, said: false, outAt: null });
  }

  markSaid(key: string): void {
    for (const c of this.open) if (c.key === key) c.said = true;
  }

  update(standings: readonly LiveStanding[], nowS: number): void {
    if (!this.open.length) return;
    const me = standings.find((s) => s.is_player);
    if (!me) return;
    this.open = this.open.filter((c) => {
      const r = standings.find((s) => s.driver === c.driver);
      if (!r || me.in_pits || me.num_pitstops !== c.myStops) return false;
      if (r.in_pits) {
        c.outAt = null;
        return true;
      }
      c.outAt ??= nowS;
      if (nowS - c.outAt < SETTLE_S) return true;
      if (c.said) {
        const real = r.class_position > me.class_position ? "behind" : "front";
        if (real === c.outcome) this.sum.right++;
        else {
          this.sum.wrong++;
          this.sum.miss = { driver: c.driver, said: c.outcome };
        }
      }
      return false;
    });
  }

  summary(): CallSummary {
    return this.sum;
  }
}

/** Prévisions justes à partir desquelles le bilan en parle (une seule ne prouve rien). */
export const MIN_RIGHT = 2;

/** Phrase du bilan : l'erreur d'abord, sinon la série juste, sinon rien. */
export function callLine(s: CallSummary, name: (driver: string) => string, say: (key: string, vars?: Record<string, unknown>) => string): string {
  if (s.miss) return say(s.miss.said === "behind" ? "live.vCallMissBehind" : "live.vCallMissFront", { name: name(s.miss.driver) });
  return s.right >= MIN_RIGHT ? say("live.vCallsRight", { n: s.right }) : "";
}
