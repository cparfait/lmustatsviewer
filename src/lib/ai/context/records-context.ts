/**
 * Digest des records personnels pour le Coach IA **live**.
 *
 * Le contexte live (`live-context.ts`) ne contient que la session en cours : le
 * coach ne pouvait donc pas répondre à « mon meilleur temps à Spa en Mercedes ? »
 * On joint ici un résumé compact de **tous** les combos circuit/voiture présents
 * en base (réutilise `records::get_records_overview`, comme la page Records) :
 * le coach a ainsi accès à l'historique complet, pas seulement au tour en cours.
 *
 * Étiquettes EN compactes (cohérent avec les autres contextes). 1 ligne/combo :
 * le circuit en cours d'abord, puis par classe et circuit. Renvoie "" si aucun record.
 */

import { live, records } from "../../api";
import { cardsContextText, matchCards } from "../knowledge/engineering-cards";
import { expertProfileText } from "../knowledge/track-knowledge";
import { normalize } from "../../engineer/router";
import { fresh, garageBoundsText } from "../../lmuRest";
import { buildLiveContext } from "./live-context";
import { trackCarSummaryText } from "./driver-history-context";
import { driverStyleContext, fixedSetupContext } from "./lab-context";
import { classOrder, formatTime } from "../../utils";
import type { LiveData, RecordOverviewRow } from "../../api";

// Cache module : les records ne changent pas pendant une session de pilotage.
// On évite ainsi un appel SQLite par question vocale. `resetRecordsDigestCache`
// l'invalide (à appeler après une (re)synchronisation des données).
let _rowsCache: RecordOverviewRow[] | null = null;
export function resetRecordsDigestCache() {
  _rowsCache = null;
}

/**
 * Détecte si une question porte sur l'**historique** (records, PB, comparaison)
 * → seul cas où l'on joint le digest complet au contexte live/vocal. Multilingue,
 * insensible aux accents/casse. (Les questions « dois-je pit ? », « mes pneus ? »
 * n'ont pas besoin de l'historique → contexte plus léger et plus rapide.)
 */
// Comparaisons comprises (« je fais mieux en BMW qu'en Mercedes ? ») : sans
// « mieux / plus vite / compar… », la question ne recevait pas l'historique.
const HISTORY_KEYWORDS = [
  // fr
  "meilleur", "record", "deja", "plus rapide", "historique", "progression", "pb",
  "mieux", "plus vite", "moins vite", "plus lent", "compar",
  // en
  "best", "fastest", "history", "ever", "all-time", "all time", "previous", "before", "personal best",
  "better", "faster", "slower", "compare", "versus",
  // es
  "mejor", "mas rapido", "historial", "antes", "record", "mas lento",
  // de
  "bestzeit", "rekord", "schnellste", "bisher", "verlauf", "besser", "schneller", "langsamer", "vergleich",
  // it
  "migliore", "meglio", "piu veloce", "piu lento", "storico", "confront",
];
export function isHistoricalQuestion(q: string): boolean {
  const norm = q
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return HISTORY_KEYWORDS.some((k) => norm.includes(k));
}

/**
 * Texte du digest (pur). Le circuit en cours passe d'abord : le digest est coupé à
 * `maxRows` lignes, et ses records ne doivent pas tomber dans la coupe. `currentTrack`
 * peut être le nom du circuit ou celui d'un tracé (`mTrackName` du jeu) : tout le
 * circuit passe devant, variantes comprises.
 */
export function recordsDigestText(rows: RecordOverviewRow[], currentTrack?: string, maxRows = 120): string {
  if (!rows.length) return "";
  const cur = (currentTrack ?? "").trim().toLowerCase();
  const venues = new Set(
    rows
      .filter((r) => cur && (r.track.trim().toLowerCase() === cur || r.track_course?.trim().toLowerCase() === cur))
      .map((r) => r.track),
  );
  const sorted = [...rows].sort((a, b) => {
    const ha = venues.has(a.track) ? 0 : 1;
    const hb = venues.has(b.track) ? 0 : 1;
    if (ha !== hb) return ha - hb;
    const ca = classOrder(a.car_class);
    const cb = classOrder(b.car_class);
    if (ca !== cb) return ca - cb;
    if (a.track !== b.track) return a.track.localeCompare(b.track);
    return a.best_lap - b.best_lap;
  });

  const lines: string[] = [];
  lines.push("## Personal records — all tracks/cars in your local database");
  lines.push(
    `(your all-time best lap per track + car combo; use this for any history question${venues.size ? "; current track first" : ""})`,
  );
  for (const r of sorted.slice(0, maxRows)) {
    const layout =
      r.track_course && r.track_course !== r.track ? ` (${r.track_course})` : "";
    const vmax = r.vmax && r.vmax > 0 ? ` · vmax ${Math.round(r.vmax)} km/h` : "";
    lines.push(
      `${r.track}${layout} · ${r.car_class} · ${r.car}: ${formatTime(r.best_lap)}${vmax} · ${r.sessions_count} sessions`,
    );
  }
  if (rows.length > maxRows) {
    lines.push(`… and ${rows.length - maxRows} more combos.`);
  }
  return lines.join("\n");
}

export async function buildRecordsDigest(currentTrack?: string, maxRows = 120): Promise<string> {
  if (_rowsCache === null) {
    try {
      _rowsCache = await records.getOverview();
    } catch {
      return "";
    }
  }
  return recordsDigestText(_rowsCache, currentTrack, maxRows);
}

/**
 * Contexte du coach **live/vocal** = snapshot session courante (+ digest records
 * UNIQUEMENT si la question porte sur l'historique). Garde le contexte léger et
 * rapide pour les questions courantes (« dois-je pit ? », « mes pneus ? »).
 *
 * NB : l'analyse **post-course** et la **comparaison** n'utilisent pas cette
 * fonction — elles ont leur propre contexte qui inclut TOUJOURS l'historique
 * (`buildPostRaceContext` + `buildDriverHistoryText`).
 */
export async function buildLiveCoachContext(
  data: LiveData,
  question?: string,
): Promise<string> {
  let base = buildLiveContext(data);
  // Atelier (opt-in) : setup imposé par le serveur, style déclaré du pilote.
  const lab = (await Promise.all([fixedSetupContext(data), driverStyleContext()])).filter(Boolean);
  if (lab.length) base = [base, ...lab].join("\n\n");
  // Profil d'expert du combo (classe, circuit) : une question en a presque toujours besoin.
  if (question) {
    const me = data.standings.find((x) => x.is_player);
    const profile = expertProfileText(`${me?.vehicle_class ?? ""} ${me?.vehicle_name ?? ""}`, data.session?.track ?? "");
    if (profile) base = `${base}\n\n${profile}`;
  }
  // Fiches de savoir pertinentes (niveau de confiance explicite).
  if (question) {
    const cards = cardsContextText(matchCards(normalize(question, "en")));
    if (cards) base = `${base}

${cards}`;
  }
  // Question de réglage : plages de la voiture lues dans le jeu (pont REST).
  if (question && isSetupQuestion(question)) {
    const bounds = await live.garageBounds(true).catch(() => null);
    const txt = garageBoundsText(fresh(bounds));
    if (txt) base = `${base}\n\n${txt}`;
  }
  if (!question || !isHistoricalQuestion(question)) return base;
  const track = data.session?.track;
  const digest = await buildRecordsDigest(track); // remplit aussi `_rowsCache`
  const summary = await liveTrackSummary(track);
  return [base, digest, summary].filter(Boolean).join("\n\n");
}

/**
 * Bilan par voiture de toutes les séances du circuit en cours (comme en post-course),
 * pour « je fais mieux ici qu'avant ? » à la radio. Le nom live peut être celui du
 * tracé : on retrouve le circuit dans les records. "" si inconnu.
 */
async function liveTrackSummary(track?: string): Promise<string> {
  const cur = (track ?? "").trim().toLowerCase();
  if (!cur) return "";
  const venue = (_rowsCache ?? []).find(
    (r) => r.track.trim().toLowerCase() === cur || r.track_course?.trim().toLowerCase() === cur,
  )?.track;
  if (!venue) return "";
  return records
    .getTrackCarSummary(venue)
    .then((rows) => trackCarSummaryText(rows, ""))
    .catch(() => "");
}

/** Question qui porte sur le réglage de la voiture. « Toe » seul : pas « toen », « toekomst » (néerlandais). */
const SETUP_Q =
  /(^|[^\p{L}])(setup|r[ée]glage|aileron|appui|r[ée]partition|barre anti|antiroulis|amortiss|ressort|carrossage|pincement|diff[ée]rentiel|wing|downforce|bias|anti.?roll|damper|spring|camber|toe(?!n(?!\p{L})|[ghklnprstvwz]\p{L})|reglaje|aler[oó]n|reparto|muelle|amortiguador|abstimmung|fl[üu]gel|bremsbalance|stabi|feder|d[äa]mpfer|sturz|assetto|regolazion|alettone|ripartizion|molla|ammortizzator|campanatura|convergenza|сетап|настройк|настроить|антикрыл|прижимн|стабилизатор|пружин|амортизатор|развал|схождени|клиренс|дифференциал|баланс тормозов|ustawieni|skrzydł|docisk|sprężyn|amortyzator|stabilizator|zbieżnoś|prześwit|afstel|instelling|(achter|voor)?vleugel|rembalans|remverdeling|demper|wielvlucht|rijhoogte|neerwaartse druk|veren(?!\p{L})|(tc|abs)(?!\p{L}))/iu;

export function isSetupQuestion(q: string): boolean {
  return SETUP_Q.test(q);
}
