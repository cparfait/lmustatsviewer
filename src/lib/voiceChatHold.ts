/**
 * « Attendre quand mes amis parlent » : la radio de l'ingénieur se retient
 * pendant qu'une voix sort de la messagerie vocale (Discord, TeamSpeak,
 * Mumble). Module pur (décision) + crochet de sondage (~10 Hz, seulement quand
 * le réglage est actif). Les alertes du spotter et la sécurité passent toujours :
 * la garde ne retient que la parole non critique (`setExtraSpeechGate`).
 *
 * Règles :
 *  - crête au-dessus de `THRESHOLD` → une voix parle, l'ingénieur attend ;
 *  - reprise `RESUME_MS` après la fin de la voix ;
 *  - retenue au plus `MAX_HOLD_MS` d'affilée, puis l'ingénieur a au moins
 *    `FORCED_WINDOW_MS` pour parler ;
 *  - source active plus de `BUSY_RATIO` du temps sur `BUSY_WINDOW_MS` (musique,
 *    stream) : ignorée, tant que ça dure.
 */

import { useEffect } from "react";
import { gameAudio, isTauri } from "@/lib/api";
import { setExtraSpeechGate } from "@/lib/voice";

/** Crête (0-1) à partir de laquelle on considère qu'une voix sort (~ -30 dBFS). */
export const THRESHOLD = 0.03;
/** Reprise après la fin de la voix (ms). */
export const RESUME_MS = 900;
/** Retenue maximale d'affilée (ms). */
export const MAX_HOLD_MS = 20_000;
/** Fenêtre laissée à l'ingénieur après une retenue maximale (ms). */
export const FORCED_WINDOW_MS = 8_000;
/** Fenêtre d'observation du taux d'activité (ms). */
export const BUSY_WINDOW_MS = 30_000;
/** Au-delà de ce taux d'activité sur la fenêtre : musique ou stream, ignoré. */
export const BUSY_RATIO = 0.7;
/** Période de sondage (ms). */
export const POLL_MS = 100;

/** Décision pure, nourrie d'échantillons horodatés (ms). */
export class VoiceChatHold {
  /** Échantillons de la fenêtre d'observation (instant, voix active). */
  private samples: { t: number; on: boolean }[] = [];
  private lastVoiceAt = -Infinity;
  /** Début de la retenue en cours (null : pas de retenue). */
  private holdSince: number | null = null;
  /** Fenêtre forcée de l'ingénieur jusqu'à cet instant. */
  private forcedUntil = -Infinity;

  reset(): void {
    this.samples = [];
    this.lastVoiceAt = -Infinity;
    this.holdSince = null;
    this.forcedUntil = -Infinity;
  }

  /** Nouvel échantillon de crête (`null` : lecture impossible, compte comme silence). */
  push(now: number, peak: number | null): void {
    const on = peak != null && isFinite(peak) && peak >= THRESHOLD;
    this.samples.push({ t: now, on });
    while (this.samples.length && this.samples[0].t < now - BUSY_WINDOW_MS) this.samples.shift();
    if (on) this.lastVoiceAt = now;
  }

  /**
   * Source presque toujours active (musique, stream) : jugée seulement sur une
   * fenêtre pleine (sinon une vraie conversation de 5 s serait « 100 % active »).
   */
  busySource(now: number): boolean {
    const first = this.samples[0];
    if (!first || now - first.t < BUSY_WINDOW_MS - 2000) return false;
    const on = this.samples.reduce((n, s) => n + (s.on ? 1 : 0), 0);
    return on / this.samples.length > BUSY_RATIO;
  }

  /** L'ingénieur doit-il attendre maintenant ? (fait avancer les minuteries) */
  holding(now: number): boolean {
    const voice = now - this.lastVoiceAt < RESUME_MS;
    if (!voice || this.busySource(now)) {
      this.holdSince = null;
      return false;
    }
    if (now < this.forcedUntil) return false;
    if (this.holdSince == null) this.holdSince = now;
    if (now - this.holdSince >= MAX_HOLD_MS) {
      // Retenue trop longue : l'ingénieur parle, au moins la fenêtre forcée.
      this.holdSince = null;
      this.forcedUntil = now + FORCED_WINDOW_MS;
      return false;
    }
    return true;
  }
}

/**
 * Sonde la messagerie vocale tant que `on` est vrai et retient la radio de
 * l'ingénieur pendant que les amis parlent. Coupé : aucune lecture, garde retirée.
 */
export function useVoiceChatHold(on: boolean): void {
  useEffect(() => {
    if (!on || !isTauri()) return;
    const hold = new VoiceChatHold();
    const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    let held = false;
    let busy = false;
    let disposed = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const lvl = await gameAudio.voiceChatLevel().catch(() => null);
        if (disposed) return;
        hold.push(clock(), lvl && lvl.available && lvl.sessions > 0 ? lvl.peak : null);
        held = hold.holding(clock());
      } finally {
        busy = false;
      }
    };
    const id = setInterval(() => void tick(), POLL_MS);
    // La garde relit la décision à jour (les minuteries avancent avec le temps).
    setExtraSpeechGate("voiceChat", () => held && hold.holding(clock()));
    return () => {
      disposed = true;
      clearInterval(id);
      setExtraSpeechGate("voiceChat", null);
    };
  }, [on]);
}
