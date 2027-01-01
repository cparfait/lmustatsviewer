/**
 * Questions sur la communauté posées à la radio (« je suis combien dans la communauté ? »,
 * « qui est premier de la communauté ici ? »), D-139. Le routeur y lisait la place en course.
 *
 * Mêmes données que le Coach écrit (`community-context.ts`) : classement public du combo, au
 * sec. Le serveur ne reçoit que circuit, tracé, classe et un temps au tour. Un pilote qui
 * partage sans nom reste « anonymous ».
 */

import { community, records } from "../../api";
import type { CommunityDetail, CommunityLeaderboard, LiveData, RecordOverviewRow } from "../../api";
import { liveClassToDb, matchCombo, type ComboRef } from "../../briefing";
import { radioClass } from "../../engineer/text";
import { spokenTrack } from "../../engineer/trackRecall";
import { formatTime } from "../../utils";
import { communityReferenceData } from "./community-context";
import { leaderboardCombos, tracksInQuestion } from "./general-context";

/** Phrase normalisée (`normalize`), neuf langues. « Classement général » est celui de la course. */
const ASKS =
  / (?:communaut\w*|communit\w*|comunid\w*|comunit\w*|gemeinschaft|gemeenschap|spolecznos\w*|soobsch?estv\w*|leaderboards?|classement (?:mondial|en ligne|du site|de l appli\w*)|clasificacion (?:mundial|en linea)|classifica (?:mondiale|online)|classificacao (?:mundial|online)|weltrangliste|wereldranglijst|swiatow\w* ranking\w*|mirov\w* reyting\w*) /;

export function isCommunityQuestion(norm: string): boolean {
  return ASKS.test(` ${norm.trim()} `);
}

export interface VoiceCommunity {
  /** Bloc joint à l'IA. */
  text: string;
  drivers: number;
  /** Meilleur temps de la communauté (s). */
  best: number;
  /** Rang du meilleur tour du pilote ; null : aucun temps à lui ici. */
  rank: number | null;
  /** Son écart au meilleur temps (s). */
  gap: number | null;
  /** Premier du classement ; `name` null : il partage sans nom. */
  leader: { name: string | null; car: string; time: number } | null;
  /** Voitures, de la plus rapide à la moins rapide. */
  cars: { model: string; best: number; drivers: number }[];
  /** Autre circuit ou autre classe que ceux de la séance, à nommer ; null : ici, dans sa classe. */
  elsewhere: { track: string; cls: string } | null;
  /** Secteur (1 à 3) où il perd le plus face aux pilotes juste devant, et combien (s). */
  lose: { sector: number; d: number } | null;
}

/** Ce que la question demande, quand l'app a la réponse exacte ; null : à l'IA. */
export type CommunityAspect = "rank" | "best" | "leader" | "car" | "count" | "lose";

const OPEN = / (?:pourquoi|comment|conseil\w*|why|how (?:do|can|to|should)|advice|por que|como|warum|wieso|wie (?:kann|komme|werde)|perche|come|waarom|hoe (?:kan|kom|word)|dlaczego|pochemu|kak (?:mne|stat)|jak (?:moge|mam)) /;
/** « Comment je me situe ? » : le rang, malgré le « comment ». */
const SITUATE = / (?:me (?:situe|place|classe)|how do i (?:compare|rank|stack)|como (?:voy|estoy|vou|estou)|wie (?:stehe|liege) ich|come sono messo|hoe sta ik|jak wypadam) /;
const WHO = / (?:qui|who|whos|quien|wer|chi|quem|wie|kto) /;
const FIRST = / (?:premiere?|en tete|plus rapide|meilleure?|record|first|fastest|quickest|best|leads?|leading|on top|primer[oa]?|lider\w*|mas rapid[oa]|mejor|erste\w*|schnellste\w*|beste\w*|vorn|fuhrt|prim[oa]|piu veloce|miglior\w*|primeir[oa]|mais rapid[oa]|melhor|eerste|snelste|pierwszy|najszybsz\w*|najlepsz\w*|prowadzi|pervy\w*|bystree|samy\w*|luchshi\w*) /;
const CAR = / (?:(?:quelle|which|what|what s the|que|cual|welche\w*|quale|che|qual|welke|jaki\w*|ktor\w*|kakaya) (?:\w+ ){0,3}|(?:meilleure|best|fastest|mejor|beste|schnellste\w*|miglior\w*|melhor|snelste|najszybsz\w*|luchshaya) )(?:voiture|car|coche|auto|macchina|vettura|carro|wagen|samochod\w*|mashin\w*) /;
const COUNT = / (?:combien (?:de|d|y a|on est|sommes)|how many|cuant[oa]s|wie viele|quant[ie]|quantos|hoeveel|ilu|ile|skolko) /;
const LOSE = / (?:perds?|perd|los(?:e|ing)|pierd\w*|verlier\w*|perdo|perco|perdendo|verlies|trac[ei]\w*|teryayu) /;
const BEST = / (?:meilleur (?:temps|tour|chrono)|temps de reference|record|best (?:lap|time)|fastest (?:lap|time)|(?:lap )?record|mejor (?:tiempo|vuelta)|bestzeit|beste (?:zeit|runde|tijd|ronde)|rekord\w*|miglior (?:tempo|giro)|melhor (?:tempo|volta)|najlepszy czas|najlepsze okrazenie|luchshe\w* (?:vremya|krug)) /;
const MINE = / (?:mon|ma|mes|my|mi|mein\w*|mio|mia|meu|minha|mijn|moj\w*|moi|moe|moy) /;
const RANK = / (?:(?:suis|je) (?:combien|ou|quantieme)|place|position|class[ei]\w*|rang|rank\w*|where (?:am|do) i|leaderboard|puesto|posicion|donde estoy|clasificacion|platz|steh\w*|posizione|posto|classifica|dove sono|posicao|lugar|classificacao|onde estou|plaats|plek|sta ik|miejsce|pozycj\w*|mesto) /;

export function communityAspect(norm: string): CommunityAspect | null {
  const q = ` ${norm.trim()} `;
  if (SITUATE.test(q)) return "rank";
  if (OPEN.test(q)) return null;
  if (CAR.test(q)) return "car";
  if (WHO.test(q) && FIRST.test(q)) return "leader";
  if (COUNT.test(q)) return "count";
  if (LOSE.test(q)) return "lose";
  if (BEST.test(q) && !MINE.test(q)) return "best";
  return RANK.test(q) ? "rank" : null;
}

/**
 * Bloc joint à l'IA : une ligne par fait, sans le « tour idéal » de tous les pilotes (un petit
 * modèle le donnait pour le meilleur temps) ni les consignes du Coach écrit.
 */
export function voiceCommunityText(c: Omit<VoiceCommunity, "text">, title: string, rows: CommunityLeaderboard["rows"], ownTag: string | null = null): string {
  const lines = [`## Community — ${title} · dry, one best lap per driver`];
  lines.push(
    c.rank != null
      ? `The driver's place in the community: rank ${c.rank} of ${c.drivers}, ${(c.gap ?? 0).toFixed(3)} s off the community best lap.`
      : `${c.drivers} drivers. The driver has no lap on this leaderboard: no rank here.`,
  );
  lines.push(`Community best lap: ${formatTime(c.best)}.`);
  for (const r of rows.slice(0, TOP)) {
    lines.push(`- ${r.rank}. ${ownTag && r.driver.tag === ownTag ? "the driver" : r.driver.name?.trim() || "anonymous"}, car ${r.car_model}, ${formatTime(r.time)}`);
  }
  if (c.lose) lines.push(`Against the drivers just ahead, the driver loses most in sector ${c.lose.sector}: ${c.lose.d.toFixed(3)} s.`);
  if (c.cars.length) lines.push(`Fastest cars, in order: ${c.cars.map((x) => `${x.model} ${formatTime(x.best)} (${x.drivers} drivers)`).join(" · ")}`);
  return lines.join("\n");
}

const KEEP_MS = 120_000;
const CARS = 6;
const TOP = 5;
const kept = new Map<string, { at: number; value: VoiceCommunity }>();

/** Combo visé : circuit et classe cités dans la question, sinon ceux de la séance. */
export function askedCombo(question: string, combos: ComboRef[], liveTrack: string, liveClass: string): ComboRef | null {
  const here = matchCombo(combos, liveTrack, liveClass);
  const cited = tracksInQuestion(question, [...new Set(combos.map((c) => c.track))])[0];
  const track = cited ?? here?.track;
  if (!track) return null;
  const mine = liveClassToDb(liveClass);
  const own = (c: ComboRef) => (mine.includes(c.car_class) ? 0 : 1);
  // Sur le circuit du moment, seulement le tracé en cours.
  const pool = combos
    .filter((c) => c.track === track && (track !== here?.track || c.track_course === here.track_course))
    .sort((a, b) => own(a) - own(b));
  return leaderboardCombos(question, pool, track)[0] ?? null;
}

/** Classement du combo visé, ou null (combo inconnu, personne). Un échec réseau rejette. */
export async function loadVoiceCommunity(question: string, data: LiveData | null, now = Date.now()): Promise<VoiceCommunity | null> {
  const me = data?.standings.find((s) => s.is_player);
  const track = data?.session?.track ?? "";
  const list = await community.get<{ combos: ComboRef[] }>("combos");
  const c = askedCombo(question, list?.combos ?? [], track, me?.vehicle_class ?? "");
  if (!c) return null;
  const here = matchCombo([c], track, me?.vehicle_class ?? "") === c;
  // Piste mouillée : ce tour ne se compare pas au classement du sec.
  const wet = (data?.weather?.path_wetness_max ?? 0) > 0.05;
  const liveBest = here && !wet && me && me.best_lap_time > 0 ? me.best_lap_time : 0;
  const key = `${c.track}|${c.track_course}|${c.car_class}|${liveBest}`;
  const old = kept.get(key);
  if (old && now - old.at < KEEP_MS) return old.value;

  const q = { track: c.track, course: c.track_course, class: c.car_class };
  const [rows, detail] = await Promise.all([
    records.getOverview().catch(() => [] as RecordOverviewRow[]),
    community.get<CommunityDetail>("combos/detail", { ...q, conditions: "dry" }),
  ]);
  const best = Number(detail?.best?.time);
  if (!detail || !(best > 0)) return null;
  const record = (rows ?? [])
    .filter((r) => r.track === c.track && r.track_course === c.track_course && r.car_class === c.car_class && r.best_lap > 0)
    .sort((a, b) => a.best_lap - b.best_lap)[0];
  // Tour de la séance meilleur que le record enregistré : c'est lui qui compte.
  const fresher = liveBest > 0 && (!record || liveBest < record.best_lap);
  const mine = fresher ? liveBest : (record?.best_lap ?? 0);
  const ref = mine
    ? await communityReferenceData({
        ...q,
        carClass: c.car_class,
        best: mine,
        sectors: fresher || !record ? [null, null, null] : [record.best_lap_s1, record.best_lap_s2, record.best_lap_s3],
        car: fresher || !record ? (me?.vehicle_name ?? "") : record.car,
      })
    : null;
  // Un temps à lui mais pas de rang reçu : seul classé, sinon on ne sait pas (jamais « aucun temps »).
  const alone = !!mine && !ref && mine <= best + 0.0005;
  if (mine && !ref && !alone) return null;
  const top = ref
    ? ref.rows
    : ((await community.get<CommunityLeaderboard>("combos/leaderboard", { ...q, limit: TOP, offset: 0 }).catch(() => null))?.rows ?? []);
  const ranked = [...top].sort((a, b) => a.rank - b.rank);
  const first = ranked[0];
  const step = ref?.step;
  const d = step?.gaps && step.worst != null ? step.gaps[step.worst] : 0;
  const facts: Omit<VoiceCommunity, "text"> = {
    drivers: ref?.pos.drivers ?? detail.drivers,
    best,
    rank: ref?.pos.rank ?? (alone ? 1 : null),
    gap: ref ? Math.max(0, ref.pos.gap_best) : alone ? 0 : null,
    leader: first ? { name: first.driver.name?.trim() || null, car: first.car_model, time: first.time } : null,
    cars: [...(detail.by_car ?? [])]
      .sort((a, b) => a.best - b.best)
      .slice(0, CARS)
      .map((x) => ({ model: x.car_model, best: x.best, drivers: x.drivers })),
    elsewhere: here ? null : { track: spokenTrack(c.track), cls: radioClass(c.car_class) },
    lose: step?.worst != null && d >= 0.05 ? { sector: step.worst + 1, d } : null,
  };
  const text = voiceCommunityText(facts, `${c.track} (${c.track_course}) · ${c.car_class}`, ranked, ref?.ownTag);
  const value: VoiceCommunity = { ...facts, text };
  kept.set(key, { at: now, value });
  return value;
}

/** Réponse dite par l'app, chiffres exacts. Sans sujet reconnu : rang, meilleur temps, écart. */
export function communityAnswer(
  c: VoiceCommunity | null,
  say: (key: string, vars?: Record<string, string | number>) => string,
  lap: (s: number) => string,
  aspect: CommunityAspect | null = null,
): string {
  if (!c) return say("live.spCommunityNone");
  if (aspect === "count") return say("live.spCommunityCount", { drivers: c.drivers });
  if (aspect === "leader" && c.leader && c.rank !== 1) {
    const v = { time: lap(c.leader.time), car: c.leader.car };
    return c.leader.name ? say("live.spCommunityLeader", { ...v, name: c.leader.name }) : say("live.spCommunityLeaderAnon", v);
  }
  if (aspect === "car" && c.cars.length) {
    const out = [say("live.spCommunityCar", { car: c.cars[0].model, time: lap(c.cars[0].best) })];
    if (c.cars[1]) out.push(say("live.spCommunityCarNext", { car: c.cars[1].model, d: (c.cars[1].best - c.cars[0].best).toFixed(1) }));
    return out.join(" ");
  }
  if (aspect === "lose" && c.lose) return say("live.spCommunityLose", { s: c.lose.sector, d: c.lose.d.toFixed(1) });
  const out: string[] = [];
  if (c.rank != null && aspect !== "best") out.push(say("live.spCommunityRank", { rank: c.rank, drivers: c.drivers }));
  if (c.rank == null && aspect !== "best") out.push(say("live.spCommunityNoRank"));
  if (c.rank === 1 && !c.elsewhere) out.push(say("live.vArrivalCommunityTop"));
  else {
    out.push(
      c.elsewhere
        ? say("live.spCommunityBest", { ...c.elsewhere, time: lap(c.best) })
        : say("live.vArrivalCommunity", { time: lap(c.best) }),
    );
    if (c.gap != null && c.gap >= 0.05) out.push(say("live.vArrivalCommunityGap", { d: c.gap.toFixed(1) }));
  }
  return out.join(" ");
}

/** L'app a-t-elle la réponse exacte à ce sujet ? */
export function communityKnows(c: VoiceCommunity, aspect: CommunityAspect | null): boolean {
  if (aspect === "lose") return !!c.lose;
  if (aspect === "car") return c.cars.length > 0;
  if (aspect === "leader") return !!c.leader;
  return aspect != null;
}
