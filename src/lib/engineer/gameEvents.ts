/**
 * Flux d'événements du jeu (`LMU_Data`, scoring stream) : analyse des lignes (module pur).
 *
 * Le jeu écrit des lignes balisées, par exemple :
 *   <Incident et="123.4">Dupont(12) reported contact (0.43) with another vehicle Martin(7)</Incident>
 *   <Penalty et="…" Driver="Dupont" ID="12" Penalty="Stop/Go" Reason="…">… penalties=1</Penalty>
 *   <DriverChange et="…">Slot=12 Vehicle="…" Old="A" New="B"</DriverChange>
 *   <TrackLimits et="…" Driver="…" ID="12" Lap="5" Resolution="5" …/>
 *   <Sector et="…" Driver="…" ID="7" Sector="2" Class="…">Martin(7) set new best for sector 2</Sector>
 *   <Incident>Dupont(12) reports new aero damage</Incident>
 * Les lignes viennent de `LiveData.game_events` (chaque ligne une seule fois).
 * Format relevé chez un autre outil : à confirmer en jeu, toute ligne non reconnue
 * est simplement ignorée.
 */

export type GameEvent =
  | { type: "contact"; et: number; driver: string; id: number | null; magnitude: number; otherDriver: string | null; otherId: number | null }
  | { type: "damage"; et: number; driver: string; id: number | null; what: string }
  | { type: "penalty"; et: number; driver: string; id: number | null; penalty: string; reason: string }
  | { type: "penaltyServed"; et: number; driver: string }
  | { type: "driverChange"; et: number; id: number | null; driver: string; oldDriver: string; newDriver: string }
  | { type: "trackLimits"; et: number; driver: string; id: number | null; lap: number | null; resolution: number | null }
  | { type: "bestSector"; et: number; driver: string; id: number | null; sector: number; cls: string };

const TAG = /^<([A-Za-z]+)([^>]*?)\/?>(?:([\s\S]*?)<\/\1>)?$/;
const ATTR = /([A-Za-z]+)="([^"]*)"/g;
const CONTACT = /^(.+?)\((\d+)\) reported contact \(([\d.]+)\) with (.+)$/;
const OTHER = /^another vehicle (.+?)\((\d+)\)/;
const DAMAGE = /^(.+?)\((\d+)\) reports new (.+?) damage$/;
const BEST_SECTOR = /^(.+?)\((\d+)\) set new best for sector (\d)$/;
const SERVED = /^(.+?) served /;
// Ancien format, sans attributs : « X received Drive Thru penalty, 0s, 0laps for "Speeding". Result: … »
const RECEIVED = /^(.+?) received (.+?) penalty,.*? for "?(.*?)"?\. Result/;
// Changement de pilote en ligne : « "X" has taken the wheel. »
const TAKEN = /^"?(.+?)"? has taken the wheel/;
const SLOT = /\bSlot=(\d+)/;

const num = (v: string | undefined): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(ATTR)) out[m[1]] = m[2];
  return out;
}

const unescape = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Une ligne du flux → événement, ou null si elle n'est pas reconnue. */
export function parseGameEvent(line: string): GameEvent | null {
  const m = TAG.exec(line.trim());
  if (!m) return null;
  const tag = m[1];
  const a = attrs(m[2] ?? "");
  const text = unescape((m[3] ?? "").trim());
  const et = num(a.et) ?? 0;
  switch (tag) {
    case "Incident": {
      const c = CONTACT.exec(text);
      if (c) {
        const o = OTHER.exec(c[4]);
        return {
          type: "contact",
          et,
          driver: c[1].trim(),
          id: num(c[2]),
          magnitude: Number(c[3]),
          otherDriver: o ? o[1].trim() : null,
          otherId: o ? num(o[2]) : null,
        };
      }
      const d = DAMAGE.exec(text);
      if (d) return { type: "damage", et, driver: d[1].trim(), id: num(d[2]), what: d[3].trim() };
      return null;
    }
    case "Penalty": {
      const s = SERVED.exec(text);
      if (s && !a.Penalty) return { type: "penaltyServed", et, driver: s[1].trim() };
      if (!a.Penalty) {
        const r = RECEIVED.exec(text);
        return r ? { type: "penalty", et, driver: r[1].trim(), id: null, penalty: r[2].trim(), reason: r[3].trim() } : null;
      }
      return { type: "penalty", et, driver: (a.Driver ?? "").trim(), id: num(a.ID), penalty: a.Penalty.trim(), reason: (a.Reason ?? "").trim() };
    }
    case "DriverChange": {
      const f = { ...attrs(text), ...a };
      const slot = SLOT.exec(text);
      if (!f.Old && !f.New) return null;
      const newDriver = (f.New ?? "").trim();
      return { type: "driverChange", et, id: slot ? num(slot[1]) : num(f.ID), driver: newDriver, oldDriver: (f.Old ?? "").trim(), newDriver };
    }
    case "Sent": {
      const w = TAKEN.exec(text);
      if (!w) return null;
      const name = w[1].trim();
      return { type: "driverChange", et, id: null, driver: name, oldDriver: "", newDriver: name };
    }
    case "TrackLimits":
      return { type: "trackLimits", et, driver: (a.Driver ?? "").trim(), id: num(a.ID), lap: num(a.Lap), resolution: num(a.Resolution) };
    case "Sector": {
      const b = BEST_SECTOR.exec(text);
      const sector = num(a.Sector) ?? (b ? num(b[3]) : null);
      if (!sector || sector < 1 || sector > 3) return null;
      return {
        type: "bestSector",
        et,
        driver: (a.Driver ?? b?.[1] ?? "").trim(),
        id: num(a.ID) ?? (b ? num(b[2]) : null),
        sector,
        cls: (a.Class ?? "").trim(),
      };
    }
    default:
      return null;
  }
}

export function parseGameEvents(lines: readonly string[] | null | undefined): GameEvent[] {
  const out: GameEvent[] = [];
  for (const l of lines ?? []) {
    const e = parseGameEvent(l);
    if (e) out.push(e);
  }
  return out;
}

/**
 * Contact jugé « fort » (magnitude du jeu, sans unité). Relevé sur 7 265 contacts entre
 * voitures des résultats LMU : médiane 360, 75 % sous 850, 90 % sous 1 700.
 */
export const HARD_CONTACT = 1000;
/** Gros choc d'un rival (voiture ou mur) : environ 5 % des contacts, dégâts probables. */
export const RIVAL_HIT_CONTACT = 2500;

/** L'événement concerne-t-il cette voiture (id, sinon nom) ? */
export function concerns(e: { id?: number | null; driver?: string }, car: { id?: number; driver: string }): boolean {
  if (e.id != null && car.id != null) return e.id === car.id;
  return !!e.driver && e.driver.trim().toLowerCase() === car.driver.trim().toLowerCase();
}

import { penaltyReasonKey, type PenaltyReasonKey } from "@/lib/streamEvents";
import type { PenaltyCause, PenaltyType } from "./gameMessages";

/** Raison de pénalité du jeu → cause connue (`live.penCause.*`), sinon null. */
export type PenCause = Exclude<PenaltyCause, "other">;

/** Libellé de sanction du jeu (« Stop/Go », « Drive Thru »…) → type connu, sinon null. */
export function penaltyType(penalty: string): PenaltyType | null {
  const p = penalty.toLowerCase();
  if (/stop/.test(p)) return "stopGo";
  if (/drive/.test(p)) return "driveThrough";
  if (/time|sec/.test(p)) return "time";
  return null;
}

/** Motif de la page de séance → cause dite : une seule table pour l'écran et la voix. */
const CAUSE_OF_REASON: Record<PenaltyReasonKey, PenCause> = {
  speeding: "pitSpeeding",
  startSpeed: "startSpeeding",
  trackLimits: "cutTrack",
  redLight: "exitRed",
  erratic: "erratic",
  outOfPosition: "outOfPosition",
  tooSlow: "tooSlow",
  jumpStart: "falseStart",
  illegalPass: "illegalPass",
  energy: "virtualEnergy",
};

export function penaltyCause(reason: string): PenCause | null {
  // Texte exact du jeu d'abord (y compris dans la langue du joueur), puis les mots qu'on y reconnaît.
  const known = penaltyReasonKey(reason);
  if (known) return CAUSE_OF_REASON[known];
  const r = reason.toLowerCase();
  if (/speed/.test(r)) return /pit/.test(r) ? "pitSpeeding" : "startSpeeding";
  if (/track ?limit|cut/.test(r)) return "cutTrack";
  if (/false start|jump|start procedure/.test(r)) return "falseStart";
  if (/unsafe release/.test(r)) return "unsafeRelease";
  if (/red light|exit.*red|red.*exit/.test(r)) return "exitRed";
  if (/rejoin/.test(r)) return "unsafeRejoin";
  if (/energy/.test(r)) return "virtualEnergy";
  if (/safety car/.test(r)) return "safetyCar";
  if (/yellow/.test(r)) return "yellowIgnored";
  if (/contact|collision/.test(r)) return "contact";
  if (/dangerous|unsafe driving|driving unsafely|reckless/.test(r)) return "dangerousDriving";
  if (/before.*green|pass.*green/.test(r)) return "passBeforeGreen";
  if (/blue/.test(r)) return "blueIgnored";
  if (/stint|drive time|driving time/.test(r)) return "stintTime";
  return null;
}
