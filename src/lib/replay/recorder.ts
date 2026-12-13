/**
 * Enregistreur de séance pour le banc de rejeu (⑱).
 *
 * Les trames live sont allégées (le tracé, la voie des stands et l'instantané
 * REST ne changent presque pas et pèsent lourd) et échantillonnées à 2 Hz :
 * ~1 Mo par quart d'heure. Le fichier JSON Lines se rejoue hors piste avec
 * `npm run replay -- <fichier>` (détecteurs de l'ingénieur, sans le jeu).
 */

import { create } from "zustand";
import { live, queries } from "@/lib/api";
import { anonymize, FORMAT_VERSION, slimFrame, toJsonl, type RecordedFrame, type RecordedQuestion } from "./format";
import { driverRadio } from "@/lib/engineer/driverRadio";

/** Écart au-delà duquel des trames sont comptées perdues (jeu relié). */
const GAP_MS = 2000;

/** Une trame par … ms au plus. */
export const RECORD_EVERY_MS = 500;
/** Plafond : 8 h à 2 Hz. */
export const RECORD_MAX_FRAMES = 57600;

interface RecorderState {
  recording: boolean;
  frames: number;
}

export const useRecorderStore = create<RecorderState>(() => ({ recording: false, frames: 0 }));

let buffer: RecordedFrame[] = [];
let questions: RecordedQuestion[] = [];
let off: (() => void) | null = null;
let offQ: (() => void) | null = null;
let lastRest = "";
let dropped = 0;
let longestGap = 0;
let lastConnectedAt = -Infinity;
let t0 = 0;
let lastAt = -Infinity;

export async function startRecording(): Promise<void> {
  if (off) return;
  buffer = [];
  questions = [];
  t0 = Date.now();
  lastAt = -Infinity;
  lastRest = "";
  dropped = 0;
  longestGap = 0;
  lastConnectedAt = -Infinity;
  // Questions du pilote : rejouées par le banc (routeur, réponses locales).
  offQ = driverRadio.subscribe(() => {
    const u = driverRadio.entries.at(-1);
    if (!u || u.at < t0 || questions.at(-1)?.t === u.at - t0) return;
    questions.push({ t: u.at - t0, q: { text: u.text, confidence: u.confidence, via: u.via, answered: u.answered, cancelled: u.cancelled } });
  });
  useRecorderStore.setState({ recording: true, frames: 0 });
  off = await live.onData((d) => {
    const now = Date.now();
    if (now - lastAt < RECORD_EVERY_MS || !d.connected) return;
    // Trames perdues : trou de plus de 2 s alors que le jeu restait relié.
    if (lastConnectedAt > -Infinity && now - lastConnectedAt > GAP_MS) {
      dropped += Math.floor((now - lastConnectedAt) / RECORD_EVERY_MS) - 1;
      longestGap = Math.max(longestGap, now - lastConnectedAt);
    }
    lastConnectedAt = now;
    lastAt = now;
    // REST : écrit seulement quand il change (il pèse lourd et bouge peu).
    const rest = d.rest ? JSON.stringify(d.rest) : "";
    const keep = rest !== lastRest;
    if (keep) lastRest = rest;
    buffer.push({ t: now - t0, d: slimFrame(d, keep) });
    if (buffer.length > RECORD_MAX_FRAMES) buffer.shift();
    if (buffer.length % 20 === 0) useRecorderStore.setState({ frames: buffer.length });
  });
}

export function stopRecording(): void {
  off?.();
  off = null;
  offQ?.();
  offQ = null;
  useRecorderStore.setState({ recording: false, frames: buffer.length });
}

/** Enregistre la capture au chemin choisi ; renvoie false si annulé. */
export async function saveRecording(): Promise<boolean> {
  if (!buffer.length) return false;
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const dest = await queries.pickSavePath(`seance-${stamp}.jsonl`, "JSON Lines", ["jsonl"]);
  if (!dest) return false;
  // Noms des pilotes remplacés : le fichier peut être partagé sans eux.
  const items = anonymize([...buffer, ...questions].sort((a, b) => a.t - b.t));
  await queries.saveText(dest, toJsonl(items, { version: FORMAT_VERSION, dropped, longestGapMs: longestGap, anonymized: true }));
  return true;
}
