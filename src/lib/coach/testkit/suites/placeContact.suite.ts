/**
 * Place gagnée (pourquoi), verdict après un contact, et questions du pilote : tour valide,
 * limites de piste, vitesse de pointe, record, écart et secteurs face à une voiture citée.
 */
import { section, eq, ok } from "../assert";
import type { LiveData, LiveStanding } from "@/lib/api";
import { PlaceReasonTracker } from "@/lib/engineer/placeReason";
import { ContactVerdict, type DamageState } from "@/lib/engineer/contactVerdict";
import { TopSpeed } from "@/lib/engineer/topSpeed";
import { route } from "@/lib/engineer/router";
import { answerIntent } from "@/lib/engineer/answers";
import { engineer } from "@/lib/engineer/state";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";

const t = ((k: string, v?: Record<string, unknown>) =>
  v && Object.keys(v).length ? `${k}(${Object.entries(v).map(([a, b]) => `${a}=${b}`).join(",")})` : k) as never;

const car = (o: Partial<LiveStanding>): LiveStanding =>
  ({ position: 1, class_position: 1, driver: "X", vehicle_name: "", vehicle_class: "GT3", is_player: false, in_pits: false, finish_status: 0, lap_dist: 0, total_laps: 5,
    last_lap_time: 100, best_lap_time: 100, time_behind_leader: 0, laps_behind_leader: 0, last_s1: 30, last_s2: 30, last_s3: 40, num_pitstops: 0, num_penalties: 0, ...o }) as LiveStanding;

/** Martin devant, puis derrière. `patch` : son état pendant le passage ; `v` : sa vitesse (m/s). */
function swap(patch: Partial<LiveStanding>, v = 50): ReturnType<PlaceReasonTracker["take"]> {
  const w = new PlaceReasonTracker();
  for (let s = 0; s <= 10; s++) {
    const passed = s >= 8;
    w.update(s, [
      car({ id: 1, driver: "Moi", is_player: true, class_position: passed ? 1 : 2, lap_dist: 1000 + 50 * s }),
      car({ id: 2, driver: "Martin", class_position: passed ? 2 : 1, lap_dist: 1030 + v * s, ...(s >= 6 ? patch : {}) }),
    ], "GT3", 50, 7000);
  }
  return w.take(1);
}

function places(): void {
  section("place gagnée — pourquoi");
  eq(swap({})?.reason, "pass", "voiture passée en piste : dépassement");
  eq(swap({})?.driver, "Martin", "pilote passé");
  eq(swap({ in_pits: true })?.reason, "pit", "rival au stand : pas un dépassement");
  eq(swap({ pit_state: 1 })?.reason, "pass", "simple demande d'arrêt : toujours un dépassement");
  eq(swap({ finish_status: 2 })?.reason, "out", "abandon");
  eq(swap({ finish_status: 2 })?.retired, true, "abandon déjà annoncé par le suivi des abandons");
  eq(swap({}, 10)?.reason, "slow", "voiture très ralentie");
  eq(swap({}, 35)?.reason, "pass", "voiture un peu plus lente : dépassement");

  const w = new PlaceReasonTracker();
  const at = (s: number, me: number, a: number, b: number | null, pitA = false) =>
    w.update(s, [
      car({ id: 1, is_player: true, class_position: me, lap_dist: 50 * s }),
      car({ id: 2, driver: "A", class_position: a, lap_dist: 50 * s, in_pits: pitA }),
      ...(b == null ? [] : [car({ id: 3, driver: "B", class_position: b, lap_dist: 50 * s })]),
    ], "GT3", 50, 7000);
  at(0, 3, 1, 2); at(1, 1, 2, 3, true);
  eq(w.take(2), null, "un arrêt et un dépassement mêlés : phrase neutre");
  at(2, 3, 1, 2); at(3, 2, 1, 3); at(4, 3, 1, 2);
  eq(w.take(1), null, "repassé aussitôt : rien");
  at(5, 2, 1, 3);
  eq(w.take(2), null, "compte de places différent : phrase neutre");
  at(6, 3, 1, 2); at(7, 2, 1, null);
  const gone = w.take(1);
  eq([gone?.reason, gone?.driver, gone?.retired], ["out", null, false], "voiture partie du serveur");
  at(8, 2, 1, null); at(9, 1, 2, null); w.clear();
  eq(w.take(1), null, "nouvelle base (stands) : passages oubliés");
}

const clean: DamageState = { dent: 0, suspension: [], aero: 0, wheels: 0, ageS: 1 };

/** Contact à 10 s ; `after` : état dès 11 s. Rend le premier verdict et son instant. */
function hit(after: Partial<DamageState>, before: Partial<DamageState> = {}, o: { alert?: boolean; pitAt?: number; note?: boolean } = {}) {
  const w = new ContactVerdict();
  for (let s = 0; s <= 40; s++) {
    if (s === 10 && o.note !== false) w.note(s);
    const v = w.update(s, { ...clean, ...before, ...(s >= 11 ? after : {}) }, o.pitAt != null && s >= o.pitAt);
    if (s === 11 && o.alert) w.noteAlert();
    if (v) return `${v}@${s}`;
  }
  return null;
}

function contacts(): void {
  section("contact — verdict spontané");
  eq(hit({}), "none@15", "rien de cassé, 5 s après");
  eq(hit({ dent: 6.25 }), "light@15", "carrosserie marquée : dégâts légers");
  eq(hit({ aero: 0.05 }), "light@15", "aéro touchée à 5 % : dégâts légers");
  eq(hit({ suspension: [1] }), "heavy@15", "suspension : sérieux");
  eq(hit({ suspension: [1] }, {}, { alert: true }), null, "déjà annoncé : pas de doublon");
  eq(hit({}, { dent: 6.25 }), "noMore@15", "voiture déjà abîmée : rien de plus, pas « rien de cassé »");
  eq(hit({ suspension: null, aero: null, ageS: null }), null, "jeu muet : on ne dit pas « rien de cassé »");
  eq(hit({ ageS: 20 }), null, "donnée d'avant le contact : rien");
  eq(hit({}, { suspension: null, aero: null }), null, "état d'avant inconnu : rien");
  eq(hit({}, {}, { pitAt: 12 }), null, "rentré au stand : rien");
  eq(hit({ dent: 6.25 }, {}, { note: false }), "light@16", "mur sans ligne du jeu : vu par la carrosserie");
  eq(hit({}, {}, { note: false }), null, "sans contact : rien");

  const w = new ContactVerdict();
  const said: string[] = [];
  for (let s = 0; s <= 60; s++) {
    if (s === 5 || s === 8 || s === 20) w.note(s);
    const v = w.update(s, clean, false);
    if (v) said.push(`${v}@${s}`);
  }
  eq(said, ["none@13"], "touchettes à la suite : un seul verdict, puis silence");
}

const Q: Record<string, Record<string, string[]>> = {
  fr: {
    lapValid: ["Mon tour est valide ?", "est-ce que mon tour compte", "il est annulé mon tour ?"],
    trackLimits: ["j'en suis où des limites de piste ?", "combien de limites de piste", "combien d'avertissements"],
    topSpeed: ["ma vitesse max ?", "vitesse de pointe"],
    trackRecord: ["c'est quoi mon record ?", "mon record ici", "mon meilleur temps ici"],
    sectorsVs: ["où je perds sur Verstappen", "où je perds face au leader", "compare mes secteurs"],
    positionOf: ["écart avec P3", "l'écart avec le 3e", "combien avec P5 ?"],
    whereLose: ["où je perds du temps"], gap: ["quel écart"], pace: ["mon meilleur tour"], sessionBest: ["record de la session"], penaltyStatus: ["est-ce que j'ai une pénalité"],
  },
  en: {
    lapValid: ["is my lap valid?", "does this lap count"], trackLimits: ["how many track limits do I have"], topSpeed: ["what's my top speed"],
    trackRecord: ["what's my record here"], sectorsVs: ["where am I losing to Verstappen"], positionOf: ["gap to P3", "gap to third"], whereLose: ["where am I losing time"],
  },
  es: { lapValid: ["¿mi vuelta es válida?"], trackLimits: ["¿cuántos límites de pista llevo?"], topSpeed: ["velocidad máxima"], trackRecord: ["¿cuál es mi récord aquí?"], sectorsVs: ["dónde pierdo con Verstappen"], positionOf: ["distancia con P3"] },
  de: { lapValid: ["Ist meine Runde gültig?"], trackLimits: ["wie viele Track Limits habe ich"], topSpeed: ["Höchstgeschwindigkeit"], trackRecord: ["mein Rekord hier"], sectorsVs: ["wo verliere ich gegen Verstappen"], positionOf: ["Abstand zu P3"] },
  it: { lapValid: ["il mio giro è valido?"], trackLimits: ["quanti track limits"], topSpeed: ["velocità massima"], trackRecord: ["il mio record qui"], sectorsVs: ["dove perdo da Verstappen"], positionOf: ["distacco da P3"] },
  pt: { lapValid: ["minha volta é válida?"], trackLimits: ["quantos limites de pista"], topSpeed: ["velocidade máxima"], trackRecord: ["meu recorde aqui"], sectorsVs: ["onde perco para o Verstappen"], positionOf: ["diferença para o P3"] },
};

function questions(): void {
  section("questions du pilote — tour, limites, vitesse, record, rival");
  for (const [l, m] of Object.entries(Q)) for (const [id, qs] of Object.entries(m)) for (const q of qs) eq(route(q, l).intent, id, `${l} : « ${q} »`);
  for (const [l, q] of [["fr", "écart avec Durand"], ["en", "gap to Durand"], ["es", "diferencia con Durand"], ["de", "Abstand zu Durand"], ["it", "distacco da Durand"], ["pt", "diferença para o Durand"]]) eq(route(q, l).intent, "gap", `${l} : « ${q} »`);
  eq(route("meilleur tour valide", "fr").intent, "pace", "« meilleur tour valide » : toujours le chrono");
  eq(route("tour valide ?", "fr").intent, "lapValid", "« tour valide ? » seul");
  ok(route("écart au dixième", "fr").intent !== "positionOf", "« au dixième » : une précision, pas la 10e place");
  ok(route("écart au deuxième secteur", "fr").intent !== "positionOf", "« deuxième secteur » n'est pas une place");

  const me = car({ id: 1, driver: "Moi", is_player: true, class_position: 2, position: 2, time_behind_leader: 5, last_s1: 30.4 });
  const lead = car({ id: 2, driver: "Max Verstappen", time_behind_leader: 0, last_s3: 40.5 });
  const third = car({ id: 3, driver: "Paul Durand", class_position: 3, position: 3, time_behind_leader: 12 });
  const data = (p: object = {}, x: object = {}, st = [lead, me, third]): LiveData =>
    ({ connected: true, paused: false, session: { track: "Spa", session: 10, end_et: 0, session_time: 0, max_laps: 0 }, player: { total_laps: 5, best_lap_time: 0, count_lap_flag: 2, ...p },
      extended: { track_limits: 0, track_limits_per_penalty: 12, track_limits_per_point: 4, lap_invalidated: false, ...x }, standings: st }) as unknown as LiveData;
  const ask = (q: string, d: LiveData) => {
    const r = route(q, "fr");
    return answerIntent(r.intent!, d, t, { pitLossSec: 60, fuelReserveLaps: 1, entities: r.entities, norm: r.norm });
  };
  eq(ask("mon tour est valide", data()), "live.spLapValid", "tour valide");
  eq(ask("mon tour est valide", data({}, { lap_invalidated: true })), "live.spLapInvalid", "tour annulé");
  eq(ask("mon tour est valide", data({ count_lap_flag: 1 })), "live.spLapNotTimed", "tour de sortie : pas de chrono");
  eq(ask("limites de piste", data()), "live.spLimitsNone", "aucune coupure");
  eq(ask("limites de piste", data({}, { track_limits: 5 })), "live.spLimits(n=1.25,max=3,left=1.75)", "points du jeu, pas les pas bruts");
  eq(ask("limites de piste", data({}, { track_limits_per_penalty: 0 })), "live.spNoData", "seuil inconnu : pas de chiffre");
  ok(ask("écart avec P3", data()).includes("pos=3"), "écart avec une place");
  ok(ask("écart avec Durand", data()).includes("Durand"), "écart avec un pilote cité");
  ok(ask("où je perds sur Verstappen", data()).startsWith("live.vSectorDuelBoth"), "secteurs face au pilote cité");
  ok(ask("où je perds face au leader", data()).includes("Verstappen"), "secteurs face au leader");
  eq(ask("compare mes secteurs", data({}, {}, [car({ ...lead, last_s2: 75 }), me])), "live.spSectorsNone", "tour avec arrêt : pas comparable");

  const ts = new TopSpeed();
  ts.push(1, 200); ts.push(1, 310); ts.push(1, 9999); ts.push(2, 305); ts.push(3, 100);
  eq([ts.last, ts.best], [305, 310], "pointe du dernier tour et de la séance, trame aberrante écartée");

  const keep = engineer.record;
  engineer.record = { key: "Spa|GT3", best: 99, loaded: true };
  ok(ask("mon record ici", data({ best_lap_time: 100 })).includes("d=1.0"), "record et écart du jour");
  ok(ask("mon record ici", data({ best_lap_time: 98 })).startsWith("live.spRecordToday"), "record battu aujourd'hui");
  engineer.record = { key: "Monza|GT3", best: 99, loaded: true };
  eq(ask("mon record ici", data()), "live.spNoData", "record d'un autre circuit : jamais cité");
  engineer.record = keep;

  for (const [name, d] of Object.entries({ fr, en, es, de, it, pt, ptPT })) {
    const live = (d as unknown as { live: Record<string, string> }).live;
    for (const k of ["vPosGain", "vPosGainPass", "vPosGainPit", "vPosGainSlow", "vContactOk", "vContactLight", "spLapValid", "spLimits", "spTopSpeed", "spRecord"])
      ok((live[k] ?? "").split(" | ").length >= 2, `${name} : ${k} a des variantes`);
    ok(!/dépassement|overtake|adelantamiento|überhol|sorpasso|ultrapassagem/i.test(live.vPosGain), `${name} : la phrase neutre ne parle pas de dépassement`);
  }
}

/** Questions captées à tort par les ordres du stand (trouvées par `npm run test:regressions`). */
function notPitOrders(): void {
  section("questions captées par les ordres du stand");
  const keep: [string, string, string][] = [
    ["fr", "risque de pluie ?", "forecast"], ["fr", "pluie prévue ?", "forecast"], ["fr", "je rentre pas", "stayOut"], ["fr", "assez pour finir ?", "fuel"],
    ["en", "chance of rain?", "forecast"], ["en", "enough to finish?", "fuel"], ["en", "no more lap times", "lapPrefNone"], ["en", "where am I losing?", "whereLose"],
    ["es", "no entro", "stayOut"], ["es", "probabilidad de lluvia", "forecast"], ["de", "wer ist vorne?", "ahead"], ["de", "wer ist hinten?", "behind"], ["de", "kommt Regen?", "forecast"],
    ["de", "Bremsbalance nach vorne", "adviseBias"], ["it", "la mia media", "pace"], ["it", "non rientro", "stayOut"], ["it", "in che giro rientro", "pitWindow"], ["it", "mi basta la benzina?", "fuel"],
    ["it", "basta messaggi sul meteo", "radioQuiet"], ["pt", "risco de chuva", "forecast"], ["pt", "não vou entrar", "stayOut"],
  ];
  for (const [l, q, id] of keep) eq(route(q, l).intent, id, `${l} : « ${q} »`);
  // Les vrais ordres le restent.
  const orders: [string, string][] = [
    ["fr", "je rentre ce tour"], ["fr", "risque de pluie, mets les pneus pluie"], ["fr", "je passe en slicks"], ["fr", "mets assez pour finir"],
    ["en", "switch to wets"], ["de", "ich komme rein"], ["it", "monta le medie"], ["pt", "tô entrando, enche o tanque"],
  ];
  for (const [l, q] of orders) ok(/^pit[A-Z]/.test(route(q, l).intent ?? ""), `${l} : « ${q} » reste un ordre — ${route(q, l).intent}`);
}

export function run(): void {
  notPitOrders();
  places();
  contacts();
  questions();
}
