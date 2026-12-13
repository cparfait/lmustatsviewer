/**
 * « Couper les voix du jeu pendant que l'ingénieur parle » (réglage, désactivé par défaut).
 *
 * Réglage actif : à chaque séance vue par l'app (première trame comprise), le directeur
 * de course et le spotter du jeu passent à 0 — le Rust mémorise d'abord leurs valeurs
 * d'origine (`game_voices_mute.rs`). Au plus trois essais par séance, espacés de 15 s :
 * un réglage remis à la main dans le jeu n'est pas recoupé en boucle.
 *
 * Réglage coupé (ou au lancement, voix restées coupées après un arrêt brutal) : les
 * valeurs d'origine sont remises dès que le jeu répond, essai toutes les 20 s. La
 * fermeture de l'app les remet aussi (côté Rust).
 *
 * Écriture REST des options : forme à vérifier en jeu (voir le module Rust).
 */

import { useEffect } from "react";
import i18n from "@/i18n";
import { appLog, config, isTauri, live, type LiveData } from "@/lib/api";
import { useAppStore } from "@/stores/app";
import { toastError } from "@/stores/dialogs";

const MAX_TRIES = 3;
const RETRY_MS = 15_000;
const RESTORE_EVERY_MS = 20_000;

const log = (level: "info" | "warn", msg: string) => void appLog.write(level, "voix-du-jeu", msg).catch(() => {});

export function useGameVoicesMute(): void {
  const on = useAppStore((s) => s.muteGameVoices);

  // Réglage coupé : valeurs d'origine remises (rien à faire sans valeurs en attente).
  useEffect(() => {
    if (!isTauri() || on) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attempt = async () => {
      if (stop) return;
      const pending = await config.gameVoicesPending().catch(() => false);
      if (!pending || stop) return;
      const ok = await config.restoreGameVoices().catch((e) => {
        log("warn", `remise des voix du jeu impossible pour l'instant (${String(e)})`);
        return false;
      });
      if (ok) log("info", "voix du jeu remises à leurs valeurs d'origine");
      else if (!stop) timer = setTimeout(() => void attempt(), RESTORE_EVERY_MS);
    };
    void attempt();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [on]);

  // Réglage actif : coupure à chaque nouvelle séance.
  useEffect(() => {
    if (!isTauri() || !on) return;
    let disposed = false;
    let off: (() => void) | null = null;
    let sessionKey = "";
    let tries = 0;
    let lastTry = 0;
    let done = false;
    let busy = false;
    void (async () => {
      const unlisten = await live.onData((d: LiveData) => {
        if (disposed || !d.connected || !d.session) return;
        const key = `${d.session.track}|${d.session.session}`;
        if (key !== sessionKey) {
          sessionKey = key;
          tries = 0;
          done = false;
        }
        const now = Date.now();
        if (done || busy || tries >= MAX_TRIES || now - lastTry < RETRY_MS) return;
        busy = true;
        lastTry = now;
        tries += 1;
        void config
          .muteGameVoices()
          .then((ok) => {
            if (ok) {
              done = true;
              log("info", `voix du jeu coupées (${key})`);
            } else if (tries >= MAX_TRIES) {
              log("warn", `le jeu n'a pas relu la coupure de ses voix (${key})`);
              toastError(i18n.t("config.muteGameVoicesFailed"));
            }
          })
          .catch((e) => {
            const msg = String(e);
            // Pas de séance confirmée ou jeu en chargement : on réessaiera, sans compter l'essai.
            if (/no_session|loading/.test(msg)) tries -= 1;
            else log("warn", `coupure des voix du jeu impossible (${msg})`);
          })
          .finally(() => {
            busy = false;
          });
      });
      if (disposed) unlisten();
      else off = unlisten;
    })();
    return () => {
      disposed = true;
      off?.();
    };
  }, [on]);
}
