/**
 * Entrée en ligne de commande du banc de rejeu :
 * `npm run replay -- <fichier.jsonl> [langue] [--sans-annonces]`.
 * Lit une séance enregistrée (Config › Maintenance › Banc de rejeu) et imprime
 * la chronologie des détecteurs, les annonces de l'ingénieur (vraie boucle live,
 * voix muette) et chaque question du pilote rejouée dans `askEngineer` (chaîne
 * complète, sans IA) : intention, canal et réponse dite.
 */

import { readFileSync } from "node:fs";
import { parseJsonl, parseMeta, parseQuestions } from "./format";
import { mmss, runBench, type BenchLine } from "./bench";
import { announceLine, askLine, replaySession } from "./askBench";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const [file, langArg] = args.filter((a) => !a.startsWith("--"));
if (!file) {
  console.error("Usage : npm run replay -- <seance.jsonl> [langue de la voix, fr par défaut] [--sans-annonces]");
  process.exit(2);
}
/** Annonces de l'ingénieur masquées (sortie plus courte) ; elles sont rejouées quand même. */
const hideAnnouncements = flags.has("--sans-annonces") || flags.has("--no-announcements");
const text = readFileSync(file, "utf-8");
const frames = parseJsonl(text);
const r = runBench(frames);
const meta = parseMeta(text);
const lang = langArg ?? "fr";
console.log(`${r.frames} trames, ${mmss(r.durationMs)} de séance${meta ? `, ${meta.dropped} trames perdues (plus long trou ${(meta.longestGapMs / 1000).toFixed(1)} s)` : ""}`);
void (async () => {
  const { asks, announcements } = await replaySession(frames, parseQuestions(text), lang);
  const said: BenchLine[] = hideAnnouncements ? [] : announcements.map((a) => ({ t: a.t, source: "annonce", text: announceLine(a) }));
  const radio: BenchLine[] = asks.map((a) => ({ t: a.t, source: "radio", text: askLine(a) }));
  // Tri stable : à heure égale, l'annonce de la trame précède la question.
  const all = [...r.lines, ...said, ...radio].sort((a, b) => a.t - b.t);
  for (const l of all) console.log(`${mmss(l.t)}  [${l.source}] ${l.text}`);
  if (!r.lines.length) console.log("Aucun événement détecté.");
  if (hideAnnouncements) console.log(`(${announcements.length} annonces de l'ingénieur masquées)`);
  // Minuteries de fond des modules (toasts, voix) : inutile d'attendre.
  process.exit(0);
})();
