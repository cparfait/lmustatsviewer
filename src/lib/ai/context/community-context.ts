/**
 * Références de la base communautaire pour le Coach IA post-course (lecture publique ;
 * la requête n'envoie que circuit, tracé, classe et un temps au tour).
 *
 * Plutôt que le seul temps « alien », le coach reçoit une cible atteignable : le rang
 * du pilote sur le combo, puis les secteurs des pilotes JUSTE devant lui (le palier
 * au-dessus), les meilleurs secteurs de la communauté et la meilleure référence avec
 * la même voiture. Filtres du serveur par défaut (sec, aides « propres »).
 *
 * Le contexte du coach nomme aussi les premiers du combo (« Leaderboard top ») pour qu'il
 * sache répondre à « qui est premier ici ? » : uniquement les noms déjà publics du
 * classement ; un pilote qui partage sans nom reste « anonymous ».
 */

import { community } from "../../api";
import type { CommunityLeaderboard, CommunityPosition, SessionDetail } from "../../api";
import { formatTime, formatSectorSeconds } from "../../utils";
import { buildCommunityRaceText } from "./community-race";
import { addHrefLink, communityComboHref, type LapLinks } from "../lapLinks";

/** Premiers du combo nommés dans le contexte. */
const TOP_NAMED = 5;
/** Pilotes « juste devant » moyennés pour la cible de palier. */
const NEXT_STEP_DRIVERS = 5;

type Row = CommunityLeaderboard["rows"][number];

const signed = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(3)}s`;
const hasSectors = (r: Row) => r.s1 != null && r.s2 != null && r.s3 != null && r.s1 > 0 && r.s2 > 0 && r.s3 > 0;

/** Palier au-dessus : moyenne des pilotes juste devant (secteurs connus). */
export interface NextStep {
  drivers: number;
  lap: number;
  target: [number, number, number];
  /** Écarts du pilote par secteur (null si ses secteurs manquent). */
  gaps: [number, number, number] | null;
  /** Index (0–2) du secteur le plus coûteux. */
  worst: number | null;
}

/** Palier au-dessus d'un temps, d'après le classement (pur). null si personne devant. */
export function nextStepOf(best: number, mine: [number | null, number | null, number | null], rows: Row[]): NextStep | null {
  const ahead = rows
    .filter((r) => r.time < best && hasSectors(r))
    .sort((a, b) => b.time - a.time)
    .slice(0, NEXT_STEP_DRIVERS);
  if (!ahead.length) return null;
  const avg = (k: "s1" | "s2" | "s3") => ahead.reduce((a, r) => a + (r[k] as number), 0) / ahead.length;
  const target: [number, number, number] = [avg("s1"), avg("s2"), avg("s3")];
  const lap = ahead.reduce((a, r) => a + r.time, 0) / ahead.length;
  const mineOk = mine.every((v) => v != null && v > 0);
  const gaps = mineOk ? (target.map((t, i) => (mine[i] as number) - t) as [number, number, number]) : null;
  return { drivers: ahead.length, lap, target, gaps, worst: gaps ? gaps.indexOf(Math.max(...gaps)) : null };
}

/**
 * Texte de la section à partir des réponses du serveur (pur, testable). `mine` = secteurs
 * du meilleur tour du pilote ; `ownTag` exclut sa propre ligne du classement.
 */
export function summarizeCommunityReference(args: {
  best: number;
  mine: [number | null, number | null, number | null];
  car: string;
  pos: CommunityPosition;
  rows: Row[];
  ownTag?: string | null;
  /** Meilleurs secteurs de tous les pilotes (serveur), le pilote compris ; absent = lignes reçues. */
  bestSectors?: { s1: number | null; s2: number | null; s3: number | null } | null;
  /** Classement pluie (le titre disait « dry » dans tous les cas, A-15). */
  wet?: boolean;
}): string {
  const { best, mine, car, pos, ownTag } = args;
  const rows = args.rows.filter((r) => !ownTag || r.driver.tag !== ownTag);
  const lines: string[] = [];
  lines.push(
    `## Community reference (shared LMU Stats Viewer database — ${pos.drivers} drivers on this combo, ${args.wet ? "wet" : "dry"} & clean aids, game version ${pos.version})`,
  );
  lines.push(
    `Your best ${formatTime(best)} → leaderboard rank ${pos.rank}/${pos.drivers} (top ${pos.top_pct}%) · community best ${formatTime(best - pos.gap_best)} (gap ${signed(pos.gap_best)}) · to median ${signed(pos.gap_median)}`,
  );

  // Tête du classement, nommée (sa propre ligne comprise, marquée « you »).
  const top = [...args.rows].sort((a, b) => a.rank - b.rank).slice(0, TOP_NAMED);
  if (top.length > 0) {
    const who = (r: Row) => (ownTag && r.driver.tag === ownTag ? "you" : r.driver.name?.trim() || "anonymous");
    const isOwn = (r: Row) => !!ownTag && r.driver.tag === ownTag;
    const mineAll = mine.every((v) => v != null && v > 0);
    // Chaque ligne porte de quoi comparer : secteurs du pilote classé, puis l'écart du
    // pilote de l'app sur le tour et par secteur (« you +… » = il est plus lent de tant).
    const entry = (r: Row) => {
      let s = `${r.rank}. ${who(r)}, ${r.car_model}, ${formatTime(r.time)}`;
      if (hasSectors(r))
        s += ` (S1 ${formatSectorSeconds(r.s1)} / S2 ${formatSectorSeconds(r.s2)} / S3 ${formatSectorSeconds(r.s3)})`;
      if (!isOwn(r)) {
        s += `, you ${signed(best - r.time)}`;
        if (hasSectors(r) && mineAll)
          s += ` (${(["s1", "s2", "s3"] as const).map((k, i) => `S${i + 1} ${signed((mine[i] as number) - (r[k] as number))}`).join(" / ")})`;
      }
      return s;
    };
    lines.push(
      `Leaderboard top (this combo only; "anonymous" = shared without a name; when asked about one of these drivers, ` +
        `always give the driver's gap to them on the lap and per sector, and name the sector with the biggest gap):`,
    );
    for (const r of top) lines.push(`- ${entry(r)}`);
    // Sa propre place, toujours : sans elle, un petit modèle répond avec la position
    // d'arrivée de la course (« P10 ») au lieu du rang du classement (retour du
    // mainteneur, 2026-12-05 : 102e annoncé « P10 de la classe »).
    if (!top.some(isOwn)) {
      lines.push(
        `- ${pos.rank}. you, ${car}, ${formatTime(best)} — your place on this leaderboard is ${pos.rank} of ${pos.drivers}; ` +
          `"P…" in the session data is the race finishing position, a different thing: never mix them.`,
      );
    }
  }

  // Palier au-dessus : les pilotes les plus proches devant (secteurs connus).
  const step = nextStepOf(best, mine, rows);
  if (step) {
    const { drivers, lap, target, gaps, worst } = step;
    let line =
      `Next step (avg of the ${drivers} driver(s) just ahead of you, ${formatTime(lap)}): ` +
      `S1 ${formatSectorSeconds(target[0])} · S2 ${formatSectorSeconds(target[1])} · S3 ${formatSectorSeconds(target[2])}`;
    if (gaps && worst != null) {
      line += ` → your gaps ${gaps.map((g, i) => `S${i + 1} ${signed(g)}`).join(" · ")} (biggest: S${worst + 1})`;
    }
    lines.push(line);
  } else if (pos.rank === 1) {
    lines.push("You hold the community best on this combo: no driver ahead to compare with.");
  }

  // Meilleurs secteurs de la communauté : plafond, pas une cible immédiate. Le serveur les
  // calcule sur tous les pilotes, le pilote compris : un secteur qui est le sien est dit tel
  // quel (« yours »), jamais donné comme objectif (audit 2026-12-19, X-8).
  const bs = args.bestSectors;
  const keys = ["s1", "s2", "s3"] as const;
  if (bs && keys.every((k) => bs[k] != null && (bs[k] as number) > 0)) {
    const own = ownTag ? args.rows.find((r) => r.driver.tag === ownTag) : undefined;
    const yours = keys.map((k, i) => {
      const b = bs[k] as number;
      const m = mine[i];
      const o = own?.[k];
      return (m != null && m > 0 && m <= b + 0.0005) || (o != null && o > 0 && o <= b + 0.0005);
    });
    const part = (i: number) =>
      `S${i + 1} ${formatSectorSeconds(bs[keys[i]] as number)}${yours[i] ? " (yours: you hold this community best)" : ""}`;
    lines.push(
      `Community best sectors (all drivers, ceiling not a short-term target): ${part(0)} · ${part(1)} · ${part(2)} · ideal ${formatTime((bs.s1 as number) + (bs.s2 as number) + (bs.s3 as number))}`,
    );
    if (yours.some(Boolean)) {
      lines.push(
        `When a community best sector is yours, say so plainly ("you hold the community best in S${yours.findIndex(Boolean) + 1}") and never give it to the driver as a target to reach.`,
      );
    }
  } else if (rows.some(hasSectors)) {
    const withSec = rows.filter(hasSectors);
    const bestS = (["s1", "s2", "s3"] as const).map((k) => Math.min(...withSec.map((r) => r[k] as number)));
    lines.push(
      `Community best sectors (any driver, ceiling not a short-term target): S1 ${formatSectorSeconds(bestS[0])} · S2 ${formatSectorSeconds(bestS[1])} · S3 ${formatSectorSeconds(bestS[2])} · ideal ${formatTime(bestS[0] + bestS[1] + bestS[2])}`,
    );
  }

  // Même voiture : la référence la plus parlante (même BoP, mêmes points de freinage).
  const sameCar = rows.filter((r) => r.car_model === car).sort((a, b) => a.time - b.time)[0];
  if (sameCar && car) {
    lines.push(
      `Best with the same car (${car}): ${formatTime(sameCar.time)} (rank ${sameCar.rank})` +
        (hasSectors(sameCar)
          ? ` · S1 ${formatSectorSeconds(sameCar.s1)} · S2 ${formatSectorSeconds(sameCar.s2)} · S3 ${formatSectorSeconds(sameCar.s3)}`
          : ""),
    );
  }
  return lines.join("\n");
}

/** Références de la communauté après une séance : classement, puis conso, usure et arrêts. */
export async function buildCommunityReferenceText(detail: SessionDetail): Promise<string> {
  // Chacune sans l'autre si besoin : une course sans tour valide a quand même des arrêts.
  const parts = await Promise.all([lapReferenceText(detail), buildCommunityRaceText(detail)].map((p) => p.catch(() => "")));
  return parts.filter(Boolean).join("\n\n");
}

async function lapReferenceText(detail: SessionDetail): Promise<string> {
  const player = detail.results.find((r) => r.is_player);
  if (!player?.best_lap || player.best_lap <= 0 || !player.car_class) return "";
  return communityReferenceFor({
    track: detail.session.track,
    course: detail.session.track_course,
    carClass: player.car_class,
    best: player.best_lap,
    sectors: [player.best_lap_s1, player.best_lap_s2, player.best_lap_s3],
    car: player.unique_car_name || player.car_type,
    // Meilleur tour en pneus pluie : classement pluie, comme l'envoi à la communauté
    // (`community.rs`, gomme « wet »/« rain ») ; il était rangé contre le sec (audit I-10).
    wet: detail.laps.some(
      (l) =>
        l.driver_name === player.driver_name &&
        l.lap_time != null &&
        Math.abs(l.lap_time - player.best_lap!) < 0.0005 &&
        /wet|rain/i.test(`${l.fcompound} ${l.rcompound}`),
    ),
  });
}

/**
 * Référence communautaire d'un combo (circuit, tracé, classe) pour un meilleur tour
 * donné : utilisée après une séance et sur la page Coach (records). "" si indisponible.
 */
export async function communityReferenceFor(args: CommunityRefArgs): Promise<string> {
  return (await communityReferenceData(args))?.text ?? "";
}

export interface CommunityRefArgs {
  track: string;
  course: string;
  carClass: string;
  best: number;
  sectors: [number | null, number | null, number | null];
  car: string;
  /** Tour sous la pluie : classement pluie. */
  wet?: boolean;
  /** Rend cliquable le meilleur temps de la communauté (→ classement du combo). */
  links?: LapLinks;
}

/** Référence d'un combo : texte du contexte + chiffres (tableau « Comparer à la communauté »). */
export interface CommunityRefData {
  text: string;
  pos: CommunityPosition;
  step: NextStep | null;
  /** Lignes reçues du classement, et repère du pilote (sa ligne). */
  rows: Row[];
  ownTag: string | null;
}

/** Comme `communityReferenceFor`, avec les chiffres ; null si indisponible. */
export async function communityReferenceData(args: CommunityRefArgs): Promise<CommunityRefData | null> {
  const { best, sectors, car } = args;
  if (!best || best <= 0 || !args.carClass) return null;
  const q = { track: args.track, course: args.course, class: args.carClass, ...(args.wet ? { conditions: "wet" } : {}) };
  const pos = await community.get<CommunityPosition>("combos/position", { ...q, time: best });
  if (!pos || pos.drivers < 2) return null;
  if (args.links) {
    addHrefLink(
      args.links,
      best - pos.gap_best,
      communityComboHref(args.track, args.course, args.carClass),
      `Community best · ${args.track} · ${args.carClass}`,
    );
  }
  const top = await community.get<CommunityLeaderboard>("combos/leaderboard", { ...q, limit: 100, offset: 0 });
  let rows = top?.rows ?? [];
  // Rang au-delà de la 1ʳᵉ page : on ajoute la fenêtre autour du pilote.
  if (pos.rank > 95) {
    const near = await community
      .get<CommunityLeaderboard>("combos/leaderboard", { ...q, limit: 12, offset: Math.max(0, pos.rank - 8) })
      .catch(() => null);
    const seen = new Set(rows.map((r) => r.driver.tag));
    rows = [...rows, ...(near?.rows ?? []).filter((r) => !seen.has(r.driver.tag))];
  }
  const ownTag = await community
    .status()
    .then((s) => s.tag)
    .catch(() => null);
  const text = summarizeCommunityReference({
    best,
    mine: sectors,
    car,
    pos,
    rows,
    ownTag,
    bestSectors: top?.best_sectors ?? null,
    wet: args.wet,
  });
  const own = rows.filter((r) => !ownTag || r.driver.tag !== ownTag);
  return { text, pos, step: nextStepOf(best, sectors, own), rows, ownTag };
}
