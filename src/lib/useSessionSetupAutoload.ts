/**
 * Chargement automatique du setup prévu pour la séance (voir `sessionSetups.ts`).
 *
 * À chaque changement de séance vu par l'appli (même circuit), dès que la voiture
 * est dans son box de garage : si un setup est désigné pour ce type de séance
 * (« pluie » en priorité sur piste mouillée) et qu'il n'est pas déjà chargé, le jeu
 * le charge. Une seule tentative par séance ; résultat en notification, et à la
 * radio si l'ingénieur parle.
 *
 * Il faut avoir déjà roulé sur ce circuit pendant cette ouverture de l'appli (ou
 * « Interroger le jeu hors piste ») : c'est la lecture du setup chargé qui donne le
 * dossier du circuit et la voiture. Le jeu refuse tout chargement en piste.
 */

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { isTauri, live, setups as setupsApi, type LiveData, type RestLoadedSetup } from "@/lib/api";
import { useAppStore } from "@/stores/app";
import { findLoadedEntry, loadedSetup, setupKey } from "@/lib/loadedSetup";
import { pickSessionSetup, useSessionSetups, WET_THRESHOLD } from "@/lib/sessionSetups";
import { engineerVoiceActive } from "@/lib/engineer/sideCallouts";
import { speak } from "@/lib/voice";
import { toastError, toastSuccess } from "@/stores/dialogs";

/** Piste mouillée (pluie ou trajectoire humide) au-delà de `WET_THRESHOLD`. */
export function isWet(d: Pick<LiveData, "weather">): boolean {
  const w = d.weather;
  return !!w && (w.rain >= WET_THRESHOLD || w.path_wetness_avg >= WET_THRESHOLD);
}

export function useSessionSetupAutoload(): void {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let off: (() => void) | null = null;
    /** Séance courante (`circuit|séance`) et séances déjà traitées. */
    let sessionKey = "";
    const done = new Set<string>();
    /** Dernier setup lu en piste, avec le circuit où il a été lu. */
    let seen: { track: string; folder: string; key: string; setup: RestLoadedSetup } | null = null;
    let busy = false;
    void useSessionSetups.getState().load();

    const attempt = async (d: LiveData, key: string) => {
      const s = seen!;
      const { rules } = useSessionSetups.getState();
      const entries = await setupsApi.entries().catch(() => []);
      const car = findLoadedEntry(entries, s.setup)?.car ?? null;
      const pick = pickSessionSetup(rules, {
        folder: s.folder,
        car,
        session: d.session!.session,
        wet: isWet(d),
        loadedKey: s.key,
      });
      if (!pick || disposed || key !== sessionKey) return;
      const tr = tRef.current;
      const slot = tr(`setupDetail.sessionSlot_${pick.rule.slot}`);
      const shown = pick.rule.name.split("\\").pop() ?? pick.rule.name;
      let ok = false;
      try {
        ok = await live.loadSetupInGame(pick.rule.name);
      } catch {
        ok = false;
      }
      const msg = ok ? tr("live.vSessionSetupLoaded", { slot, name: shown }) : tr("live.vSessionSetupFailed", { slot });
      if (ok) toastSuccess(msg);
      else toastError(msg);
      if (engineerVoiceActive()) speak(msg, i18n.language || "fr", "normal");
    };

    void (async () => {
      off = await live.onData((d: LiveData) => {
        if (disposed || !d.connected || !d.session || d.paused) return;
        const ls = loadedSetup(d.rest);
        if (ls?.fresh) {
          const folder = ls.setup.track_folder || ls.setup.folder;
          if (folder) {
            seen = {
              track: d.session.track,
              folder,
              key: setupKey(ls.setup.folder, ls.setup.file),
              setup: ls.setup,
            };
          }
        }
        const key = `${d.session.track}|${d.session.session}`;
        if (key !== sessionKey) {
          // Première trame vue : séance déjà en cours, on n'y touche pas.
          if (!sessionKey) done.add(key);
          sessionKey = key;
        }
        if (done.has(key) || busy || !d.player_in_garage_stall) return;
        const st = useAppStore.getState();
        if (!st.gameWrites || !useSessionSetups.getState().rules.length) return;
        if (!seen || seen.track !== d.session.track) return;
        done.add(key);
        busy = true;
        void attempt(d, key)
          .catch(() => {})
          .finally(() => {
            busy = false;
          });
      });
    })();

    return () => {
      disposed = true;
      off?.();
    };
  }, []);
}
