/**
 * Régie tablette (idée ⑪) : commandes Tauri + relance au démarrage.
 * Le serveur est dans `src-tauri/src/commands/regie.rs`. Lecture seule, sauf l'écran
 * Stand quand « Autoriser l'écriture dans le jeu » est actif (`useRegiePit`).
 */

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { config, isTauri, live } from "@/lib/api";
import { applyRegiePitSet, resolvePitOrder } from "@/lib/engineer/pitOrderFlow";
import { announceAnswer } from "@/lib/voice";
import { toast } from "@/stores/dialogs";
import { REGIE_KNOWN_KEY } from "@/lib/optInDefaults";
import type { Units } from "@/lib/units";
import { useAppStore } from "@/stores/app";

export interface RegieStatus {
  running: boolean;
  url: string;
  code: string;
  qr_svg: string;
  clients: number;
  /** Tablettes vues (plus récente d'abord). */
  devices: RegieDevice[];
}

export interface RegieDevice {
  /** Identifiant stable choisi par la tablette. */
  id: string;
  name: string;
  /** Écran affiché ("" si inconnu). */
  screen: string;
  ip: string;
  /** Secondes depuis sa dernière trame. */
  seen_s: number;
  /** Écran coupé depuis l'app (plus de données envoyées). */
  paused: boolean;
}

export const REGIE_DEFAULT_PORT = 8790;

/** Événement fenêtre : démarrage / arrêt lancé ailleurs (Vue d'ensemble), pour que la page
 *  Régie tablette affiche l'état tout de suite au lieu d'attendre son relevé de 3 s. */
export const REGIE_STATUS_EVENT = "lmu-regie-status";
export type RegieStatusEvent = { pending: boolean; on: boolean; status?: RegieStatus };
let lastPending: RegieStatusEvent | null = null;
/** Démarrage / arrêt en cours lancé avant l'ouverture de la page (sinon null). */
export function regiePending(): RegieStatusEvent | null {
  return lastPending;
}
export function emitRegieStatus(detail: RegieStatusEvent): void {
  lastPending = detail.pending ? detail : null;
  window.dispatchEvent(new CustomEvent<RegieStatusEvent>(REGIE_STATUS_EVENT, { detail }));
}

/** Écrans de la tablette (mêmes clés que `regie.html` et `regie.rs`). */
export const REGIE_SCREENS = ["timing", "relative", "engineer", "flags", "inputs", "gear", "tyres", "map", "duel", "tv", "pit"] as const;
export type RegieScreen = (typeof REGIE_SCREENS)[number];

export const regie = {
  start: (port: number) => invoke<RegieStatus>("regie_start", { port }),
  stop: () => invoke<RegieStatus>("regie_stop"),
  status: () => invoke<RegieStatus>("regie_status"),
  /** Thème de l'app, repris par la tablette (même hors service : gardé pour le démarrage). */
  setTheme: (theme: "dark" | "light") => invoke<void>("regie_set_theme", { theme }),
  /** Réglage « Cartes : nord en haut », repris par la carte de la tablette. */
  setMapNorthUp: (northUp: boolean) => invoke<void>("regie_set_map_north_up", { northUp }),
  /** Unités de l'app (D-97), reprises par la tablette. */
  setUnits: (u: Units) => invoke<void>("regie_set_units", { mph: u.mph, imperial: u.imperial }),
  /** Affiche cet écran sur une tablette (`device`) ou sur toutes (une fois par envoi). */
  pushScreen: (screen: RegieScreen, device?: string) => invoke<void>("regie_push_screen", { screen, device: device ?? null }),
  /** Oublie les appareils connectés : chacun devra retaper le code. */
  forgetDevices: () => invoke<void>("regie_forget_devices"),
  /** Renomme une tablette (elle garde ce nom sur l'appareil). */
  renameDevice: (device: string, name: string) => invoke<void>("regie_rename_device", { device, name }),
};

/** Tablettes coupées depuis l'app, gardées sur ce PC pour les lancements suivants. */
const PAUSED_KEY = "regie_paused_devices";
function pausedIds(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(PAUSED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Tablettes déjà vues sur ce PC (nom, dernier écran) : listées même éteintes ou régie arrêtée. */
type KnownDevice = { id: string; name: string; screen: string };
function knownDevices(): KnownDevice[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(REGIE_KNOWN_KEY) ?? "[]");
    return Array.isArray(v)
      ? v.filter((x): x is KnownDevice => !!x && typeof x.id === "string" && typeof x.name === "string" && typeof x.screen === "string")
      : [];
  } catch {
    return [];
  }
}

/** Délai sans trame au-delà duquel une tablette est affichée éteinte. */
export const REGIE_OFFLINE_S = 10;

/** Tablettes connues, dans l'ordre choisi par le joueur (glisser dans la vue d'ensemble ;
 *  une nouvelle tablette arrive en bas). Celles vues maintenant sont retenues pour la suite,
 *  les autres sont éteintes (`seen_s` infini). */
export function mergeKnownRegieDevices(live: RegieDevice[]): RegieDevice[] {
  const known = knownDevices();
  const next = [...known];
  for (const d of live) {
    const k = { id: d.id, name: d.name, screen: d.screen || known.find((x) => x.id === d.id)?.screen || "" };
    const i = next.findIndex((x) => x.id === d.id);
    if (i >= 0) next[i] = k;
    else next.push(k);
  }
  if (JSON.stringify(next) !== JSON.stringify(known)) localStorage.setItem(REGIE_KNOWN_KEY, JSON.stringify(next));
  const paused = pausedIds();
  return next.map(
    (k) => live.find((d) => d.id === k.id) ?? { ...k, ip: "", seen_s: Number.POSITIVE_INFINITY, paused: paused.includes(k.id) },
  );
}

/** Nouvel ordre des tablettes (identifiants dans l'ordre voulu) ; les autres gardent leur place en bas. */
export function reorderRegieDevices(ids: readonly string[]): void {
  const known = knownDevices();
  const rank = (id: string) => {
    const i = ids.indexOf(id);
    return i < 0 ? ids.length + known.findIndex((x) => x.id === id) : i;
  };
  localStorage.setItem(REGIE_KNOWN_KEY, JSON.stringify([...known].sort((a, b) => rank(a.id) - rank(b.id))));
}

/** Retire une tablette éteinte de la liste (elle revient si elle se reconnecte). */
export function forgetRegieDevice(id: string): void {
  localStorage.setItem(REGIE_KNOWN_KEY, JSON.stringify(knownDevices().filter((x) => x.id !== id)));
}

/** Coupe ou rallume l'écran d'une tablette (elle reste connectée). */
export async function setRegieDevicePaused(device: string, paused: boolean): Promise<void> {
  await invoke<void>("regie_set_device_paused", { device, paused });
  const ids = pausedIds().filter((x) => x !== device);
  localStorage.setItem(PAUSED_KEY, JSON.stringify(paused ? [...ids, device] : ids));
}

/** Port valide (1024-65535), sinon le port par défaut. */
export function regiePort(v: string | null): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : REGIE_DEFAULT_PORT;
}

/**
 * Lance la régie au démarrage de l'app si le joueur l'a activée. `init` enregistre
 * `regie_enabled` quand il manque (installation, mise à jour, D-83) : on attend les réglages.
 */
export function useRegieAutostart(): void {
  // Orientation commune des cartes : suivie même régie arrêtée (gardée pour le démarrage).
  const northUp = useAppStore((s) => s.mapNorthUp);
  const units = useAppStore((s) => s.units);
  const configLoaded = useAppStore((s) => s.configLoaded);
  useEffect(() => {
    if (isTauri()) void regie.setUnits(units).catch(() => {});
  }, [units]);
  useEffect(() => {
    if (isTauri()) void regie.setMapNorthUp(northUp).catch(() => {});
  }, [northUp]);

  useEffect(() => {
    if (!isTauri() || !configLoaded) return;
    void (async () => {
      const [on, port] = await Promise.all([config.get("regie_enabled"), config.get("regie_port")]);
      for (const id of pausedIds()) await invoke<void>("regie_set_device_paused", { device: id, paused: true }).catch(() => {});
      if (on === "1") await regie.start(regiePort(port)).catch(() => {});
    })();
  }, [configLoaded]);
}

/**
 * Écran Stand de la tablette : la régie transmet les demandes, l'app les exécute avec
 * les garde-fous habituels (réglage relu par le jeu). Monté dans App.
 * - réglage d'un élément du menu (à la main sur la tablette) ;
 * - « Valider » / « Annuler » d'un ordre vocal relu, comme le « oui » / « non » à la radio.
 */
export function useRegiePit(): void {
  const writes = useAppStore((s) => s.gameWrites);
  const { t, i18n } = useTranslation();
  useEffect(() => {
    if (isTauri()) void invoke<void>("regie_set_pit_writes", { on: writes }).catch(() => {});
  }, [writes]);
  useEffect(() => {
    if (!isTauri()) return;
    const allowed = () => useAppStore.getState().gameWrites;
    const offs = [
      listen<{ name: string; index: number }>("regie-pit-set", (e) => {
        const { name, index } = e.payload ?? { name: "", index: -1 };
        if (!allowed() || !name) return;
        void applyRegiePitSet(name, index, t).then((ok) => {
          if (!ok) toast(t("live.pitCmdNotConfirmed"));
        });
      }),
      listen<{ yes: boolean }>("regie-pit-answer", (e) => {
        if (!allowed()) return;
        void (async () => {
          const data = await live.getData().catch(() => null);
          const text = await resolvePitOrder(!!e.payload?.yes, data, t);
          // Le pilote entend la décision prise depuis la tablette.
          if (text) announceAnswer(text, i18n.language);
        })();
      }),
    ];
    return () => {
      for (const off of offs) void off.then((f) => f()).catch(() => {});
    };
  }, [t, i18n]);
}
