/**
 * Suite « Annonces radio 1.0.11 » : ratio carburant, décompte jusqu'à l'emplacement,
 * sortie de piste, voitures qui arrivent, flux d'événements du jeu, pneus des rivaux,
 * stock de pneus, duel de secteurs, brief de grille, raison des arrêts, économie
 * plutôt qu'un arrêt, durée des phrases avant freinage, « annule le dernier ordre ».
 */

import { section, eq, ok, approx } from "../assert";
import type { LiveStanding, LiveWheel, RestLoadedSetup, RestRival, RestTeamStop } from "@/lib/api";
import type { StrategySnapshot } from "@/lib/strategy";
import {
  FuelRatioMeter,
  findRatioLine,
  lapsShort,
  neededRatio,
  parseRatio,
  pickRatioOption,
  ratioVerdict,
} from "@/lib/engineer/fuelRatio";
import { PitBoxCountdown, distToBox, parseBoxes } from "@/lib/engineer/pitBox";
import { RejoinWatch, type RejoinCar } from "@/lib/engineer/rejoin";
import { LapCancelWatch, TyresReadyWatch } from "@/lib/engineer/lapFlags";
import { ApproachCaller } from "@/lib/engineer/approachSide";
import { TrackIncidentWatch, lapDelta, sectorOf } from "@/lib/engineer/trackIncidents";
import { HARD_CONTACT, RIVAL_HIT_CONTACT, concerns, parseGameEvent, parseGameEvents, penaltyCause, penaltyType } from "@/lib/engineer/gameEvents";
import { RivalTyreWatch, TyreStockWatch } from "@/lib/engineer/rivalTyres";
import { closestRival, compareSectors, SectorDuelCaller } from "@/lib/engineer/sectorDuel";
import { gridBrief, gridSlot } from "@/lib/engineer/gridBrief";
import { classifyStop, StopLog, type StopEntry } from "@/lib/engineer/stopReason";
import { saveAlternative } from "@/lib/engineer/pitWindow";
import { FcyPrepWatch, FCY_COUNT_AFTER_S, StartCountdownWatch, TrackGripWatch } from "@/lib/engineer/raceDirector";
import { parseGameMessage } from "@/lib/engineer/gameMessages";
import { phraseFits, speechSeconds } from "@/lib/engineer/focus";
import { DaylightWatch, HeadlightFlashWatch, HeadlightWatch, RubberWatch, hourOfDay, isNightHour, DAYLIGHT_HOLD_S, HEADLIGHTS_HOLD_S, RUBBER_HOLD_S } from "@/lib/engineer/daylight";
import { classOf } from "@/lib/engineer/policy";
import { normalize, parsePitCommand, route } from "@/lib/engineer/router";
import { GO_HOLD_S, mutedPass } from "@/lib/engineer/rejoin";
import { SideReader, sideAnswer, sideCounts, SIDE_FRESH_S } from "@/lib/engineer/sideCheck";
import { GarageExitWatch, garageFuelShort, SETTLE_S } from "@/lib/engineer/garageFuel";
import type { NearbyCar } from "@/lib/api";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";

const car = (o: Partial<LiveStanding>): LiveStanding =>
  ({
    driver: "X",
    vehicle_name: "",
    vehicle_class: "GT3",
    is_player: false,
    in_pits: false,
    class_position: 1,
    laps_behind_leader: 0,
    time_behind_leader: 0,
    last_s1: 0,
    last_s2: 0,
    last_s3: 0,
    ...o,
  }) as unknown as LiveStanding;

const stop = (o: Partial<RestTeamStop>): RestTeamStop =>
  ({ team: "Team", driver: "", lap: -1, stints: 0, penalty: false, changed: 0, fresh: 0, compound: "", ...o }) as RestTeamStop;

export function run(): void {
  section("fuelRatio");
  eq(parseRatio("x1.05"), 1.05, "ratio lu avec préfixe");
  eq(parseRatio("1,02"), 1.02, "virgule décimale");
  eq(parseRatio("Non"), null, "texte sans nombre");
  eq(findRatioLine([{ name: "FUEL:", text: "50" }, { name: "Fuel Ratio", text: "1,02" }])?.ratio ?? null, 1.02, "ligne ratio trouvée");
  eq(neededRatio(1), 1.03, "ratio conseillé = mesure + marge");
  eq(ratioVerdict(0.98, 1).kind, "low", "ratio trop bas");
  eq(ratioVerdict(1.15, 1).kind, "high", "ratio bien trop haut");
  eq(ratioVerdict(1.02, 1).kind, "ok", "ratio correct");
  eq(lapsShort(0.75, 1, 20), 5, "tours perdus faute d'essence");
  eq(lapsShort(1.05, 1, 20), 0, "aucun tour perdu au-dessus du besoin");
  eq(pickRatioOption(["0.95", "1.00", "1.05", "1.10"], 1.03), 2, "option la plus basse au-dessus du besoin");
  eq(pickRatioOption(["0.95", "1.00"], 1.03), 1, "sinon la plus haute");
  {
    const m = new FuelRatioMeter();
    m.lap(100, 100, 1);
    eq(m.k, null, "pas de mesure au premier tour");
    m.lap(90, 100, 0.9);
    approx(m.k ?? 0, 1, 0.01, "ratio mesuré sur un tour");
    m.lap(95, 100, 0.85); // ravitaillement : ignoré
    approx(m.k ?? 0, 1, 0.01, "tour ravitaillé ignoré");
    // Unité du jeu : litres par % d'énergie, quelle que soit la capacité du réservoir.
    const r = new FuelRatioMeter();
    r.lap(90, 90, 1);
    r.lap(78, 90, 0.9);
    approx(r.k ?? 0, 1.2, 0.01, "12 L pour 10 % : ratio 1,2");
  }

  section("pitBox");
  eq(distToBox(4900, 100, 5000), 200, "emplacement après la ligne");
  eq(parseBoxes('{"spa":812,"bad":-1}'), { spa: 812 }, "emplacements gardés lisibles");
  eq(parseBoxes("{oops"), {}, "configuration illisible");
  {
    const b = new PitBoxCountdown();
    const L = 5000;
    // Arrêt à l'emplacement : appris.
    eq(b.update({ pitState: 3, lapDist: 1000, speedMs: 0, trackLength: L }).learned, 1000, "emplacement appris à l'arrêt");
    eq(b.update({ pitState: 2, lapDist: 700, speedMs: 20, trackLength: L }).mark, null, "trop loin : rien");
    eq(b.update({ pitState: 2, lapDist: 915, speedMs: 20, trackLength: L }).mark, 3, "trois");
    eq(b.update({ pitState: 2, lapDist: 960, speedMs: 20, trackLength: L }).mark, 1, "marques sautées : la dernière seule");
    eq(b.update({ pitState: 2, lapDist: 975, speedMs: 20, trackLength: L }).mark, 0, "box");
    eq(b.update({ pitState: 2, lapDist: 990, speedMs: 10, trackLength: L }).mark, null, "décompte fini");
    const g = new PitBoxCountdown();
    g.update({ pitState: 0, lapDist: 0, speedMs: 50, trackLength: L, gameBox: 1200 });
    eq(g.box, 1200, "emplacement donné par le jeu");
  }

  section("rejoin");
  {
    const w = new RejoinWatch();
    const L = 5000;
    const cars = (other: number): RejoinCar[] => [
      { id: 1, driver: "Moi", is_player: true, in_pits: false, finish_status: 0, lap_dist: 500 },
      { id: 2, driver: "Lui", is_player: false, in_pits: false, finish_status: 0, lap_dist: other },
    ];
    eq(w.update(0, cars(200), 5, L), false, "à l'arrêt depuis peu");
    eq(w.update(1, cars(250), 5, L), false, "toujours trop tôt");
    eq(w.update(2.5, cars(325), 5, L), true, "voiture rapide derrière : attends");
    eq(w.update(3, cars(350), 5, L), false, "dit une seule fois");
    eq(w.update(4, cars(400), 30, L), false, "reparti");
    const calm = new RejoinWatch();
    calm.update(0, cars(4000), 5, L);
    calm.update(1, cars(4050), 5, L);
    eq(calm.update(3, cars(4150), 5, L), false, "personne à moins de 400 m");
    // Seul en piste (qualif) : une voiture renvoyée au garage saute juste derrière le joueur.
    const jump = new RejoinWatch();
    jump.update(0, cars(3000), 5, L);
    jump.update(0.2, cars(3000), 5, L);
    jump.update(2.4, cars(3000), 5, L);
    eq(jump.update(2.6, cars(420), 5, L), false, "saut de position : pas une voiture lancée");
    eq(jump.update(2.8, cars(420), 5, L), false, "puis immobile : rien");
    // Voiture garée au garage, position qui bouge quand même : ignorée.
    const gar = new RejoinWatch();
    const inGarage = (other: number): RejoinCar[] => cars(other).map((c) => (c.is_player ? c : { ...c, in_garage: true }));
    gar.update(0, inGarage(200), 5, L);
    gar.update(1, inGarage(250), 5, L);
    eq(gar.update(2.5, inGarage(325), 5, L), false, "voiture au garage : jamais annoncée");

    // « C'est bon, vas-y » : après « attends » seulement, voiture passée, fenêtre vide tenue.
    const go = new RejoinWatch();
    const goes: number[] = [];
    const step = (tS: number, other: number, v = 5) => {
      const wait = go.update(tS, cars(other), v, L);
      if (go.goNow) goes.push(tS);
      return wait;
    };
    step(0, 200);
    step(1, 250);
    eq(step(2.5, 325), true, "vas-y : d'abord « attends »");
    eq(go.goNow, false, "pas de « vas-y » à la trame de l'alerte");
    step(3, 350);
    step(3.5, 375);
    step(4, 400);
    step(5, 450);
    eq(goes.length, 0, "voiture encore derrière : pas de « vas-y »");
    step(6, 490);
    step(6.5, 525); // passée devant
    eq(goes.length, 0, "passée, mais pas encore tenu");
    step(6.5 + GO_HOLD_S / 2, 537.5);
    eq(goes.length, 0, "fenêtre vide depuis moins de 0,5 s");
    step(6.5 + GO_HOLD_S, 550);
    eq(goes, [6.5 + GO_HOLD_S], "fenêtre vide tenue : « vas-y »");
    step(7.5, 600);
    step(8, 625);
    eq(goes.length, 1, "« vas-y » dit une seule fois");
    step(9, 700, 30);
    eq(goes.length, 1, "reparti : rien de plus");
    // Sans « attends » : jamais de « vas-y ».
    const quiet = new RejoinWatch();
    let quietGo = false;
    for (let s = 0; s <= 6; s += 0.5) {
      quiet.update(s, cars(4000), 5, L);
      quietGo ||= quiet.goNow;
    }
    eq(quietGo, false, "pas d'« attends » : pas de « vas-y »");
    // Une deuxième voiture arrive pendant que la première passe : on attend encore.
    const two = new RejoinWatch();
    const pair = (a: number, b: number): RejoinCar[] => [
      ...cars(a),
      { id: 3, driver: "Autre", is_player: false, in_pits: false, finish_status: 0, lap_dist: b },
    ];
    let twoGo = -1;
    const st = (tS: number, a: number, b: number) => {
      two.update(tS, pair(a, b), 5, L);
      if (two.goNow && twoGo < 0) twoGo = tS;
    };
    st(0, 200, 100);
    st(1, 250, 150);
    st(2.5, 325, 225);
    st(3, 350, 250);
    st(3.5, 470, 275);
    st(4, 520, 300); // la première est passée (devant), la seconde arrive : 200 m, 50 m/s
    st(4.5, 545, 325);
    st(5, 570, 350);
    eq(twoGo, -1, "deuxième voiture dans la fenêtre : pas de « vas-y »");
    // Coupé en voiture : « vas-y » passe comme « attends ».
    eq(mutedPass([{ key: "rejoin:go" }, { key: "lap:last" }], true).map((c) => c.key), ["rejoin:go"], "« tais-toi » : « vas-y » passe");
  }

  section("sideCheck : reconnaissance");
  {
    const yes: [string, string][] = [
      ["fr", "j'ai quelqu'un à gauche ?"],
      ["fr", "y a quelqu'un à droite ?"],
      ["fr", "c'est libre à droite ?"],
      ["fr", "une voiture à côté ?"],
      ["fr", "une voiture à côté de moi ?"],
      ["fr", "je peux me rabattre ?"],
      ["fr", "ça passe à gauche ?"],
      ["fr", "je suis seul ?"],
      ["fr", "c'est dégagé à gauche ?"],
      ["fr", "il y a du monde à droite ?"],
      ["fr", "quelqu'un sur ma gauche ?"],
      ["fr", "y a de la place à droite ?"],
      ["fr", "je suis tout seul ?"],
      ["en", "is anybody alongside?"],
      ["en", "someone next to me?"],
      ["de", "ist da ein Auto neben mir?"],
      ["it", "ho una macchina affianco?"],
      ["es", "¿tengo un coche al lado?"],
      ["en", "anyone on my left?"],
      ["en", "is it clear right?"],
      ["en", "clear left?"],
      ["en", "any car on my right?"],
      ["en", "am I clear?"],
      ["en", "can I move over?"],
      ["es", "¿hay alguien a la izquierda?"],
      ["es", "¿está libre a la derecha?"],
      ["es", "¿estoy solo?"],
      ["es", "¿puedo cerrarme?"],
      ["de", "ist links frei?"],
      ["de", "ist jemand rechts?"],
      ["de", "bin ich allein?"],
      ["de", "kann ich rüberziehen?"],
      ["it", "c'è qualcuno a sinistra?"],
      ["it", "è libero a destra?"],
      ["it", "sono solo?"],
      ["it", "posso rientrare?"],
      ["pt", "tem alguém na esquerda?"],
      ["pt", "tá livre na direita?"],
      ["pt", "tô sozinho?"],
      ["pt", "posso fechar?"],
      ["pt-PT", "está alguém à esquerda?"],
    ];
    for (const [l, q] of yes) eq(route(q, l).intent, "sideCheck", `${l} « ${q} » : côtés`);
    const no: [string, string][] = [
      ["fr", "qui est devant ?"],
      ["fr", "écart derrière ?"],
      ["fr", "je peux le dépasser ?"],
      ["fr", "qui est à côté de moi au classement ?"],
      ["fr", "j'ai des dégâts à gauche ?"],
      ["fr", "pression du pneu avant gauche ?"],
      ["fr", "quelqu'un à gauche au tour 3 ?"],
      ["fr", "gauche"],
      ["en", "who is on my left?"],
      ["en", "what's the gap to the car ahead right now?"],
      ["en", "how is the front left tyre?"],
      ["en", "who's behind?"],
      ["en", "is there a car right behind me?"],
      ["fr", "il y a combien de tours ?"],
      ["it", "quanto distacco ho dalla macchina davanti?"],
      ["es", "¿quién está a mi izquierda?"],
      ["de", "wer ist links von mir?"],
      ["it", "chi c'è a destra?"],
      ["pt", "quem está na esquerda?"],
      ["pt", "como está o pneu dianteiro esquerdo?"],
    ];
    for (const [l, q] of no) ok(route(q, l).intent !== "sideCheck", `${l} « ${q} » : pas une question de côtés`);
  }

  section("sideCheck : lecture et réponse");
  {
    const nb = (lat: number, lon: number, dv = 0): NearbyCar => ({ lat, lon, dv }) as NearbyCar;
    eq(sideCounts([nb(-3, 0), nb(3.5, 2), nb(-3, 20), nb(0.5, 0), nb(9, 0)]), { left: 1, right: 1 }, "à côté : chevauchement et décalage latéral");
    eq(sideCounts([nb(-3, 1), nb(-6, -3)]), { left: 2, right: 0 }, "deux à gauche");
    eq(sideCounts([nb(3, 0, 30)]), { left: 0, right: 1 }, "une voiture qui passe vite est quand même à côté");
    const r = new SideReader();
    eq(sideAnswer(r.read(), 10), "unknown", "rien lu : je n'ai pas le côté");
    r.observe(10, [], true, true);
    eq(sideAnswer(r.read(), 11), "none", "personne");
    r.observe(10, [nb(-3, 0)], true, true);
    eq(sideAnswer(r.read(), 11), "left", "une à gauche");
    r.observe(10, [nb(3, 0)], true, true);
    eq(sideAnswer(r.read(), 11), "right", "une à droite");
    r.observe(10, [nb(3, 0), nb(5, -2)], true, true);
    eq(sideAnswer(r.read(), 11), "twoRight", "deux à droite");
    r.observe(10, [nb(-3, 0), nb(-5, 2)], true, true);
    eq(sideAnswer(r.read(), 11), "twoLeft", "deux à gauche");
    r.observe(10, [nb(-3, 0), nb(3, 1)], true, true);
    eq(sideAnswer(r.read(), 11), "both", "sandwich");
    eq(sideAnswer(r.read(), 10 + SIDE_FRESH_S + 0.1), "unknown", "lecture périmée");
    r.observe(10, [nb(-3, 0)], true, false);
    eq(sideAnswer(r.read(), 10), "unknown", "aux stands / au garage / en pause : pas de côté");
    r.observe(10, [nb(-3, 0)], false, true);
    eq(sideAnswer(r.read(), 10), "unknown", "repère latéral non calibré");
    // Phrases : 6 langues (pt-PT compris), au moins trois variantes chacune.
    const bundles = { fr, en, es, de, it, pt, "pt-PT": ptPT } as unknown as Record<string, { live: Record<string, string> }>;
    const keys = ["aSideNone", "aSideLeft", "aSideRight", "aSideTwoLeft", "aSideTwoRight", "aSideBoth", "aSideUnknown", "vRejoinGo", "vGarageFuelShort", "vGarageEnergyShort"];
    for (const [l, b] of Object.entries(bundles))
      for (const k of keys) {
        const parts = (b.live[k] ?? "").split("|").map((x) => x.trim()).filter(Boolean);
        ok(parts.length >= 3, `${l} ${k} : au moins trois variantes`);
        if (k.startsWith("vGarage")) ok(parts.every((x) => x.includes("{{n}}")), `${l} ${k} : chaque variante dit le nombre de tours`);
      }
  }

  section("garageFuel");
  {
    const base = { limitedBy: "fuel" as const, sessionLapsLeft: 20, consumptionKnown: true };
    eq(garageFuelShort({ ...base, rangeLaps: 1.66 }), { kind: "fuel", laps: 1.6 }, "1,6 tour d'essence pour une séance longue : manque net");
    eq(garageFuelShort({ ...base, rangeLaps: 2.6 }), null, "de quoi faire un tour lancé : rien");
    eq(garageFuelShort({ ...base, rangeLaps: 12 }), null, "plein confortable : rien");
    eq(garageFuelShort({ ...base, rangeLaps: 1.2, limitedBy: "energy" }), { kind: "energy", laps: 1.2 }, "énergie virtuelle limitante : dit l'énergie");
    eq(garageFuelShort({ ...base, rangeLaps: 1.6, sessionLapsLeft: 2 }), null, "fin de séance proche : le besoin suit la séance");
    eq(garageFuelShort({ ...base, rangeLaps: 0.8, sessionLapsLeft: 2 }), { kind: "fuel", laps: 0.8 }, "même pas le reste de la séance");
    eq(garageFuelShort({ ...base, rangeLaps: 1.5, sessionLapsLeft: null }), { kind: "fuel", laps: 1.5 }, "séance inconnue : relais minimal");
    eq(garageFuelShort({ ...base, rangeLaps: 0.5, consumptionKnown: false }), null, "consommation inconnue : rien");
    eq(garageFuelShort({ ...base, rangeLaps: null }), null, "autonomie inconnue : rien");
    const g = new GarageExitWatch();
    eq(g.update(0, false, false), false, "en piste depuis le départ : rien");
    eq(g.update(1, true, false), false, "au garage");
    eq(g.update(2, false, false), false, "sortie du box : on attend que le plein se stabilise");
    eq(g.update(2 + SETTLE_S, false, false), true, "vérification à la sortie");
    eq(g.update(10, false, false), false, "une fois par sortie");
    g.update(20, true, false);
    g.update(21, false, false);
    eq(g.update(21 + SETTLE_S, false, false), true, "nouvelle sortie : nouvelle vérification");
    const race = new GarageExitWatch();
    race.update(0, true, true);
    race.update(1, false, true);
    eq(race.update(1 + SETTLE_S, false, true), false, "course : jamais (la grille s'en charge)");
  }

  section("lapFlags");
  {
    const c = new LapCancelWatch();
    eq(c.update(5, 2, false, 0, 100), null, "nouveau tour valide");
    eq(c.update(5, 2, false, 1, 150), null, "toujours valide");
    eq(c.update(5, 0, false, 2, 200), null, "baisse : en attente (délai de grâce)");
    eq(c.update(5, 0, false, 9, 400), null, "7 s et 200 m : pas encore");
    eq(c.update(5, 0, false, 10, 420), 5, "8 s tenues : tour annulé");
    eq(c.update(5, 0, false, 12, 500), null, "dit une fois");
    eq(c.update(6, 0, false, 13, 10), null, "tour suivant déjà invalide : rien");
    eq(c.update(7, undefined, false, 14, 10), null, "drapeau inconnu");
    // Baisse fugace (vibreur) : le drapeau remonte avant la fin du délai.
    const g = new LapCancelWatch();
    g.update(3, 2, false, 0, 0);
    eq(g.update(3, 1, false, 1, 100), null, "baisse fugace");
    eq(g.update(3, 2, false, 3, 160), null, "remonté : rien");
    eq(g.update(3, 2, false, 20, 900), null, "toujours rien ensuite");
    // Distance : 300 m parcourus suffisent, même en moins de 8 s.
    const m = new LapCancelWatch();
    m.update(4, 2, false, 0, 0);
    m.update(4, 0, false, 1, 1000);
    eq(m.update(4, 0, false, 3, 1250), null, "250 m : pas encore");
    eq(m.update(4, 0, false, 4, 1310), 4, "310 m tenus : annoncé");
    // Coupure juste avant la ligne : tenue jusqu'au tour suivant → le tour bouclé est annoncé.
    const l = new LapCancelWatch();
    l.update(8, 2, false, 0, 4000);
    l.update(8, 0, false, 1, 4100);
    eq(l.update(9, 2, false, 2, 20), 8, "baisse tenue jusqu'à la ligne : tour 8 annoncé");
    // Aux stands pendant l'attente : rien.
    const s2 = new LapCancelWatch();
    s2.update(2, 2, false, 0, 0);
    s2.update(2, 0, false, 1, 10);
    eq(s2.update(2, 0, true, 20, 900), null, "aux stands : oublié");
    const r = new TyresReadyWatch();
    eq(r.update([40, 40, 40, 40], false), false, "pneus froids");
    eq(r.update([72, 71, 75, 70], false), true, "pneus dans la fenêtre");
    eq(r.update([80, 80, 80, 80], false), false, "dit une fois");
    eq(r.update([70, 70, 70], false), false, "trois pneus : rien");
  }

  section("approachSide");
  {
    const a = new ApproachCaller();
    const cls = (id: number) => (id === 9 ? "GT3" : "Hypercar");
    const one = a.update(10, [{ id: 7, lat: -2.5, lon: -60, dv: 20 }], cls, "GT3");
    eq(one && { cls: one.cls, count: one.count }, { cls: "Hypercar", count: 1 }, "Hypercar derrière");
    eq(new ApproachCaller().update(10, [{ id: 7, lat: 0, lon: -60, dv: 20 }], cls, "GT3")?.cls ?? null, "Hypercar", "dans l'axe : annoncée aussi (plus de côté)");
    eq(a.update(12, [{ id: 7, lat: -2.5, lon: -40, dv: 20 }], cls, "GT3"), null, "pas répété");
    eq(a.update(10, [{ id: 9, lat: -2.5, lon: -60, dv: 20 }], cls, "GT3"), null, "même classe : rien");
    eq(a.update(10, [{ id: 8, lat: 3, lon: -300, dv: 20 }], cls, "GT3"), null, "trop loin");
    const b = new ApproachCaller();
    const grp = b.update(10, [{ id: 7, lat: 0, lon: -60, dv: 20 }, { id: 8, lat: 0, lon: -75, dv: 20 }], cls, "GT3");
    eq(grp?.count ?? 0, 2, "groupe de deux");
    // Faux « par la droite » en essais : voiture sur une autre portion du circuit.
    const c = new ApproachCaller();
    eq(c.update(10, [{ id: 7, lat: 35, lon: -80, dv: 20 }], cls, "GT3"), null, "35 m sur le côté : autre route, rien");
    eq(c.update(10, [{ id: 7, lat: 3, lon: -80, dv: 20 }], cls, "GT3", () => 2400), null, "derrière à vol d'oiseau, loin sur le tour : rien");
    const d = c.update(10, [{ id: 7, lat: 3, lon: -80, dv: 20 }], cls, "GT3", () => 95);
    eq(d?.cls ?? null, "Hypercar", "derrière aussi sur le tour : annoncée");
  }

  section("trackIncidents");
  {
    eq(lapDelta(10, 5000 - 20, 5000), -30, "recul à travers la ligne");
    eq(lapDelta(4990, 15, 5000), 25, "avance à travers la ligne");
    eq(sectorOf(500, [1500, 3200]), 1, "S1");
    eq(sectorOf(2000, [1500, 3200]), 2, "S2");
    eq(sectorOf(4000, [1500, 3200]), 3, "S3");
    eq(sectorOf(4000, []), null, "bornes inconnues");
    const L = 5000;
    const bounds = [1500, 3200];
    const car = (driver: string, lap_dist: number, is_player = false, in_pits = false) =>
      ({ driver, lap_dist, is_player, in_pits, finish_status: 0 });
    // Contresens : une voiture devant le joueur recule de 15 m par relevé (5 Hz).
    const w = new TrackIncidentWatch();
    let ww: string[] = [];
    for (let i = 0; i <= 10; i++) {
      const r = w.update(i * 0.2, [car("Moi", 1000 + i * 10, true), car("Martin", 1800 - i * 15)], L, bounds, true);
      ww = ww.concat(r.wrongWay.map((e) => e.driver));
    }
    eq(ww, ["Martin"], "voiture à contresens devant : annoncée une fois");
    // Marche arrière courte (sortie de bac) : rien.
    const w2 = new TrackIncidentWatch();
    let n2 = 0;
    for (let i = 0; i <= 10; i++) n2 += w2.update(i * 0.2, [car("Moi", 1000, true), car("Martin", 1800 - Math.min(i, 5) * 3)], L, bounds, true).wrongWay.length;
    eq(n2, 0, "recul de 15 m : pas de contresens");
    // Le joueur à contresens.
    const w3 = new TrackIncidentWatch();
    let mine = 0;
    for (let i = 0; i <= 10; i++) mine += w3.update(i * 0.2, [car("Moi", 2000 - i * 12, true)], L, bounds, true).wrongWay.filter((e) => e.isPlayer).length;
    eq(mine, 1, "joueur à contresens : une alerte");
    // Jaune de secteur : voiture immobile en S2, puis repartie.
    const y = new TrackIncidentWatch();
    const ev: string[] = [];
    for (let t = 0; t <= 6; t++) ev.push(...y.update(t, [car("Moi", 200 + t * 50, true), car("Dupont", 2100)], L, bounds, true).sectors.map((e) => `${e.kind}${e.sector}`));
    eq(ev, ["yellow2"], "voiture arrêtée en S2 : jaune secteur 2, une fois");
    for (let t = 7; t <= 14; t++) ev.push(...y.update(t, [car("Moi", 600 + t * 50, true), car("Dupont", 2100 + (t - 6) * 60)], L, bounds, true).sectors.map((e) => `${e.kind}${e.sector}`));
    eq(ev, ["yellow2", "clear2"], "repartie : secteur 2 dégagé");
    // Hors vert (fin de séance, grille) : rien ; aux stands : rien.
    const z = new TrackIncidentWatch();
    let nz = 0;
    for (let t = 0; t <= 8; t++) nz += z.update(t, [car("Moi", 100, true), car("Dupont", 2100), car("Durand", 2500, false, true)], L, bounds, t > 100).sectors.length;
    eq(nz, 0, "hors vert : pas de jaune");
    // Tête-à-queue puis repart au ralenti (5 m/s) : jaune aussi.
    const sp = new TrackIncidentWatch();
    const ev2: string[] = [];
    for (let i = 0; i <= 20; i++) {
      const tt = i * 0.2;
      ev2.push(...sp.update(tt, [car("Moi", 200, true), car("Dupont", 3400 + tt * 4)], L, bounds, true).sectors.map((e) => `${e.kind}${e.sector}`));
    }
    eq(ev2, ["yellow3"], "voiture au ralenti en S3 : jaune secteur 3");
    // Sortie vers les menus : le jeu fige tout, son horloge aussi → aucune voiture « arrêtée ».
    const fz = new TrackIncidentWatch();
    let nf = 0;
    for (let i = 0; i <= 40; i++) {
      const tt = Math.min(i, 10) * 0.2; // l'horloge de séance s'arrête à 2 s
      const moving = i <= 10;
      nf += fz.update(tt, [car("Moi", 200 + (moving ? i * 10 : 100), true), car("A", 1000 + (moving ? i * 10 : 100)), car("B", 2600 + (moving ? i * 10 : 100)), car("C", 4000 + (moving ? i * 10 : 100))], L, bounds, true).sectors.length;
    }
    eq(nf, 0, "jeu figé (horloge de séance arrêtée) : aucun jaune");
    // Séance relancée : horloge qui recule, tout repart de zéro.
    const rs = new TrackIncidentWatch();
    for (let t = 0; t <= 6; t++) rs.update(100 + t, [car("Moi", 200, true), car("Dupont", 2100)], L, bounds, true);
    eq(rs.update(1, [car("Moi", 200, true), car("Dupont", 2100)], L, bounds, true).sectors.length, 0, "horloge qui recule : pas d'annonce héritée");
  }

  section("gameEvents");
  {
    const c = parseGameEvent('<Incident et="12.5">Martin(3) reported contact (0.62) with another vehicle Dupont(5)</Incident>');
    ok(c?.type === "contact" && c.magnitude === 0.62 && c.otherDriver === "Dupont" && c.otherId === 5, "contact lu");
    const d = parseGameEvent('<Incident et="14">Dupont(5) reports new suspension damage</Incident>');
    ok(d?.type === "damage" && d.what === "suspension", "dégâts lus");
    const p = parseGameEvent('<Penalty et="30" Driver="Martin" ID="3" Penalty="Stop/Go" Reason="Speeding in pit lane"/>');
    ok(p?.type === "penalty" && p.penalty === "Stop/Go", "pénalité lue");
    const s = parseGameEvent('<Penalty et="90">Martin served a Stop/Go penalty</Penalty>');
    eq(s?.type ?? null, "penaltyServed", "pénalité purgée");
    const dc = parseGameEvent('<DriverChange et="40" Old="Martin" New="Durand" ID="3"/>');
    ok(dc?.type === "driverChange" && dc.newDriver === "Durand" && dc.id === 3, "changement de pilote");
    const bs = parseGameEvent('<Sector et="50" Driver="Martin" ID="3" Sector="2" Class="GT3"/>');
    ok(bs?.type === "bestSector" && bs.sector === 2, "meilleur secteur");
    eq(parseGameEvent("<Unknown/>"), null, "balise inconnue ignorée");
    eq(parseGameEvents(["bruit", '<TrackLimits et="1" Driver="A" ID="2" Lap="4"/>']).length, 1, "lignes non reconnues ignorées");
    ok(concerns({ id: 3, driver: "x" }, { id: 3, driver: "Martin" }), "concerne par id");
    ok(concerns({ driver: " martin " }, { driver: "Martin" }), "concerne par nom");
    eq(penaltyType("Stop/Go"), "stopGo", "stop and go");
    eq(penaltyType("Drive Thru"), "driveThrough", "drive through");
    eq(penaltyCause("Speeding in pit lane"), "pitSpeeding", "excès de vitesse");
    eq(penaltyCause("Track limits"), "cutTrack", "limites de piste");
    eq(penaltyCause("???"), null, "cause inconnue");
    // Formes réelles relevées dans les résultats LMU (UserData/Log/Results).
    const real = parseGameEvent('<Penalty Driver="Ethan Liang" ID="41" Penalty="Stop/Go" Time="10" Laps="0" Reason="Speeding In Pitlane" >Ethan Liang received Stop/Go penalty, 10s, 0laps for Speeding In Pitlane. Result: penalties=1, 1st=Stop/Go,10s</Penalty>');
    ok(real?.type === "penalty" && real.id === 41 && penaltyType(real.penalty) === "stopGo" && penaltyCause(real.reason) === "pitSpeeding", "pénalité réelle (attributs)");
    const old = parseGameEvent('<Penalty >Abel Kosa received Stop/Go penalty, 10s, 0laps for &quot;Exiting Pits Under Red&quot;. Result: penalties=1, 1st=Stop/Go,10s</Penalty>');
    ok(old?.type === "penalty" && old.driver === "Abel Kosa" && old.penalty === "Stop/Go" && penaltyCause(old.reason) === "exitRed", "pénalité réelle (texte seul)");
    const served = parseGameEvent('<Penalty >Ethan Liang served 1st Stop/Go penalty, result: penalties=0, 1st=Stop/Go,10s</Penalty>');
    ok(served?.type === "penaltyServed" && served.driver === "Ethan Liang", "pénalité purgée réelle");
    const took = parseGameEvent('<Sent et="2.3">&quot;Eirik Skjerve&quot; has taken the wheel.</Sent>');
    ok(took?.type === "driverChange" && took.driver === "Eirik Skjerve", "changement de pilote réel");
    const wall = parseGameEvent('<Incident et="10.7">Airton Cruz(7) reported contact (217.56) with Immovable</Incident>');
    ok(wall?.type === "contact" && wall.otherDriver == null && wall.id === 7, "contact avec un mur");
    const tap = parseGameEvent('<Incident et="100.2">Bent Viscaal(25) reported contact (80.80) with another vehicle Rodrigo Sales(28)</Incident>');
    ok(tap?.type === "contact" && tap.magnitude < HARD_CONTACT, "simple touchette : pas annoncée");
    ok(HARD_CONTACT < RIVAL_HIT_CONTACT, "gros choc de rival plus fort qu'un contact annoncé");
  }

  section("rivalTyres");
  {
    const me = car({ driver: "Moi", is_player: true, class_position: 2 });
    const ahead = car({ driver: "Dupont", class_position: 1 });
    const far = car({ driver: "Loin", class_position: 5 });
    const w = new RivalTyreWatch();
    eq(w.update([stop({ team: "A", driver: "Dupont" }), stop({ team: "B", driver: "Loin" })], [me, ahead, far]).length, 0, "1re lecture : rien");
    const ev = w.update(
      [stop({ team: "A", driver: "Dupont", stints: 2, changed: 4, fresh: 4 }), stop({ team: "B", driver: "Loin", stints: 2, changed: 4 })],
      [me, ahead, far],
    );
    eq(ev, [{ driver: "Dupont", side: "ahead", changed: 4, fresh: 4 }], "rival direct seulement");
    eq(w.update([stop({ team: "A", driver: "Dupont", stints: 3, penalty: true })], [me, ahead, far]).length, 0, "arrêt de pénalité : rien");
    // Équipe reliée au slot par `watch/standings` (comme l'interface du jeu).
    const bySlot = new RivalTyreWatch();
    const slotCar = car({ id: 42, driver: "Nouveau", class_position: 3 } as Partial<LiveStanding>);
    const rivals = [{ slot_id: 42, driver: "Nouveau", team: "Équipe Z" }] as unknown as RestRival[];
    bySlot.update([stop({ team: "Équipe Z", driver: "Ancien" })], [me, slotCar], rivals);
    eq(bySlot.update([stop({ team: "Équipe Z", driver: "Ancien", stints: 1, changed: 2, fresh: 2 })], [me, slotCar], rivals)[0]?.driver ?? null, "Nouveau", "équipe trouvée par le slot");
    const s = new TyreStockWatch();
    eq(s.update(12), null, "stock initial");
    eq(s.update(8), null, "encore assez");
    eq(s.update(4), 4, "dernier train");
    eq(s.update(4), null, "pas répété");
    eq(s.update(0), 0, "plus de pneus neufs");
  }

  section("sectorDuel");
  {
    const me = car({ driver: "Moi", is_player: true, class_position: 2, time_behind_leader: 10, last_s1: 30, last_s2: 40, last_s3: 50 });
    const riv = car({ driver: "Dupont", class_position: 1, time_behind_leader: 8.5, last_s1: 30.3, last_s2: 39.8, last_s3: 50.05 });
    eq(compareSectors(me, riv), { gain: { s: 1, tenths: 3 }, loss: { s: 2, tenths: 2 } }, "gain S1, perte S2");
    eq(compareSectors(me, car({ last_s1: 30.05, last_s2: 40, last_s3: 50 })), null, "rien de notable");
    eq(closestRival([me, riv, car({ class_position: 3, time_behind_leader: 20 })], me)?.driver ?? null, "Dupont", "rival le plus proche");
    const d = new SectorDuelCaller();
    ok(d.lap(10, [me, riv], me) != null, "comparaison annoncée");
    eq(d.lap(12, [me, riv], me), null, "pas avant cinq tours");
  }

  section("gridBrief");
  {
    const strat = (fuelPerLap: number, left: number) => ({ fuelPerLap, sessionLapsLeft: left, lapsToCover: left }) as unknown as StrategySnapshot;
    const setup = (o: Partial<RestLoadedSetup>) => ({ name: "", folder: "Spa", file: "Race", unsaved: false, ...o }) as RestLoadedSetup;
    const wheels = (p: number[]) => p.map((pressure) => ({ pressure }) as LiveWheel);
    eq(gridBrief({ strat: strat(3, 20), fuelL: 62, reserveLaps: 1, setup: null, wheels: null }), [{ kind: "fuelTight" }], "essence juste");
    eq(gridBrief({ strat: strat(3, 20), fuelL: 55, reserveLaps: 1, setup: null, wheels: null }), [{ kind: "fuelShort", laps: 2 }], "il manque deux tours");
    eq(gridBrief({ strat: strat(3, 20), fuelL: 90, reserveLaps: 1, setup: null, wheels: null }), [], "large marge : rien");
    eq(gridBrief({ strat: null, fuelL: 0, reserveLaps: 1, setup: setup({ unsaved: true }), wheels: null }), [{ kind: "setupUnsaved" }], "setup non enregistré");
    eq(gridBrief({ strat: null, fuelL: 0, reserveLaps: 1, setup: setup({ file: "Quali_Spa" }), wheels: null }), [{ kind: "setupQuali" }], "setup de qualif");
    eq(
      gridBrief({ strat: null, fuelL: 0, reserveLaps: 1, setup: null, wheels: wheels([170, 170, 170, 150]) }),
      [{ kind: "lowWheel", wheel: 3, kpa: 20 }],
      "pneu sous-gonflé",
    );
  }

  section("stopReason");
  {
    const e = (o: Partial<StopEntry>): StopEntry => ({
      lap: 10,
      penaltyPending: false,
      damage: 0,
      onWets: false,
      fuelLaps: 20,
      energyLaps: 20,
      minWear: 90,
      ...o,
    });
    const x = { onWets: false, damage: 0 };
    eq(classifyStop(e({ penaltyPending: true }), x), "penalty", "pénalité");
    eq(classifyStop(e({ damage: 8 }), x), "damage", "dégâts réparés");
    eq(classifyStop(e({}), { onWets: true, damage: 0 }), "weather", "passage en pluie");
    eq(classifyStop(e({ energyLaps: 1 }), x), "fuel", "énergie presque vide");
    eq(classifyStop(e({ minWear: 40 }), x), "tyres", "pneus usés");
    eq(classifyStop(e({}), x), "driver", "initiative du pilote");
    const log = new StopLog();
    eq(log.exit(x), null, "sortie sans entrée");
    log.enter(e({ lap: 12, fuelLaps: 2 }));
    eq(log.exit(x), "fuel", "raison tranchée à la sortie");
    eq(log.stops, [{ lap: 12, reason: "fuel" }], "arrêt gardé");
  }

  section("saveAlternative");
  {
    const s = saveAlternative(21, 20, 20, 66);
    eq(s, { pct: 5, stops: 0, maxCostS: 3.1 }, "5 % d'économie évitent l'arrêt");
    eq(saveAlternative(30, 20, 20, 60), null, "économie trop forte : rien");
    eq(saveAlternative(15, 20, 20, 60), null, "aucun arrêt prévu");
  }

  section("phraseFits");
  {
    const snap = { brake: 0, steer: 0, speedMs: 50, distToBrake: 500, at: 1000 };
    ok(speechSeconds("Box") < 1, "phrase courte");
    ok(Math.abs(speechSeconds("Essence 12,4") - speechSeconds("Essence abcd") - 6 / 18.7) < 1e-9, "chaque chiffre compte triple");
    ok(phraseFits(snap, "Box", 1000), "tient avant le freinage");
    ok(!phraseFits(snap, "x".repeat(300), 1000), "trop longue avant le freinage");
    ok(phraseFits({ ...snap, speedMs: undefined }, "x".repeat(300), 1000), "vitesse inconnue : on parle");
    ok(phraseFits(snap, "x".repeat(300), 10_000), "télémétrie périmée : on parle");
  }

  section("pitUndo");
  {
    const cmd = (s: string, lang: string) => parsePitCommand(normalize(s, lang), lang);
    eq(cmd("Annule le dernier ordre", "fr"), "pitUndo", "FR annule le dernier ordre");
    eq(cmd("Undo the last order", "en"), "pitUndo", "EN undo the last order");
    eq(cmd("Anula la última orden", "es"), "pitUndo", "ES anula la última orden");
    eq(cmd("Mach den letzten Befehl rückgängig", "de"), "pitUndo", "DE letzten Befehl rückgängig");
    eq(cmd("Annulla l'ultimo ordine", "it"), "pitUndo", "IT annulla l'ultimo ordine");
  }

  section("jour / nuit, phares, gomme (daylight)");
  {
    // Heure du jeu : heures ou secondes depuis minuit ; 0 = inconnue.
    eq(hourOfDay(0), null, "0 : inconnue");
    eq(hourOfDay(Number.NaN), null, "NaN : inconnue");
    eq(hourOfDay(21.25), 21.25, "≤ 24 : heures");
    eq(hourOfDay(75_600), 21, "secondes depuis minuit");
    eq(hourOfDay(90_000), null, "hors bornes");
    ok(isNightHour(20.5) && isNightHour(3) && !isNightHour(7) && !isNightHour(20.4), "nuit de 20 h 30 à 7 h");

    // Bascule : première lecture = référence ; tenue 30 s ; dite une fois.
    const d = new DaylightWatch();
    eq(d.update(22, 0), null, "arrivée de nuit : rien");
    eq(d.night, true, "nuit connue dès la 1re lecture");
    const d2 = new DaylightWatch();
    eq(d2.update(0, 0), null, "heure inconnue");
    eq(d2.night, null, "nuit inconnue sans heure");
    eq(d2.update(20.4, 1), null, "référence de jour");
    eq(d2.update(20.6, 10), null, "bascule vue");
    eq(d2.update(20.4, 15), null, "retour au jour : la bascule retombe");
    eq(d2.update(20.6, 20), null, "bascule revue");
    eq(d2.update(20.7, 20 + DAYLIGHT_HOLD_S - 1), null, "pas encore tenue");
    eq(d2.update(20.8, 20 + DAYLIGHT_HOLD_S), "nightfall", "la nuit tombe");
    eq(d2.update(21, 200), null, "dite une fois");
    eq(d2.update(7.1, 300), null, "aube vue");
    eq(d2.update(7.2, 300 + DAYLIGHT_HOLD_S), "daybreak", "le jour se lève");

    // Phares : nuit, hors stands, éteints 10 s, ≥ 60 km/h ; alerte puis un rappel au tour suivant.
    const h = new HeadlightWatch();
    const at = (nowS: number, o: Partial<Parameters<HeadlightWatch["update"]>[0]> = {}) =>
      h.update({ nowS, lap: 3, night: true, headlights: false, speedKmh: 150, inPits: false, ...o });
    eq(at(0), false, "extinction vue");
    eq(at(HEADLIGHTS_HOLD_S - 1), false, "pas encore tenue");
    eq(at(HEADLIGHTS_HOLD_S, { speedKmh: 40 }), false, "trop lent : rien");
    eq(at(HEADLIGHTS_HOLD_S + 1), true, "phares éteints la nuit : alerte");
    eq(at(HEADLIGHTS_HOLD_S + 5), false, "pas de redite dans le tour");
    eq(at(100, { lap: 4 }), true, "un rappel au tour suivant");
    eq(at(300, { lap: 5 }), false, "pas de troisième alerte");
    eq(at(301, { headlights: true }), false, "phares allumés : réarmé");
    eq(at(302, { lap: 5 }), false, "éteints de nouveau : attente");
    eq(at(302 + HEADLIGHTS_HOLD_S, { lap: 5 }), true, "nouvelle alerte après rallumage");
    const hp = new HeadlightWatch();
    const pit = (nowS: number, o: Partial<Parameters<HeadlightWatch["update"]>[0]> = {}) =>
      hp.update({ nowS, lap: 1, night: true, headlights: false, speedKmh: 150, inPits: false, ...o });
    eq([pit(0, { inPits: true }), pit(30, { inPits: true })], [false, false], "voie des stands : jamais");
    eq([pit(31, { night: false }), pit(60, { night: false })], [false, false], "de jour : jamais");
    eq([pit(61, { night: null }), pit(90, { night: null })], [false, false], "heure inconnue : jamais");
    hp.noteGameWarning(100);
    eq([pit(100), pit(140)], [false, false], "le jeu vient d'exiger les phares : il s'en charge");
    eq(pit(161), true, "après le silence de 60 s : alerte");
    eq(classOf({ key: "vigie:headlights", text: "", prio: "normal" }), "safety", "phares : classe sécurité");
    eq(classOf({ key: "weather:daylight", text: "", prio: "normal" }), "decision", "jour / nuit : décision");

    // Gomme : première lecture = référence ; changement tenu 20 s ; hors bornes ignoré.
    const r = new RubberWatch();
    eq(r.update(2, 0), null, "référence");
    eq(r.update(null, 1), null, "inconnu : rien");
    eq(r.update(7, 2), null, "hors bornes : ignoré");
    eq(r.update(3, 5), null, "hausse vue");
    eq(r.update(2, 10), null, "retombée : annulée");
    eq(r.update(3, 11), null, "hausse revue");
    eq(r.update(3, 11 + RUBBER_HOLD_S), "up", "la piste se gomme");
    eq(r.update(1, 100), null, "baisse vue");
    eq(r.update(1, 100 + RUBBER_HOLD_S), "down", "la gomme baisse");
    eq(r.update(0, 200), null, "piste verte vue");
    eq(r.update(0, 200 + RUBBER_HOLD_S), "green", "redevenue verte");
    eq(r.update(0, 500), null, "dite une fois");
  }

  section("raceDirector (LMU 1.5)");
  {
    // Préavis FCY : attente pendant le vert → « prep », puis « count » une fois.
    const f = new FcyPrepWatch();
    eq(f.update(0, 5, 0), null, "vert : rien");
    eq(f.update(1, 5, 1), "prep", "neutralisation en attente : préavis");
    eq(f.update(2, 5, 1), null, "préavis une seule fois");
    eq(f.update(1 + FCY_COUNT_AFTER_S, 5, 1), "count", "décompte après le délai");
    eq(f.update(12, 5, 1), null, "décompte une seule fois");
    eq(f.update(13, 6, 1), null, "FCY en cours : c'est le drapeau qui parle");
    eq(f.update(20, 5, 1), "prep", "nouvelle neutralisation : réarmé");
    const f2 = new FcyPrepWatch();
    f2.update(0, 5, 1);
    eq(f2.update(3, 6, 0), null, "FCY tombé avant le décompte : pas de décompte");
    eq(f2.update(9, 6, 0), null, "toujours rien");

    // Décompte de grille : paliers franchis, temps inconnu = silence.
    const c = new StartCountdownWatch();
    const seq = [45, 38, 31, 29, 20, 12, 9, 4].map((x) => c.update(2, x));
    eq(seq.filter(Boolean), ["start30", "start10"], "30 s puis 10 s");
    const c2 = new StartCountdownWatch();
    eq([c2.update(2, -1), c2.update(2, -1)].filter(Boolean), [], "temps inconnu : rien");
    const c3 = new StartCountdownWatch();
    eq([c3.update(2, 8), c3.update(2, 6)].filter(Boolean), [], "arrivée sous les paliers : rien");
    const c4 = new StartCountdownWatch();
    eq([c4.update(2, 40), c4.update(3, 20), c4.update(2, 35), c4.update(2, 28)].filter(Boolean), ["start30"], "réarmé à chaque grille");

    // Piste glissante puis mouillée, avec hystérésis ; pas d'annonce à l'arrivée.
    const g = new TrackGripWatch();
    eq(g.update(0.5), null, "arrivée sur piste mouillée : rien");
    const g2 = new TrackGripWatch();
    const gs = [0, 0.05, 0.1, 0.12, 0.2, 0.4, 0.3, 0.5, 0.1, 0.09, 0.4].map((w) => g2.update(w));
    eq(gs.filter(Boolean), ["slippery", "wet", "wet"], "glissante, mouillée, re-mouillée après séchage franc");

    // Messages LMU 1.5 : durée en tête du stop and go, nouvelles causes.
    eq(parseGameMessage("30s stop/go penalty for unsafe release - stop in your pitbox to serve"),
      { kind: "penalty", type: "stopGo", cause: "unsafeRelease" }, "stop and go préfixé par sa durée");
    eq(parseGameMessage("5 second time penalty for contact with another car"),
      { kind: "penalty", type: "time", cause: "contact" }, "temps : contact");
    eq(parseGameMessage("Drive-through penalty for exceeding your virtual energy"),
      { kind: "penalty", type: "driveThrough", cause: "virtualEnergy" }, "énergie virtuelle");
    eq(parseGameMessage("Drive-through penalty for disrespect of yellow flags"),
      { kind: "penalty", type: "driveThrough", cause: "yellowIgnored" }, "jaunes");
    eq(parseGameMessage("Drive-through penalty for disrespect of the safety car procedure"),
      { kind: "penalty", type: "driveThrough", cause: "safetyCar" }, "safety car");
    eq(parseGameMessage("10 second time penalty for rejoining the track in an unsafe way"),
      { kind: "penalty", type: "time", cause: "unsafeRejoin" }, "rejonction");
    eq(parseGameMessage("Drive-through penalty for dangerous driving"),
      { kind: "penalty", type: "driveThrough", cause: "dangerousDriving" }, "conduite dangereuse");
    eq(parseGameMessage("Drive-through penalty for disrespect of blue flags"),
      { kind: "penalty", type: "driveThrough", cause: "blueIgnored" }, "bleus inchangés");
    eq(penaltyCause("Unsafe Release"), "unsafeRelease", "flux d'événements : unsafe release");
    eq(penaltyCause("Virtual Energy"), "virtualEnergy", "flux d'événements : énergie virtuelle");
  }


  section("1.5 — place sur la grille au tour de formation");
  {
    const st = (pos: number, cp: number, cls: string, me = false) => ({ is_player: me, position: pos, class_position: cp, vehicle_class: cls });
    eq(gridSlot([st(1, 1, "GT3"), st(2, 2, "GT3", true)]), { p: 2, c: null }, "une classe : place au général seule");
    eq(gridSlot([st(1, 1, "Hyper"), st(5, 2, "GT3", true)]), { p: 5, c: 2 }, "multiclasse : place dans la classe en plus");
    eq(gridSlot([st(1, 1, "Hyper", true), st(5, 1, "GT3")]), { p: 1, c: null }, "même place au général et en classe : dite une fois");
    eq(gridSlot([st(0, 0, "GT3", true)]), null, "position inconnue : rien");
    eq(gridSlot([st(1, 1, "GT3")]), null, "pas de joueur : rien");
  }

  section("1.5 — appels de phares répétés");
  {
    const w = new HeadlightFlashWatch();
    const at = (nowS: number, on: boolean, o: { speedKmh?: number; inPits?: boolean } = {}) =>
      w.update({ nowS, headlights: on, speedKmh: o.speedKmh ?? 150, inPits: o.inPits ?? false });
    let fired = 0;
    for (let k = 0; k < 3; k++) fired += Number(at(k * 2, false)) + Number(at(k * 2 + 1, true));
    eq(fired, 0, "3 appels en 6 s : rien (signaler un dépassement est normal)");
    ok(!at(7, false) && at(8, true), "4e appel en 10 s : rappel");
    let again = 0;
    for (let k = 0; k < 8; k++) again += Number(at(20 + k * 2, false)) + Number(at(21 + k * 2, true));
    eq(again, 0, "pas de second rappel avant 2 min");
    w.reset();
    let pits = 0;
    for (let k = 0; k < 6; k++) pits += Number(at(k * 2, false, { inPits: true })) + Number(at(k * 2 + 1, true, { inPits: true }));
    eq(pits, 0, "dans les stands : rien");
    w.reset();
    let lit = 0;
    for (let k = 0; k < 20; k++) lit += Number(at(k, true));
    eq(lit, 0, "phares allumés en continu : rien");
  }

}
