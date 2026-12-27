/**
 * Contrat d'envoi app → serveur communautaire (COMMUNITY-SPEC.md §3).
 *
 * Partagé entre l'API (validation à la réception) et, au lot 2, l'app (construction
 * de l'envoi). Toute évolution incompatible = nouvelle valeur de `schema`.
 */
import { z } from "zod";

export const SESSION_SCHEMA_VERSION = 1;

/** Lot maximal par requête. */
export const MAX_BATCH = 50;

/** Temps au tour en secondes (bornes larges : du tracé court au Mans en LMP3). */
const lapTime = z.number().finite().gt(20).lt(1200);
const sector = z.number().finite().gt(0).lt(900).nullable();

/**
 * Texte venu d'un client, sans ce qui ne se voit pas : caractères de contrôle (un NUL fait
 * échouer Postgres et tout le lot avec lui, les autres sont interdits en XML) et caractères
 * invisibles (deux noms identiques à l'écran seraient deux noms différents).
 */
export function visibleText(s: string): string {
  return s.replace(/[\t-\r]/g, " ").replace(/[\p{Cc}\p{Cf}\u115f\u1160\u2800\u3164\uffa0]/gu, "");
}

export const text = (max: number) => z.string().transform(visibleText).pipe(z.string().trim().min(1).max(max));
/** Circuit ou tracé : remis d'aplomb AVANT le nettoyage, qui abîmerait un double UTF-8. */
export const placeText = (max: number) =>
  z.string().transform((s) => visibleText(fixDoubleUtf8(s))).pipe(z.string().trim().min(1).max(max));
/** Texte du jeu qui peut être vide (aides, gomme). */
const looseText = (max: number) => z.string().transform(visibleText).pipe(z.string().max(max));

/** Jour AAAA-MM-JJ qui existe vraiment (« 2026-02-31 » ferait échouer tout le lot en base). */
const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const t = Date.parse(`${d}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
  }, "no_such_day");

export const AidsSchema = z
  .object({
    /** Chaîne brute du XML (`control_aids`), ex. « PlayerControl,TC=2,Clutch,AutoBlip ». */
    raw: looseText(200),
    tc: z.number().int().min(0).max(20).nullable(),
    brake_help: z.boolean(),
    steer_help: z.boolean(),
    auto_shift: z.boolean(),
  })
  .strict();

export const BestLapSchema = z
  .object({
    time: lapTime,
    s1: sector,
    s2: sector,
    s3: sector,
    lap_num: z.number().int().min(0).max(10000),
    top_speed: z.number().finite().min(0).max(500).nullable(),
    fuel: z.number().finite().min(0).max(1000).nullable(),
    compound_f: looseText(40).nullable(),
    compound_r: looseText(40).nullable(),
  })
  .strict();

/**
 * Données de course d'une séance (D-93), calculées chez le joueur à partir du fichier de
 * résultats du jeu : jamais de télémétrie brute. Facultatives : une ancienne app n'en
 * envoie pas, une séance de qualification non plus.
 */
export const RaceDataSchema = z
  .object({
    /** Perte de chaque arrêt (s) : arrêts dos à dos = une seule valeur. Service compris. */
    stops: z.array(z.number().finite().min(8).max(120)).max(12),
    /** Carburant par tour propre, en fraction du réservoir (médiane), au multiplicateur de la séance. */
    fuel_per_lap: z.number().finite().gt(0).lt(0.5).nullable(),
    /** Usure par tour propre du pneu le plus sollicité, en % (médiane), au multiplicateur de la séance. */
    wear_per_lap: z.number().finite().gt(0).lt(20).nullable(),
    fuel_mult: z.number().finite().min(0).max(10).nullable(),
    tire_mult: z.number().finite().min(0).max(10).nullable(),
    /** Tours propres qui ont servi aux médianes. */
    green_laps: z.number().int().min(0).max(10000),
    /** Gomme des tours propres (la plus roulée). */
    compound: looseText(40).nullable(),
  })
  .strict();

export type RaceData = z.infer<typeof RaceDataSchema>;

/** Zone de freinage : [début m, vitesse km/h, vitesse mini km/h, relâchement m]. */
const BrakeZoneSchema = z
  .tuple([
    z.number().finite().min(0).max(30_000),
    z.number().finite().min(20).max(450),
    z.number().finite().min(0).max(450),
    z.number().finite().min(0).max(30_000),
  ])
  .refine(([from, vIn, vMin, to]) => to >= from && vIn > vMin, "zone");

/** Freinages du meilleur tour (D-96) : jamais la télémétrie, 25 zones au plus. */
export const BrakeLapSchema = z
  .object({
    lap_s: z.number().finite().min(20).max(1800),
    lap_m: z.number().finite().min(1000).max(30_000),
    /** Repère : [distance m, x, z] d'une position relevée vers 500 m. */
    mark: z.tuple([z.number().finite().min(400).max(700), z.number().finite().min(-50_000).max(50_000), z.number().finite().min(-50_000).max(50_000)]),
    zones: z.array(BrakeZoneSchema).min(1).max(25),
  })
  .strict()
  .refine((b) => b.zones.every((z, i) => z[3] <= b.lap_m * 1.02 && (i === 0 || z[0] >= b.zones[i - 1][3])), "order");
export type BrakeLap = z.infer<typeof BrakeLapSchema>;

/**
 * Mesures faites en direct par l'app, absentes des fichiers de résultats (D-93) : une
 * ligne par voiture, tracé et version du jeu, la dernière mesure remplace la précédente.
 */
export const LiveMeasureSchema = z
  .object({
    game_version: z.string().regex(/^\d{1,2}\.\d{1,4}$/),
    measured_on: isoDay,
    track_course: placeText(120),
    car_class: text(32),
    car_model: text(120),
    /** Temps perdu dans la voie des stands, sans le temps à l'arrêt (s). */
    lane_s: z.number().finite().min(3).max(90).nullable(),
    /** Coût de chauffe des pneus neufs après un arrêt, dans la classe (s). */
    warmup_s: z.number().finite().gt(0).max(60).nullable(),
    /** Énergie virtuelle par tour (fraction), ramenée en x1. */
    energy_per_lap: z.number().finite().gt(0).lt(1).nullable(),
    /** Absent des versions de l'app d'avant D-96. */
    brakes: BrakeLapSchema.nullish(),
  })
  .strict()
  .refine((m) => m.brakes != null || m.lane_s != null || m.warmup_s != null || m.energy_per_lap != null, "empty");

export type LiveMeasure = z.infer<typeof LiveMeasureSchema>;

/** Chaque élément est validé à part : une mesure fausse n'empêche pas les autres. */
export const MeasureBatchSchema = z.object({ measures: z.array(z.unknown()).min(1).max(MAX_BATCH) }).strict();

export const SessionSummarySchema = z
  .object({
    schema: z.literal(SESSION_SCHEMA_VERSION),
    /** sha256(install_id + nom du fichier XML), en hexadécimal : clé d'idempotence. */
    session_key: z.string().regex(/^[0-9a-f]{64}$/),
    app_version: z.string().max(32).regex(/^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/),
    /** Version du jeu telle qu'écrite dans le XML, ex. « 1.4200 ». */
    game_version: z.string().regex(/^\d{1,2}\.\d{1,4}$/),
    /** Jour de la session (pas l'heure), AAAA-MM-JJ. */
    played_on: isoDay,
    session_type: text(32),
    setting: text(32),
    track: placeText(120),
    track_course: placeText(120),
    car_class: text(32),
    car_model: text(120),
    /** Nom de pilote tel qu'écrit par le jeu dans le XML (jamais un champ libre). */
    driver_name: text(64),
    aids: AidsSchema,
    best_lap: BestLapSchema,
    best_sectors: z.object({ s1: sector, s2: sector, s3: sector }).strict(),
    valid_laps: z.number().int().min(1).max(10000),
    median_lap: lapTime.nullable(),
    wet: z.boolean(),
    has_telemetry: z.boolean(),
    race: RaceDataSchema.optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const { time, s1, s2, s3 } = s.best_lap;
    if (s1 != null && s2 != null && s3 != null && Math.abs(s1 + s2 + s3 - time) > 0.05) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "sectors_mismatch", path: ["best_lap"] });
    }
    if (s.median_lap != null && s.median_lap + 0.0005 < time) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "median_faster_than_best", path: ["median_lap"] });
    }
  });

export type SessionSummary = z.infer<typeof SessionSummarySchema>;

/** Enveloppe d'un envoi : chaque élément est validé individuellement (rejets détaillés). */
export const SessionBatchSchema = z
  .object({ sessions: z.array(z.unknown()).min(1).max(MAX_BATCH) })
  .strict();

/** « 1.4200 » → « 1.42 » : la BoP change par version majeure.mineure. */
export function gameMinor(version: string): string {
  const [major, frac = ""] = version.split(".");
  return `${Number(major)}.${frac.padEnd(2, "0").slice(0, 2)}`;
}

/**
 * Nom de circuit écrit en double UTF-8 par d'anciens fichiers du jeu (« AutÃ³dromo » pour
 * « Autódromo ») : remis d'aplomb. Un nom correct ressort tel quel.
 */
export function fixDoubleUtf8(s: string): string {
  // eslint-disable-next-line no-control-regex
  if (!/[\u0080-\u00ff]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
  } catch {
    return s;
  }
}

/** Forme normalisée d'un nom de pilote (réservation de nom, homonymes). */
export function normalizeName(name: string): string {
  return visibleText(name).normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
