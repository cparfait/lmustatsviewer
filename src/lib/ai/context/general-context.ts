/**
 * Contexte du coach **hors séance** (page Coach) : ni séance, ni télémétrie, ni jeu
 * lancé. Le coach y répond aux questions générales (« sur quel circuit je progresse
 * le moins ? », « quelle GT3 me va le mieux ? ») à partir de la base locale :
 * - records de tous les combos (digest) ;
 * - dernières séances, toutes confondues ;
 * - style déclaré et défaut récurrent ;
 * - bilan complet par voiture des circuits **cités dans la question**.
 *
 * Étiquettes EN compactes, comme les autres contextes.
 */

import { queries, records, type SessionListRow } from "../../api";
import { formatTime } from "../../utils";
import { trackKeywords } from "../knowledge/braking-guide";
import { addLapLink, type LapLinks } from "../lapLinks";
import { trackCarSummaryText } from "./driver-history-context";
import { driverStyleContext } from "./lab-context";
import { buildRecordsDigest } from "./records-context";

/** Dernières séances listées. */
const RECENT = 25;
/** Circuits cités dont on joint le bilan complet. */
const MAX_TRACKS = 3;

/** Mots génériques des noms de circuit, jamais utilisés seuls pour reconnaître un circuit. */
const GENERIC = new Set([
  "circuit", "international", "autodromo", "nazionale", "raceway", "speedway", "michelin", "road", "course",
]);

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function day(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}

/**
 * Circuits de la base cités dans la question : mots-clés connus (« Le Mans » →
 * Circuit de la Sarthe, « Imola » → Autodromo Enzo e Dino Ferrari), sinon un mot
 * distinctif du nom, comparé sur ses 6 premières lettres (« Barcelone » ≈ « Barcelona »).
 */
export function tracksInQuestion(question: string, tracks: string[]): string[] {
  const q = ` ${norm(question).replace(/[^a-z0-9]+/g, " ")} `;
  const hit = (kw: string) => q.includes(` ${norm(kw)} `);
  const words = q.trim().split(" ");
  const out: string[] = [];
  for (const track of tracks) {
    const kws = trackKeywords(track);
    const byKeyword = kws.some((k) => hit(k));
    const stems = norm(track)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5 && !GENERIC.has(w))
      .map((w) => w.slice(0, 6));
    const byName = stems.some((s) => words.some((w) => w.length >= 5 && w.startsWith(s)));
    if (byKeyword || byName) out.push(track);
  }
  return out.slice(0, MAX_TRACKS);
}

/** Dernières séances, toutes confondues (date, type, circuit, voiture, meilleur tour, place). */
export function recentSessionsText(rows: SessionListRow[], links?: LapLinks): string {
  if (!rows.length) return "";
  const lines = [`## Latest sessions (all tracks, newest first, last ${rows.length})`];
  for (const r of rows) {
    const best = r.best_lap && r.best_lap > 0 ? formatTime(r.best_lap) : "no timed lap";
    if (links && r.best_lap && r.best_lap > 0) {
      addLapLink(links, r.best_lap, r.session_id, `${day(r.timestamp)} · ${r.track} · ${r.car}`);
    }
    const pos =
      r.class_position > 0 && r.class_participants > 0 ? ` · P${r.class_position}/${r.class_participants} in class` : "";
    lines.push(`${day(r.timestamp)} ${r.session_type} · ${r.track} · ${r.car} (${r.car_class}): ${best}${pos}`);
  }
  return lines.join("\n");
}

/**
 * Bilan complet par voiture des circuits cités dans la question. `sent` : circuits
 * déjà joints dans ce fil (complété ici), pour ne pas les renvoyer à chaque question.
 */
export async function trackSummariesForQuestion(
  question: string,
  links?: LapLinks,
  sent?: Set<string>,
): Promise<string> {
  const overview = await records.getOverview().catch(() => []);
  const tracks = tracksInQuestion(question, [...new Set(overview.map((r) => r.track))]).filter(
    (track) => !sent?.has(track),
  );
  const texts = await Promise.all(
    tracks.map((track) =>
      records
        .getTrackCarSummary(track)
        .then((rows) => {
          sent?.add(track);
          return trackCarSummaryText(rows, "", links).replace("on this track", `on ${track}`);
        })
        .catch(() => ""),
    ),
  );
  return texts.filter(Boolean).join("\n\n");
}

/**
 * Contexte complet de la page Coach (première question du fil). `recurringText` :
 * défaut récurrent déjà calculé par la page (`recurringContextText`). Les questions
 * suivantes reçoivent les circuits nouvellement cités (`trackSummariesForQuestion`).
 */
export async function buildGeneralCoachContext(args: {
  question?: string;
  recurringText?: string;
  links?: LapLinks;
  sent?: Set<string>;
}): Promise<string> {
  const { question, recurringText, links, sent } = args;
  const [digest, recent, style, summaries] = await Promise.all([
    buildRecordsDigest(),
    queries
      .getSessionsList({}, "Date", "desc", 1, RECENT)
      .then((p) => recentSessionsText(p.rows, links))
      .catch(() => ""),
    driverStyleContext().catch(() => ""),
    question ? trackSummariesForQuestion(question, links, sent) : Promise.resolve(""),
  ]);
  const head = [
    "## Context: general question, outside any session",
    "No session, telemetry or live data is attached. Answer from the driver's local database below;",
    "if the question needs a specific session, say which one to open (Sessions page).",
    "A greeting or small talk is fine: answer in one friendly line and suggest a question about the driver's data.",
  ].join("\n");
  return [head, recurringText ?? "", style, summaries, recent, digest].filter(Boolean).join("\n\n");
}
