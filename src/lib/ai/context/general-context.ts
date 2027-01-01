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

import {
  community,
  queries,
  records,
  setups,
  type CommunityCarIndex,
  type CommunityLeaderboard,
  type RecordOverviewRow,
  type SessionListRow,
  type SetupGroup,
  type SetupSummary,
} from "../../api";
import { formatTime } from "../../utils";
import { trackKeywords } from "../knowledge/braking-guide";
import { addHrefLink, addLapLink, addTrackMention, communityComboHref, type LapLinks } from "../lapLinks";
import { OHNE_CLASS, computeTier, fetchBenchmarks, findBenchmark, type PaceBenchmark } from "../../ohne_speed";
import { useAppStore } from "@/stores/app";
import { isInnovativeClass, isNascarCar, mentionsNascar } from "../../staticData";
import { communityReferenceData, type CommunityRefData } from "./community-context";
import { classPosText, trackCarSummaryText } from "./driver-history-context";
import { driverStyleContext } from "./lab-context";
import { buildSetupSummary } from "./setup-context";
import { adviceFollowContext, adviceFollowList } from "@/lib/setupAdvice";
import { COACH_CHART_HINT } from "../coachCharts";
import { buildRecordsDigest } from "./records-context";

/** Dernières séances listées. */
const RECENT = 25;
/** Circuits cités dont on joint le bilan complet. */
const MAX_TRACKS = 3;

/** Combos (tracé × classe) d'un circuit dont on joint la référence communautaire. */
const MAX_COMMUNITY_COMBOS = 3;

/**
 * Combos du circuit à comparer à la communauté : meilleur record par (tracé, classe).
 * Si la question cite une voiture (« bmw », « 296 »), seuls ses records sont gardés.
 */
export function communityCombos(question: string, rows: RecordOverviewRow[]): RecordOverviewRow[] {
  const words = norm(question)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const carHit = (r: RecordOverviewRow) => {
    const name = ` ${norm(`${r.car} ${r.car_type}`).replace(/[^a-z0-9]+/g, " ")} `;
    return words.some((w) => name.includes(` ${w} `));
  };
  const valid = rows.filter((r) => r.best_lap > 0 && r.car_class);
  const named = valid.filter(carHit);
  const best = new Map<string, RecordOverviewRow>();
  for (const r of named.length ? named : valid) {
    const k = `${r.track_course}|${r.car_class}`;
    const cur = best.get(k);
    if (!cur || r.best_lap < cur.best_lap) best.set(k, r);
  }
  return [...best.values()].sort((a, b) => b.record_date - a.record_date).slice(0, MAX_COMMUNITY_COMBOS);
}

/** Repères OhneSpeed (si affichés dans l'app), chargés une fois par question. */
async function ohneBenchmarks(): Promise<PaceBenchmark[]> {
  if (!useAppStore.getState().showOhneSpeed) return [];
  return fetchBenchmarks().catch(() => []);
}

/** Paliers OhneSpeed d'un combo, et celui du temps donné (pur, testable). "" si aucun repère. */
export function ohneSpeedText(bench: PaceBenchmark | null, bestSeconds?: number): string {
  if (!bench) return "";
  const p = bench.racePaceMs;
  const f = (ms: number) => formatTime(ms / 1000);
  let line =
    `OhneSpeed reference (patch ${bench.patch}): hotlap ${f(bench.hotlapTimeMs)} · race pace alien ${f(p.alien)} (100%) · ` +
    `competitive ${f(p.competitive)} (101%) · good ${f(p.good)} (102%) · midpack ${f(p.midpack)} (104%) · tail-ender ${f(p.tailEnder)} (106%)`;
  if (bestSeconds && bestSeconds > 0) {
    const tier = computeTier(bestSeconds * 1000, bench);
    line += ` → your best ${formatTime(bestSeconds)} = ${tier.percent.toFixed(1)}% of alien, tier ${tier.tier}`;
  }
  return line;
}

/** Repère OhneSpeed d'un combo de la base (classe DB → classe OhneSpeed). */
function benchFor(benchmarks: PaceBenchmark[], track: string, course: string, carClass: string): PaceBenchmark | null {
  const cls = OHNE_CLASS[carClass] ?? carClass;
  return benchmarks.length ? findBenchmark(benchmarks, track, cls, course) : null;
}

/** Référence communautaire + OhneSpeed d'un record du pilote, titrée par son combo ("" si indisponible). */
async function communityForRecord(r: RecordOverviewRow, links?: LapLinks): Promise<string> {
  const [comm, benchmarks] = await Promise.all([communityOnlyForRecord(r, links), ohneBenchmarks()]);
  const ohne = ohneSpeedText(benchFor(benchmarks, r.track, r.track_course, r.car_class), r.best_lap);
  if (!comm && !ohne) return "";
  if (comm) return [comm, ohne].filter(Boolean).join("\n");
  return `## OhneSpeed reference — ${r.track} (${r.track_course}) · ${r.car_class} · your record in ${r.car}\n${ohne}`;
}

type Sectors = { s1?: number | null; s2?: number | null; s3?: number | null };
const secOk = (r: Sectors): r is { s1: number; s2: number; s3: number } =>
  [r.s1, r.s2, r.s3].every((v) => v != null && v > 0);
const sec3 = (v: number) => v.toFixed(3);
const signed = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(3)} s`;

/** « S1 38.912 · S2 66.104 · S3 33.226 », "" si un secteur manque. */
function sectorsText(r: Sectors): string {
  return secOk(r) ? `S1 ${sec3(r.s1)} · S2 ${sec3(r.s2)} · S3 ${sec3(r.s3)}` : "";
}

/**
 * Meilleur rythme du pilote dans une classe, en % du temps « alien » OhneSpeed de
 * chaque combo roulé (le plus proche de 100 %). Sert d'estimation sur un combo jamais roulé.
 */
export function classPaceVsAlien(
  records: RecordOverviewRow[],
  benchmarks: PaceBenchmark[],
  carClass: string,
): { pct: number; where: string } | null {
  let best: { pct: number; where: string } | null = null;
  for (const r of records) {
    if (!(r.best_lap > 0) || classKey(r.car_class) !== classKey(carClass)) continue;
    const b = benchFor(benchmarks, r.track, r.track_course, r.car_class);
    if (!b) continue;
    const pct = computeTier(r.best_lap * 1000, b).percent;
    if (!best || pct < best.pct) best = { pct, where: `${r.track} (${r.track_course}) in ${r.car}` };
  }
  return best;
}

/**
 * Comparaison pilote ↔ leader d'un combo (pur, testable) :
 * 1. record du pilote sur ce combo : écart au tour et par secteur ;
 * 2. sinon, record sur un autre tracé du même circuit, même classe (non comparable tel quel) ;
 * 3. sinon, estimation à partir de son rythme OhneSpeed dans la classe ailleurs.
 */
export function playerVsLeaderText(args: {
  combo: { track: string; track_course: string; car_class: string };
  leader: ({ time: number } & Sectors) | null;
  records: RecordOverviewRow[];
  bench: PaceBenchmark | null;
  classPct: { pct: number; where: string } | null;
}): string {
  const { combo, leader, records, bench, classPct } = args;
  const sameClass = records.filter(
    (r) => r.best_lap > 0 && r.track === combo.track && classKey(r.car_class) === classKey(combo.car_class),
  );
  const exact = sameClass
    .filter((r) => r.track_course === combo.track_course)
    .sort((a, b) => a.best_lap - b.best_lap)[0];
  if (exact) {
    const out = [`You vs leader — your record on this combo: ${formatTime(exact.best_lap)} in ${exact.car}`];
    if (leader) out[0] += ` · gap ${signed(exact.best_lap - leader.time)}`;
    const mineSec = { s1: exact.best_lap_s1, s2: exact.best_lap_s2, s3: exact.best_lap_s3 };
    if (leader && secOk(mineSec) && secOk(leader)) {
      const gaps = [mineSec.s1 - leader.s1, mineSec.s2 - leader.s2, mineSec.s3 - leader.s3];
      const worst = gaps.indexOf(Math.max(...gaps));
      out.push(
        `Your sectors ${sectorsText(mineSec)} → gaps S1 ${signed(gaps[0])} · S2 ${signed(gaps[1])} · S3 ${signed(gaps[2])} (biggest: S${worst + 1})`,
      );
    }
    return out.join("\n");
  }
  const other = sameClass.sort((a, b) => a.best_lap - b.best_lap)[0];
  if (other) {
    return `You vs leader — no lap on this layout; your best in ${combo.car_class} on ${other.track_course}: ${formatTime(other.best_lap)} in ${other.car} (different layout: not directly comparable).`;
  }
  if (classPct && bench) {
    const est = (bench.racePaceMs.alien * classPct.pct) / 100 / 1000;
    const gap = leader ? ` · ≈ ${signed(est - leader.time)} from the leader` : "";
    return `You vs leader — no ${combo.car_class} lap here. Estimate from your best ${combo.car_class} pace elsewhere (${classPct.pct.toFixed(1)}% of OhneSpeed alien, ${classPct.where}): about ${formatTime(est)} on this combo${gap}. Say it is an estimate.`;
  }
  return `You vs leader — no ${combo.car_class} lap of the driver to compare with.`;
}

/** Leaderboard (« qui est le plus rapide… ») : question qui demande les meilleurs temps. */
const LEADER_ASK =
  /(plus rapides?|meilleurs? temps|record|qui est|top\s?\d*|classement|leaderboard|fastest|quickest|best time|m[áa]s r[áa]pido|mejor tiempo|schnellste|bestzeit|pi[uù] veloc|miglior tempo|alien|ohne\s?speed)/i;

/** Combos communautaires retenus pour un circuit et la question (classes citées ; 3 au plus). Pur. */
export function leaderboardCombos<T extends { track: string; track_course: string; car_class: string }>(
  question: string,
  combos: T[],
  track: string,
): T[] {
  const cited = [...new Set((normalizeSpokenClasses(question).match(CLASS_TOKEN) ?? []).map(classKey))];
  return combos
    .filter((c) => c.track === track && (!cited.length || cited.includes(classKey(c.car_class))))
    .slice(0, 3);
}

/**
 * Classement communautaire (10 premiers) + paliers OhneSpeed des circuits cités,
 * même sans aucun temps du pilote dessus. "" si la question ne demande pas les
 * meilleurs temps.
 */
export async function trackLeaderboardText(question: string, links?: LapLinks): Promise<string> {
  if (!LEADER_ASK.test(question)) return "";
  type Combo = { track: string; track_course: string; car_class: string; best: number; best_car: string };
  const [list, benchmarks] = await Promise.all([
    community.get<{ combos: Combo[] }>("combos").catch(() => null),
    ohneBenchmarks(),
  ]);
  const combos = list?.combos ?? [];
  const tracks = tracksInQuestion(question, [...new Set(combos.map((c) => c.track))]);
  const picked = tracks.flatMap((track) => leaderboardCombos(question, combos, track)).slice(0, 3);
  const mine = picked.length ? await records.getOverview().catch(() => [] as RecordOverviewRow[]) : [];
  const texts = await Promise.all(
    picked.map(async (c) => {
      const q = { track: c.track, course: c.track_course, class: c.car_class };
      const top = await community
        .get<CommunityLeaderboard>("combos/leaderboard", { ...q, limit: 10, offset: 0 })
        .catch(() => null);
      const href = communityComboHref(c.track, c.track_course, c.car_class);
      const lines = [
        `## Community leaderboard — ${c.track} (${c.track_course}) · ${c.car_class}${top ? ` · ${top.drivers} drivers` : ""}`,
        "Answer: name the leader first (driver, car, lap time, sectors S1/S2/S3), then compare with the driver using the « You vs leader » lines.",
      ];
      for (const r of top?.rows ?? []) {
        const who = r.driver.name ?? r.driver.tag;
        const sec = r.rank <= 3 ? sectorsText(r) : "";
        lines.push(`${r.rank}. ${who}${r.driver.country ? ` (${r.driver.country})` : ""} — ${r.car_model} — ${formatTime(r.time)}${sec ? ` (${sec})` : ""}`);
        if (links) {
          addHrefLink(links, r.time, href, `${who} · ${r.car_model}`);
          if (r.driver.name && r.rank <= 10) {
            addTrackMention(links, [r.driver.name], {
              track: r.driver.name,
              href,
              hint: `P${r.rank} · ${r.car_model} · ${formatTime(r.time)}`,
              driver: { country: r.driver.country ?? null, avatar: r.driver.avatar ?? null },
            });
          }
        }
      }
      const bench = benchFor(benchmarks, c.track, c.track_course, c.car_class);
      const ohne = ohneSpeedText(bench);
      if (ohne) lines.push(ohne);
      const leader = top?.rows?.[0] ?? null;
      const vs = playerVsLeaderText({
        combo: c,
        leader,
        records: mine,
        bench,
        classPct: classPaceVsAlien(mine, benchmarks, c.car_class),
      });
      if (vs) lines.push(vs);
      if (lines.length === 2) return "";
      if (links) {
        addTrackMention(links, mentionKeywords(c.track), { track: c.track, href, hint: `${c.track} (${c.track_course}) · ${c.car_class}` });
      }
      return lines.join("\n");
    }),
  );
  return texts.filter(Boolean).join("\n\n");
}

/** Référence communautaire d'un record du pilote, avec ses chiffres (null si indisponible). */
function communityDataForRecord(r: RecordOverviewRow, links?: LapLinks): Promise<CommunityRefData | null> {
  return communityReferenceData({
    links,
    track: r.track,
    course: r.track_course,
    carClass: r.car_class,
    best: r.best_lap,
    sectors: [r.best_lap_s1, r.best_lap_s2, r.best_lap_s3],
    car: r.car,
  })
    .then((d) => (d ? { ...d, text: titleRecordRef(r, d.text, links) } : null))
    .catch(() => null);
}

/** Titre la section d'un record (combo, voiture) et rend son circuit cliquable. */
function titleRecordRef(r: RecordOverviewRow, t: string, links?: LapLinks): string {
  if (t && links) {
    addTrackMention(links, mentionKeywords(r.track), {
      track: r.track,
      href: communityComboHref(r.track, r.track_course, r.car_class),
      hint: `${r.track} (${r.track_course}) · ${r.car_class}`,
    });
  }
  return t.replace(
    "## Community reference",
    `## Community reference — ${r.track} (${r.track_course}) · ${r.car_class} · your record in ${r.car}`,
  );
}

/** Référence communautaire seule d'un record du pilote ("" si indisponible). */
function communityOnlyForRecord(r: RecordOverviewRow, links?: LapLinks): Promise<string> {
  return communityDataForRecord(r, links).then((d) => d?.text ?? "");
}

/** Références communautaires des combos retenus d'un circuit ("" si serveur indisponible). */
async function communityForTrack(question: string, rows: RecordOverviewRow[], links?: LapLinks): Promise<string> {
  const texts = await Promise.all(communityCombos(question, rows).map((r) => communityForRecord(r, links)));
  return texts.filter(Boolean).join("\n\n");
}

/** Combos comparés par « Comparer à la communauté ». */
const MAX_COMPARE_COMBOS = 8;

/**
 * Combos les plus roulés (tracé × classe, séances cumulées), avec le meilleur record
 * du pilote sur chacun. Pur, testable.
 */
export function mostDrivenCombos(rows: RecordOverviewRow[], max = MAX_COMPARE_COMBOS): RecordOverviewRow[] {
  const combos = new Map<string, { best: RecordOverviewRow; sessions: number }>();
  for (const r of rows) {
    if (!(r.best_lap > 0) || !r.car_class) continue;
    const k = `${r.track}|${r.track_course}|${r.car_class}`;
    const cur = combos.get(k);
    if (!cur) combos.set(k, { best: r, sessions: r.sessions_count });
    else {
      cur.sessions += r.sessions_count;
      if (r.best_lap < cur.best.best_lap) cur.best = r;
    }
  }
  return [...combos.values()]
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, max)
    // `sessions_count` = séances cumulées sur le combo (toutes voitures de la classe).
    .map((c) => ({ ...c.best, sessions_count: c.sessions }));
}

/** Un combo comparé : record du pilote (séances cumulées) + chiffres de la communauté. */
export interface CompareItem {
  record: RecordOverviewRow;
  ref: Pick<CommunityRefData, "pos" | "step">;
}

/** Rang relatif d'un combo : part des pilotes devant (0 = premier), plus petit = mieux. */
const standing = (it: CompareItem) => (it.ref.pos.rank - 1) / Math.max(1, it.ref.pos.drivers - 1);

/**
 * Tableau de « Comparer à la communauté », calculé par l'app (pur, testable) : une ligne
 * par combo, du mieux au moins bien classé, avec les 2 meilleurs et les 2 plus faibles
 * marqués. Le modèle n'a plus de classement à faire, seulement à expliquer.
 */
export function rankCompareItems<T extends CompareItem>(items: T[]): { item: T; tag: "" | "STRONGEST" | "WEAKEST" }[] {
  const sorted = [...items].sort((a, b) => standing(a) - standing(b));
  // 2 de chaque côté à partir de 4 combos, 1 à 2 ou 3, aucun pour un seul.
  const half = Math.min(2, Math.floor(sorted.length / 2));
  return sorted.map((item, i) => ({
    item,
    tag: i < half ? "STRONGEST" : i >= sorted.length - half ? "WEAKEST" : "",
  }));
}

export function communityCompareTable(items: CompareItem[], now = Date.now() / 1000): string {
  if (!items.length) return "";
  const lines = [
    "## Combo table (computed by the app — use it as is, never re-rank)",
    "Sorted from your best to your weakest standing. \"top X%\" = share of drivers at or ahead of you: SMALLER is better (top 10% = very good, top 90% = near the back).",
    "[STRONGEST] / [WEAKEST] tags are the app's choice: strengths = [STRONGEST] combos only, areas to improve = [WEAKEST] combos only.",
    "\"ideal\" = sum of your own best sectors on that combo: (best − ideal) is time you can gain from consistency alone.",
  ];
  rankCompareItems(items).forEach(({ item: it, tag: t }, i) => {
    const r = it.record;
    const { pos, step } = it.ref;
    const tag = t ? ` [${t}]` : "";
    const parts = [
      `rank ${pos.rank}/${pos.drivers} (top ${pos.top_pct}%)`,
      `best ${formatTime(r.best_lap)}`,
      `to community best ${signed(pos.gap_best)}`,
      `to median ${signed(pos.gap_median)}`,
    ];
    if (step) {
      let s = `to next step (avg of the ${step.drivers} drivers just ahead, ${formatTime(step.lap)}) ${signed(r.best_lap - step.lap)}`;
      if (step.gaps && step.worst != null) s += `, biggest loss S${step.worst + 1} ${signed(step.gaps[step.worst])}`;
      parts.push(s);
    } else if (pos.rank === 1) parts.push("community best: nobody ahead");
    if (r.optimal_lap && r.optimal_lap > 0 && r.optimal_lap < r.best_lap) {
      parts.push(`ideal ${formatTime(r.optimal_lap)} (${(r.best_lap - r.optimal_lap).toFixed(3)}s from consistency)`);
    }
    if (r.vmax && r.vmax > 0) parts.push(`top speed ${Math.round(r.vmax)} km/h`);
    const days = Math.max(0, Math.round((now - r.record_date) / 86400));
    parts.push(`${r.sessions_count} sessions on this combo`, `record set ${day(r.record_date)} (${days} days ago)`);
    lines.push(`${i + 1}.${tag} ${r.track} (${r.track_course}) · ${r.car_class} · ${r.car} — ${parts.join(" · ")}`);
  });
  return lines.join("\n");
}

/**
 * « Comparer à la communauté » : référence communautaire des combos les plus roulés.
 * Si le serveur ne répond pas, une ligne le dit (le modèle ne doit rien inventer).
 */
export async function communityCompareText(links?: LapLinks): Promise<string> {
  const overview = await records.getOverview().catch(() => []);
  const combos = mostDrivenCombos(overview);
  const [refs, benchmarks] = await Promise.all([
    Promise.all(combos.map((r) => communityDataForRecord(r, links))),
    ohneBenchmarks(),
  ]);
  const items: (CompareItem & { text: string })[] = [];
  combos.forEach((record, i) => {
    const ref = refs[i];
    if (ref) items.push({ record, ref, text: ref.text });
  });
  if (!items.length) {
    return "## Community reference\nUnavailable: the community server did not answer or has too few drivers on these combos.";
  }
  // Détail (classement nommé, secteurs, même voiture) des combos marqués seulement :
  // le tableau porte déjà l'essentiel des autres, un petit modèle s'y perd moins.
  const table = communityCompareTable(items);
  const details = rankCompareItems(items)
    .filter((x) => x.tag)
    .map(({ item: it }) => {
      const ohne = ohneSpeedText(benchFor(benchmarks, it.record.track, it.record.track_course, it.record.car_class), it.record.best_lap);
      return [it.text, ohne].filter(Boolean).join("\n");
    });
  return [table, details.length ? "# Details of the tagged combos" : "", ...details].filter(Boolean).join("\n\n");
}

/** Classes citées dans une question (« gt2 », « LMGT3 », « hypercar »…), forme brute. */
const CLASS_TOKEN = /\b(lm\s?gt\s?\d|lm\s?gte|gt\s?\d|gte|lmp\s?\d|lmh|lmdh|hyper(?:car)?|dpi|gtp|innovative)\b/gi;

/** Chiffres dictés (« GT trois », « LMP two ») → chiffres, pour reconnaître la classe. */
const SPOKEN_DIGITS: Record<string, string> = {
  deux: "2", two: "2", dos: "2", zwei: "2", due: "2",
  trois: "3", three: "3", tres: "3", "trés": "3", drei: "3", tre: "3",
  quatre: "4", four: "4", cuatro: "4", vier: "4", quattro: "4",
};

export function normalizeSpokenClasses(question: string): string {
  return question.replace(
    /\b(gt|lmp|lm\s?gt)\s+(deux|two|dos|zwei|due|trois|three|tr[eé]s|drei|tre|quatre|four|cuatro|vier|quattro)\b/gi,
    (_m, cls: string, n: string) => `${cls.replace(/\s+/g, "")}${SPOKEN_DIGITS[n.toLowerCase()] ?? n}`,
  );
}

/** Clé de comparaison d'une classe : « LMGT3 » ≈ « GT3 », « Hypercar » ≈ « Hyper », « LMP2 ELMS » ≈ « LMP2 ». */
function classKey(c: string): string {
  if (isInnovativeClass(c)) return "innovative";
  const k = c.toLowerCase().replace(/\s+/g, "");
  if (/^(hyper|lmh|lmdh)/.test(k)) return "hyper";
  if (/^(lm)?gte/.test(k)) return "gte";
  const m = /^(?:lm)?(gt\d|lmp\d)/.exec(k);
  return m ? m[1] : k;
}

/**
 * Consigne si la question cite une classe absente des données du pilote (« GT2 ») :
 * le modèle doit le dire et proposer les classes existantes, jamais en substituer une.
 * "" si aucune classe inconnue. Pur, testable.
 */
export function unknownClassNote(rawQuestion: string, dataClasses: string[]): string {
  const question = normalizeSpokenClasses(rawQuestion);
  const known = new Map<string, string>();
  for (const c of dataClasses) if (c) known.set(classKey(c), known.get(classKey(c)) ?? c);
  const unknown = [...new Set((question.match(CLASS_TOKEN) ?? []).map((t) => t.toUpperCase().replace(/\s+/g, "")))].filter(
    (t) => !known.has(classKey(t)),
  );
  if (!unknown.length || !known.size) return "";
  const list = [...known.values()].join(", ");
  return (
    `## Unknown class in the question: ${unknown.join(", ")}\n` +
    `The driver's data only has these classes: ${list}. Do NOT answer for another class as if it were ${unknown[0]}. ` +
    `Say plainly that you don't recognise ${unknown[0]} (it is not an LMU class, or the driver has no record in it), ` +
    `then ask which one they meant among: ${list}.`
  );
}

/**
 * Consigne si la question dit « NASCAR » (« Garage 56 », « G56 ») : c'est la Chevrolet
 * Camaro ZL1, une VOITURE de la classe « Innovative » du jeu — pas la classe entière,
 * qui pourra accueillir d'autres voitures. "" sinon. Pur, testable.
 */
export function nascarNote(rawQuestion: string): string {
  if (!mentionsNascar(rawQuestion)) return "";
  return (
    `## "NASCAR" in the question\n` +
    `"NASCAR" (also "Garage 56", "G56") means one car: the Chevrolet Camaro ZL1, the NASCAR Garage 56 entry of Le Mans 2023 ` +
    `(car folder Camaro_ZL1_2023). The game files it in the "Innovative" class, and the driver's data lists it as class "Innovative", car "Chevrolet Camaro ZL1". ` +
    `Answer for that car only (not for other cars of the Innovative class, if any), call it "NASCAR" if the driver does, and never treat "NASCAR" as an unknown class.`
  );
}

/** Classes présentes dans les records du pilote. */
async function dataClasses(): Promise<string[]> {
  const overview = await records.getOverview().catch(() => []);
  return [...new Set(overview.map((r) => r.car_class).filter(Boolean))];
}

/** Contexte d'une question de suivi : circuits nouvellement cités + classe inconnue éventuelle. */
export async function followUpGeneralContext(question: string, links?: LapLinks, sent?: Set<string>): Promise<string> {
  // Circuits déjà évoqués dans le fil (« un setup pour ça ») : lus avant que la question ne complète `sent`.
  const earlier = [...(sent ?? [])];
  const [summaries, classes, setup, cars, leaders] = await Promise.all([
    trackSummariesForQuestion(question, links, sent),
    dataClasses(),
    setupRequestText(question, earlier),
    communityCarsText(question),
    trackLeaderboardText(question, links),
  ]);
  return [nascarNote(question), unknownClassNote(question, classes), setup, cars, leaders, summaries].filter(Boolean).join("\n\n");
}

/** Question sur les voitures de la communauté (« les GT3 les plus utilisées par la communauté »). */
const COMMUNITY_WORD = /\b(communaut[ée]|community|comunidad|comunit[àa]|autres pilotes|other drivers|otros pilotos|andere fahrer|altri piloti)(?![\p{L}])/iu;
const CAR_WORD = /\b(voitures?|cars?|autos?|coches?|wagen|auto|gt\s?\d|gte|lmp\s?\d|hyper(?:car)?s?|innovative|nascars?|utilis|popul|used|rapides?|fastest|quick)/i;

export function isCommunityCarQuestion(question: string): boolean {
  return COMMUNITY_WORD.test(question) && CAR_WORD.test(question);
}

/**
 * Index des voitures d'une classe sur le serveur communautaire (pur, testable) :
 * fréquentation (pilotes cumulés sur les tracés) et rythme (% de la plus rapide).
 */
export function communityCarIndexText(idx: CommunityCarIndex, max = 12): string {
  const cars = idx.cars
    .map((c) => ({ ...c, drivers: c.cells.reduce((a, x) => a + (x?.drivers ?? 0), 0) }))
    .sort((a, b) => b.drivers - a.drivers)
    .slice(0, max);
  if (!cars.length) return "";
  const byPace = [...cars].sort((a, b) => a.avg_pct - b.avg_pct).map((c) => c.car_model);
  const lines = [
    `## Community car index — ${idx.car_class} (${idx.layouts.length} layouts; pace = median of all the car's drivers, % of the fastest car, 100 = fastest)`,
    "Most used first (driver entries summed over layouts):",
  ];
  for (const c of cars) {
    lines.push(
      `- ${c.car_model}: ${c.drivers} driver entries on ${c.tracks} layouts · pace ${c.avg_pct.toFixed(2)}% (worst layout ${c.worst_pct.toFixed(2)}%) · pace rank ${byPace.indexOf(c.car_model) + 1}/${cars.length}`,
    );
  }
  return lines.join("\n");
}

/** Index communautaire des voitures pour les classes citées (sinon celles du pilote, 2 au plus). */
export async function communityCarsText(rawQuestion: string): Promise<string> {
  const question = normalizeSpokenClasses(rawQuestion);
  if (!isCommunityCarQuestion(question)) return "";
  const mine = await dataClasses();
  const cited = [...new Set((question.match(CLASS_TOKEN) ?? []).map(classKey))];
  const classes = (cited.length ? mine.filter((c) => cited.includes(classKey(c))) : mine).slice(0, 2);
  // Classe citée sans record du pilote : on la demande telle quelle (GT3, LMP2…).
  if (!classes.length) {
    const name = (k: string) => (k === "hyper" ? "Hyper" : k === "innovative" ? "Innovative" : k.toUpperCase());
    classes.push(...cited.map(name).slice(0, 2));
  }
  const texts = await Promise.all(
    classes.map((cls) =>
      community
        .get<CommunityCarIndex>("cars", { class: cls })
        .then((idx) => (idx ? communityCarIndexText(idx) : ""))
        .catch(() => ""),
    ),
  );
  const out = texts.filter(Boolean);
  return out.length
    ? out.join("\n\n")
    : "## Community car index\nUnavailable: the community server did not answer for these classes.";
}

/** Demande de setup (« fais-moi un setup », « quels réglages »…). */
const SETUP_ASK = /\b(setups?|setup(?:u|em|ie|y|ów)|r[ée]glages?|config(?:uration)?s?|set-?up|ustawieni(?:a|e|ami|ach)|afstelling(?:en)?|instelling(?:en)?)\b|сетап|настройк/i;

export function isSetupQuestion(question: string): boolean {
  return SETUP_ASK.test(question);
}

/** Mots d'un nom de voiture reconnus dans une question (« bmw », « 296 », « oreca »). */
function carWords(car: string): string[] {
  return norm(car)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !["lmgt3", "lmh", "lmdh", "gt3", "gte", "lmp2", "evo", "the", "innovative", "nascar"].includes(w));
}

/** Le dossier circuit du jeu (« Spa », « Monza ») désigne-t-il ce circuit de la base ? */
function circuitMatches(circuit: string, track: string): boolean {
  const c = ` ${norm(circuit).replace(/[^a-z0-9]+/g, " ")} `;
  return (
    norm(circuit) === norm(track) ||
    mentionKeywords(track).some((k) => c.includes(` ${norm(k).replace(/[^a-z0-9]+/g, " ").trim()} `))
  );
}

/**
 * Setup de départ pour une demande de setup : voiture citée (ou seule voiture du
 * garage), circuit cité ou évoqué plus tôt. Sur le circuit : le setup au meilleur
 * tour lié, sinon le plus récent ; à défaut, le plus récent de la voiture ailleurs.
 * `car` seul (sans setup) si la voiture est connue mais sans setup. Pur, testable.
 */
export function pickBaseSetup(
  groups: SetupGroup[],
  question: string,
  tracks: string[],
): { car: string; circuit?: string; setup?: SetupSummary; sameTrack?: boolean } | null {
  const q = ` ${norm(question).replace(/[^a-z0-9]+/g, " ")} `;
  // « la nascar » = la Camaro (une voiture) ; « l'innovative » = la classe (sa voiture, si seule).
  const nascar = mentionsNascar(question);
  const innovative = /\binnovative\b/i.test(question);
  const named = groups.filter(
    (g) =>
      carWords(g.car).some((w) => q.includes(` ${w} `)) ||
      (nascar && isNascarCar(g.car)) ||
      (innovative && isInnovativeClass(g.car_class) && groups.filter((x) => isInnovativeClass(x.car_class)).length === 1),
  );
  const group = named[0] ?? (groups.length === 1 ? groups[0] : undefined);
  if (!group) return null;
  const all = group.tracks.flatMap((t) => t.setups.map((s) => ({ s, circuit: t.name })));
  if (!all.length) return { car: group.car };
  const onTrack = all.filter((x) => tracks.some((tr) => circuitMatches(x.circuit, tr)));
  if (onTrack.length) {
    const best = [...onTrack].sort(
      (a, b) =>
        (a.s.best_lap ?? Infinity) - (b.s.best_lap ?? Infinity) || b.s.updated_at.localeCompare(a.s.updated_at),
    )[0];
    return { car: group.car, circuit: best.circuit, setup: best.s, sameTrack: true };
  }
  const recent = [...all].sort((a, b) => b.s.updated_at.localeCompare(a.s.updated_at))[0];
  return { car: group.car, circuit: recent.circuit, setup: recent.s, sameTrack: false };
}

/**
 * Contexte d'une demande de setup : on part du setup du garage (valeurs lues dans le
 * .svm) ou, faute de setup, du setup par défaut du jeu, en écarts (crans, clics).
 * "" si la question ne demande pas de setup.
 */
export async function setupRequestText(question: string, earlierTracks: string[] = []): Promise<string> {
  if (!isSetupQuestion(question)) return "";
  const overview = await records.getOverview().catch(() => []);
  const named = tracksInQuestion(question, [...new Set(overview.map((r) => r.track))]);
  const tracks = named.length ? named : earlierTracks;
  const groups = await setups.list().catch(() => [] as SetupGroup[]);
  const base = pickBaseSetup(groups, question, tracks);
  const rules =
    "Never refuse for lack of a .svm file. Propose changes as deltas from this base (e.g. rear wing 7 → 6, front ARB −1 step), " +
    "each tied to the handling issue it addresses (sector, corner, balance), at most 6 changes, most important first.";
  // Conseils déjà donnés pour cette voiture et ce qu'en a fait le pilote (court, 5 lignes au plus).
  const follow = base?.car ? adviceFollowContext(await adviceFollowList().catch(() => []), base.car) : "";
  if (base?.setup) {
    const svm = await setups.getContent(base.setup.id).catch(() => null);
    if (svm) {
      const where = base.sameTrack ? "" : ` (saved for ${base.circuit}, not this track: adapt aero and ride height)`;
      return [
        `## Setup request — base: the driver's setup "${base.setup.name}" for ${base.car}${where}`,
        rules,
        buildSetupSummary(svm, `${base.setup.name} — ${base.circuit}`),
        follow,
      ]
        .filter(Boolean)
        .join("\n");
    }
  }
  const car = base?.car ?? "the car named in the question";
  return [
    `## Setup request — base: the game's default setup for ${car}`,
    `No saved setup for ${car} in the driver's garage, so its exact values are unknown.`,
    "Tell the driver to load the default setup in the garage first, then give relative changes from it (clicks / steps, direction), not absolute values.",
    rules,
    follow,
  ]
    .filter(Boolean)
    .join("\n");
}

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
  // « au Mans », « du Mans » : Le Mans.
  const q = ` ${norm(question).replace(/[^a-z0-9]+/g, " ")} `.replace(/ (?:au|du) mans /g, " le mans ");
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

/**
 * Mots qui désignent un circuit dans une réponse (drapeau) : mots-clés connus
 * (« Spa », « Le Mans »), mots distinctifs du nom (« Barcelona ») et le nom complet.
 */
/** Marques de voitures présentes dans des noms de circuit (« Enzo e Dino Ferrari ») : jamais un mot-clé seul. */
const CAR_BRANDS = new Set([
  "ferrari", "porsche", "mclaren", "lamborghini", "mercedes", "toyota", "peugeot", "cadillac", "alpine",
  "aston", "martin", "corvette", "lexus", "ford", "ginetta", "oreca", "ligier", "duqueine", "isotta",
  "glickenhaus", "vanwall", "genesis", "acura", "chevrolet", "michelin",
]);

export function mentionKeywords(track: string): string[] {
  const words = track.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 5 && !GENERIC.has(norm(w)) && !CAR_BRANDS.has(norm(w)));
  return [...new Set([track, ...trackKeywords(track), ...words].map((w) => w.toLowerCase()))];
}

/** Dernières séances, toutes confondues (date, type, circuit, voiture, meilleur tour, place). */
export function recentSessionsText(rows: SessionListRow[], links?: LapLinks): string {
  if (!rows.length) return "";
  const lines = [`## Latest sessions (all tracks, newest first, last ${rows.length})`];
  for (const r of rows) {
    const best = r.best_lap && r.best_lap > 0 ? formatTime(r.best_lap) : "no timed lap";
    if (links) addTrackMention(links, mentionKeywords(r.track), { track: r.track });
    if (links && r.best_lap && r.best_lap > 0) {
      addLapLink(links, r.best_lap, r.session_id, `${day(r.timestamp)} · ${r.track} · ${r.car}`);
    }
    lines.push(`${day(r.timestamp)} ${r.session_type} · ${r.track} · ${r.car} (${r.car_class}): ${best}${classPosText(r)}`);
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
    tracks.map(async (track) => {
      const [summary, comm] = await Promise.all([
        records
          .getTrackCarSummary(track)
          .then((rows) => {
            if (links) addTrackMention(links, mentionKeywords(track), { track });
            return trackCarSummaryText(rows, "", links).replace("on this track", `on ${track}`);
          })
          .catch(() => ""),
        communityForTrack(
          question,
          overview.filter((r) => r.track === track),
          links,
        ),
      ]);
      if (summary) sent?.add(track);
      return [summary, comm].filter(Boolean).join("\n\n");
    }),
  );
  return texts.filter(Boolean).join("\n\n");
}

/** Circuits joints au bilan complet (les plus roulés d'abord). */
const MAX_REPORT_TRACKS = 20;

/**
 * Bilan complet : bilan par voiture de **tous** les circuits roulés (les plus
 * fréquentés d'abord, `MAX_REPORT_TRACKS` au plus). `sent` est complété : une
 * question de suivi ne les renverra pas.
 */
export async function allTracksSummaryText(links?: LapLinks, sent?: Set<string>): Promise<string> {
  const overview = await records.getOverview().catch(() => []);
  const count = new Map<string, number>();
  for (const r of overview) count.set(r.track, (count.get(r.track) ?? 0) + r.sessions_count);
  const tracks = [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_REPORT_TRACKS)
    .map(([t]) => t)
    .filter((t) => !sent?.has(t));
  const texts = await Promise.all(
    tracks.map((track) =>
      records
        .getTrackCarSummary(track)
        .then((rows) => {
          sent?.add(track);
          if (links) addTrackMention(links, mentionKeywords(track), { track });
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
  /**
   * Ne pas joindre « base: le setup du pilote » : quand l'app fabrique elle-même le
   * setup complet (base neutre du jeu, décision du 2026-12-07), cette consigne
   * contredirait la doctrine et ferait proposer des crans issus du setup perso.
   */
  skipSetupRequest?: boolean;
}): Promise<string> {
  const { question, recurringText, links, sent, skipSetupRequest } = args;
  const [digest, recent, style, summaries, classes, setup, cars, leaders] = await Promise.all([
    buildRecordsDigest(),
    queries
      .getSessionsList({}, "Date", "desc", 1, RECENT)
      .then((p) => recentSessionsText(p.rows, links))
      .catch(() => ""),
    driverStyleContext().catch(() => ""),
    question ? trackSummariesForQuestion(question, links, sent) : Promise.resolve(""),
    dataClasses(),
    question && !skipSetupRequest ? setupRequestText(question) : Promise.resolve(""),
    question ? communityCarsText(question) : Promise.resolve(""),
    question ? trackLeaderboardText(question, links) : Promise.resolve(""),
  ]);
  const head = [
    "## Context: general question, outside any session",
    "No session, telemetry or live data is attached. Answer from the driver's local database below;",
    "if the question needs a specific session, say which one to open (Sessions page).",
    "A greeting or small talk is fine: answer in one friendly line and suggest a question about the driver's data.",
    classes.length ? `Classes in the driver's data: ${classes.join(", ")}.` : "",
    "If the question names a class, car or track you cannot find in this data, never substitute another one:",
    "say you don't recognise it and why, then suggest the closest options that exist. Never invent a figure.",
    "Other drivers' times are in the community leaderboard and OhneSpeed sections when attached; if they are missing,",
    "don't ask the driver to drive: suggest asking « qui est le plus rapide à <circuit> en <classe> ? » or opening the Classements page.",
    COACH_CHART_HINT,
  ]
    .filter(Boolean)
    .join("\n");
  const note = question ? [nascarNote(question), unknownClassNote(question, classes)].filter(Boolean).join("\n\n") : "";
  return [head, note, setup, cars, leaders, recurringText ?? "", style, summaries, recent, digest].filter(Boolean).join("\n\n");
}
