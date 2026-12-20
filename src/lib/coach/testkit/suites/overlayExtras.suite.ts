/**
 * Suite « options d'overlays » : feux de départ, limite dans la voie des stands,
 * gomme de chaque voiture, compteurs par classe, delta multi-références, radar
 * (voiture qui arrive vite), carte zoomée, notes de piste, fin de course au temps.
 */

import { section, eq, ok, approx } from "../assert";
import { computeStrategy } from "@/lib/strategy";
import type { LiveData, LiveStanding } from "@/lib/api";
import {
  DeltaRefRecorder,
  addTrackNote,
  classCounts,
  classLanes,
  closingThreats,
  compoundShort,
  compoundTypeLetter,
  finishEstimate,
  spokenNoteDue,
  inView,
  parseTrackNotes,
  pitBoxDistance,
  pitSpeedView,
  startLightsView,
  tyreTempColor,
  upcomingNote,
  zoomProject,
} from "@/lib/overlayExtras";
import { HazardWatch } from "@/lib/engineer/hazards";
import { RejoinWatch, type RejoinCar } from "@/lib/engineer/rejoin";

const car = (o: Partial<LiveStanding>): LiveStanding =>
  ({
    position: 1,
    class_position: 1,
    driver: "X",
    vehicle_name: "Car",
    vehicle_class: "GT3",
    last_lap_time: 100,
    best_lap_time: 100,
    time_behind_leader: 0,
    laps_behind_leader: 0,
    time_behind_next: 0,
    is_player: false,
    in_pits: false,
    total_laps: 5,
    num_pitstops: 0,
    pos_x: 0,
    pos_z: 0,
    lap_dist: 0,
    finish_status: 0,
    ...o,
  }) as LiveStanding;

export function run(): void {
  section("overlayExtras — feux de départ");
  {
    const f = { game_phase: 4, yellow_flag_state: 0, sector_flags: [0, 0, 0] as [number, number, number], start_light: 3, num_red_lights: 5 };
    eq(startLightsView(f), { lit: 3, total: 5, green: false }, "3 feux sur 5 pendant le compte à rebours");
    eq(startLightsView({ ...f, start_light: 6 })?.green, true, "au-delà du total : vert");
    eq(startLightsView({ ...f, game_phase: 5 }), null, "en course : rien");
    eq(startLightsView({ ...f, game_phase: 5 }, true)?.green, true, "juste après le vert : feux verts");
    eq(startLightsView({ ...f, num_red_lights: 0 }), null, "sans feux connus : rien");
    eq(startLightsView(null), null, "sans drapeaux : rien");
  }

  section("overlayExtras — limite de vitesse dans la voie");
  {
    const base = {
      extended: { pit_speed_limit: 60 / 3.6 } as LiveData["extended"],
      telemetry: { speed_kmh: 63 } as LiveData["telemetry"],
      player: { pit_state: 2 } as LiveData["player"],
      standings: [car({ is_player: true })],
    };
    const v = pitSpeedView(base);
    eq(v?.limitKmh, 60, "limite en km/h");
    eq(v?.over, true, "63 > 60 : excès");
    eq(pitSpeedView({ ...base, telemetry: { speed_kmh: 60.3 } as LiveData["telemetry"] })?.over, false, "tolérance 0,5 km/h");
    eq(pitSpeedView({ ...base, player: { pit_state: 0 } as LiveData["player"] }), null, "en piste : rien");
    eq(pitSpeedView({ ...base, extended: { pit_speed_limit: 0 } as LiveData["extended"] }), null, "limite inconnue : rien");
  }

  section("overlayExtras — gomme de chaque voiture");
  {
    eq(compoundShort({ front_compound: "Medium", rear_compound: "Medium" }), "M", "même gomme : une lettre");
    eq(compoundShort({ front_compound: "Soft", rear_compound: "Medium" }), "S/M", "gommes différentes");
    eq(compoundShort({ front_compound: "Wet", rear_compound: "Wet" }), "W", "pluie");
    eq(compoundShort({}), "", "inconnue : rien");
    eq(compoundShort({ front_compound: "", rear_compound: "Hard" }), "H", "une seule connue");
    eq([0, 1, 2, 3].map(compoundTypeLetter), ["S", "M", "H", "W"], "type lu en mémoire : lettre");
    eq(compoundTypeLetter(7), "", "type inconnu : rien");
    eq(compoundTypeLetter(null), "", "absent : rien");
  }

  section("overlayExtras — compteurs par classe");
  {
    const list = [
      car({ position: 1, vehicle_class: "Hyper" }),
      car({ position: 2, vehicle_class: "GT3", is_player: true }),
      car({ position: 3, vehicle_class: "GT3", in_garage: true }),
      car({ position: 4, vehicle_class: "GT3", finish_status: 2 }),
      car({ position: 5, vehicle_class: "Hyper" }),
    ];
    const c = classCounts(list);
    eq(c.map((x) => x.cls), ["Hyper", "GT3"], "ordre : meilleure position de la classe");
    eq(c[1], { cls: "GT3", active: 1, total: 3, mine: true }, "GT3 1/3, classe du joueur");
    eq(c[0].active, 2, "Hyper 2/2");
  }

  section("overlayExtras — carte par classe");
  {
    const list = [
      car({ position: 1, vehicle_class: "Hyper", class_position: 1, lap_dist: 3500 }),
      car({ position: 2, vehicle_class: "GT3", class_position: 1, lap_dist: 700, is_player: true }),
      car({ position: 3, vehicle_class: "GT3", class_position: 2, lap_dist: 6999, in_pits: true }),
      car({ position: 4, vehicle_class: "GT3", class_position: 3, in_garage: true }),
      car({ position: 5, vehicle_class: "Hyper", class_position: 2, finish_status: 2 }),
    ];
    const lanes = classLanes(list, 7000);
    eq(lanes.map((l) => l.cls), ["Hyper", "GT3"], "classes dans l'ordre de leur meilleure position");
    eq(lanes[0].cars.length, 1, "abandon écarté");
    eq(lanes[0].cars[0].at, 0.5, "mi-tour");
    eq(lanes[1].cars.length, 2, "garage écarté, stands gardés");
    ok(lanes[1].mine && lanes[1].cars[lanes[1].cars.length - 1].player, "ma voiture dessinée en dernier (au-dessus)");
    eq(classLanes(list, 7000, false)[1].cars.length, 1, "sans les voitures aux stands");
    eq(classLanes(list, 0), [], "longueur inconnue : rien");
  }

  section("overlayExtras — delta multi-références");
  {
    const r = new DeltaRefRecorder();
    const lap = (n: number, len: number, inPits = false, lastLap = 0) => {
      for (let i = 1; i <= 100; i++) r.push({ lap: n, dist: i * 10, time: (i / 100) * len, inPits, lastLap });
    };
    lap(0, 100); // tour pris en route : ignoré
    lap(1, 100, false, 100); // passe la ligne : le tour 0 est ignoré
    ok(r.session === null, "le tour pris en route ne sert pas de référence");
    lap(2, 98, false, 100); // le tour 1 (100 s) est bouclé
    eq(r.session?.lapTime, 100, "meilleur de la séance = 100");
    lap(3, 105, false, 98); // le tour 2 (98 s) est bouclé
    eq(r.session?.lapTime, 98, "meilleur de la séance = 98");
    eq(r.last?.lapTime, 98, "dernier tour = 98");
    approx(r.delta("session", 500, 50) ?? NaN, 1, 1e-6, "à mi-tour en 50 s : +1 s sur 98");
    // Passage aux stands : nouveau relais.
    r.push({ lap: 4, dist: 5, time: 0.1, inPits: true, lastLap: 105 });
    eq(r.stint, null, "nouveau relais après les stands");
    eq(r.session?.lapTime, 98, "la séance garde son meilleur");
    eq(r.last, null, "le tour fini dans la voie (tour d'entrée) ne sert pas de référence");
    eq(r.delta("stint", 500, 50), null, "pas encore de meilleur de relais");
  }

  section("overlayExtras — radar : voiture qui arrive vite");
  {
    const th = closingThreats([
      { id: 1, lat: 0, lon: -20, dv: 10 }, // 2 s
      { id: 2, lat: 1, lon: -20, dv: 4 }, // trop lent
      { id: 3, lat: -1, lon: -50, dv: 10 }, // 5 s : trop loin
      { id: 4, lat: 0, lon: -10, dv: 12 }, // 0,8 s
    ]);
    eq(th.map((x) => x.id), [4, 1], "seulement les rapides et proches, la plus pressante d'abord");
    eq(closingThreats(undefined), [], "sans données : rien");
  }

  section("overlayExtras — carte zoomée");
  {
    const p = zoomProject((q) => [q[0], q[1]], [100, 100], 300, 4);
    eq(p([100, 100]), [150, 150], "le joueur au centre");
    eq(p([110, 100]), [190, 150], "10 px à droite → 40 px");
    ok(!inView(p([200, 100]), 300), "hors de la vue zoomée");
  }

  section("overlayExtras — notes de piste");
  {
    const m = parseTrackNotes(JSON.stringify({ Spa: [{ dist: 900, text: "Eau Rouge plein" }, { dist: 100, text: "  T1 freine 100  " }, { dist: -5, text: "x" }, { dist: 50, text: " " }] }));
    eq(m.Spa.map((n) => n.dist), [100, 900], "triées, invalides écartées");
    eq(m.Spa[0].text, "T1 freine 100", "texte nettoyé");
    eq(parseTrackNotes("pas du json"), {}, "JSON cassé : vide");
    eq(upcomingNote(m.Spa, 700, 7000)?.note.dist, 900, "200 m avant : note affichée");
    eq(upcomingNote(m.Spa, 600, 7000), null, "300 m avant : pas encore");
    eq(upcomingNote(m.Spa, 920, 7000)?.inM, -20, "juste passée : encore affichée");
    eq(upcomingNote(m.Spa, 6900, 7000)?.note.dist, 100, "la ligne passée : note du début du tour");
    const added = addTrackNote(m.Spa, { dist: 905.4, text: "Raidillon" });
    eq(added.map((n) => n.text), ["T1 freine 100", "Raidillon"], "remplace une note à moins de 10 m");
    // Dites à la radio : 50 m/s → 150 m d'anticipation, une fois par tour.
    const said = new Map<number, number>();
    eq(spokenNoteDue(m.Spa, 700, 7000, 50, 3, said), null, "200 m avant à 180 km/h : trop tôt");
    eq(spokenNoteDue(m.Spa, 760, 7000, 50, 3, said)?.text, "Eau Rouge plein", "140 m avant : dite");
    eq(spokenNoteDue(m.Spa, 885, 7000, 50, 3, said), null, "15 m avant : trop tard");
    said.set(900, 3);
    eq(spokenNoteDue(m.Spa, 760, 7000, 50, 3, said), null, "déjà dite à ce tour");
    eq(spokenNoteDue(m.Spa, 760, 7000, 50, 4, said)?.dist, 900, "tour suivant : redite");
    eq(spokenNoteDue(m.Spa, 6900, 7000, 80, 4, said)?.dist, 100, "200 m avant, la ligne entre les deux : note du début du tour");
  }

  section("overlayExtras — fin de course au temps");
  {
    const session = { track: "X", session: 10, session_time: 1000, end_et: 1000 + 260, max_laps: 2147483647, num_vehicles: 2, track_length: 1000, game_phase: 5 };
    const leader = car({ position: 1, lap_dist: 500, last_lap_time: 100, best_lap_time: 100 });
    const me = car({ position: 2, is_player: true, lap_dist: 400, last_lap_time: 100, best_lap_time: 100 });
    const tel = { fuel_consumption: 3.2 } as LiveData["telemetry"];
    // Leader : ligne à 50, 150, 250, 350 → drapeau à 350 (premier passage après 260).
    // Moi : ligne à 60, 160, 260, 360 → 4 passages ; calcul naïf ceil(260/100) = 3.
    const f = finishEstimate({ session, standings: [leader, me], telemetry: tel });
    eq(f?.lapsLeft, 4, "4 tours à boucler");
    eq(f?.extraLap, true, "+1 tour probable");
    eq(f?.tight, false, "le leader passe la ligne 10 s avant la fin : pas serré");
    eq(finishEstimate({ session: { ...session, end_et: 1000 + 252 }, standings: [leader, me], telemetry: tel })?.tight, true, "2 s près : serré");
    eq(f?.fuelPerLap, 3.2, "carburant d'un tour");
    eq(f?.leaderLapsLeft, 4, "leader : lignes à 50, 150, 250, 350 → 4 tours");
    approx(f?.fuelNeeded ?? 0, 11.52, 1e-9, "besoin : 0,6 tour + 3 tours × 3,2 L");
    eq(f?.fuelMargin, null, "niveau inconnu : pas de marge");
    const fm = finishEstimate({ session, standings: [leader, me], telemetry: { fuel_consumption: 3.2, fuel: 10 } as LiveData["telemetry"] });
    approx(fm?.fuelMargin ?? 0, -1.52, 1e-9, "10 L à bord : il en manque 1,52");
    const f2 = finishEstimate({ session: { ...session, end_et: 1000 + 220 }, standings: [leader, me], telemetry: tel });
    eq(f2?.lapsLeft, 3, "220 s : drapeau du leader à 250, moi à 260 → 3 tours");
    eq(f2?.extraLap, false, "pas de tour en plus");
    // Même calcul pour la stratégie : tours comptés sans surplus, marge à part.
    const strat = (end: number, st = [leader, me], o = {}) =>
      computeStrategy({ ...session, end_et: 1000 + end, ...o }, { last_lap_time: 100, best_lap_time: 100 } as LiveData["player"], { fuel_consumption: 3.2, fuel: 10 } as LiveData["telemetry"], 0, st);
    eq(strat(260)?.sessionLapsLeft, 4, "stratégie : 4 tours, comme le widget");
    approx(strat(260)?.lapsToCover ?? 0, 4.1, 1e-9, "à couvrir : 3,6 tours + 0,5 de marge");
    approx(strat(260)?.fuelNeeded ?? 0, 13.12, 1e-9, "essence : marge comprise");
    eq(strat(248)?.sessionLapsLeft, 3, "leader à 2 s du drapeau : 3 tours prévus");
    approx(strat(248)?.lapsToCover ?? 0, 4.1, 1e-9, "mais un tour de plus est couvert");
    const solo = car({ position: 1, is_player: true, lap_dist: 300, last_lap_time: 100.1, best_lap_time: 100.1 });
    eq(strat(260, [solo])?.sessionLapsLeft, 3, "je suis leader : lignes à 70, 170, 270 → 3 tours");
    eq(strat(260, [])?.sessionLapsLeft, 4, "positions inconnues : ancien calcul prudent");
    // Course aux tours : 30 passages, mais 0,4 tour déjà fait — la distance part d'ici (audit 2026-12-19, C-1).
    eq([strat(260, [leader, me], { max_laps: 30 })?.sessionLapsLeft, strat(260, [leader, me], { max_laps: 30 })?.lapsToCover], [30, 29.6], "course aux tours : distance depuis la place en piste");
    eq(finishEstimate({ session: { ...session, max_laps: 30 }, standings: [leader, me], telemetry: tel }), null, "course aux tours : rien");
    eq(finishEstimate({ session: { ...session, session: 5 }, standings: [leader, me], telemetry: tel }), null, "qualif : rien");
  }

  section("pneus : fenêtre de température du jeu");
  {
    eq(tyreTempColor(70, 85), "#4ade80", "−15 °C : encore dans la fenêtre");
    eq(tyreTempColor(65, 85), "#60a5fa", "trop froid");
    eq(tyreTempColor(100, 85), "#facc15", "+15 °C : chaud");
    eq(tyreTempColor(110, 85), "#f87171", "+25 °C : trop chaud");
    eq(tyreTempColor(100, null), "#facc15", "sans donnée : échelle fixe");
    eq(tyreTempColor(50, 0), "#60a5fa", "optimum nul ignoré");
  }

  section("overlayExtras — distance jusqu'au stand");
  {
    const lane = (o: { pit_state?: number; pit_lap_dist?: number; lap_dist?: number; L?: number }) => ({
      extended: { pit_speed_limit: 60 / 3.6 } as LiveData["extended"],
      telemetry: { speed_kmh: 58 } as LiveData["telemetry"],
      player: { pit_state: o.pit_state ?? 2, pit_lap_dist: o.pit_lap_dist ?? 0 } as LiveData["player"],
      standings: [car({ is_player: true, lap_dist: o.lap_dist ?? 4800 })],
      session: { track_length: o.L ?? 5000 } as LiveData["session"],
    });
    eq(pitBoxDistance(lane({ pit_lap_dist: 4950 })), 150, "emplacement du jeu, 150 m devant");
    eq(pitBoxDistance(lane({ pit_lap_dist: 100 })), 300, "emplacement par-delà la ligne");
    eq(pitBoxDistance(lane({}), 4900), 100, "sans le jeu : emplacement appris par l'ingénieur");
    eq(pitBoxDistance(lane({ pit_lap_dist: 4950 }), 4900), 150, "le jeu passe avant l'appris (comme le décompte vocal)");
    eq(pitBoxDistance(lane({})), null, "emplacement inconnu : rien");
    eq(pitBoxDistance(lane({ pit_lap_dist: 4700 })), null, "emplacement dépassé : rien");
    eq(pitBoxDistance(lane({ pit_lap_dist: 1500, lap_dist: 200, L: 13600 })), null, "à plus de 1 000 m : rien");
    eq(pitBoxDistance(lane({ pit_state: 4, pit_lap_dist: 4950 })), null, "en sortie : rien");
    eq(pitSpeedView(lane({ pit_lap_dist: 4950 }))?.boxM, 150, "vue de la voie : distance jointe");
    eq(pitSpeedView(lane({ pit_lap_dist: 4950 }))?.limitKmh, 60, "limite inchangée");
  }

  section("overlayExtras — voitures lentes ou arrêtées devant (HazardWatch.slowAhead)");
  {
    const hc = (id: number, lap_dist: number, o: Partial<{ is_player: boolean; in_pits: boolean; finish_status: number }> = {}) => ({
      id, driver: `d${id}`, vehicle_class: "GT3", is_player: false, in_pits: false, finish_status: 0, lap_dist, ...o,
    });
    const me = hc(0, 1000, { is_player: true });
    const w = new HazardWatch();
    // d1 arrêtée à 400 m, d2 lente (10 m/s) à 900 m, d3 rapide, d4 aux stands, d5 derrière.
    const frame = (tS: number) => [me, hc(1, 1400), hc(2, 1900 + 10 * tS), hc(3, 2500 + 70 * tS), hc(4, 1300, { in_pits: true }), hc(5, 800)];
    w.update(0, frame(0), 5000, 60);
    eq(w.slowAhead(0, 1000, 5000), [], "première vue : vitesse inconnue, rien");
    w.update(0.5, frame(0.5), 5000, 60);
    w.update(1.5, frame(1.5), 5000, 60);
    const v = w.slowAhead(1.5, 1000, 5000);
    eq(v.map((c) => c.driver), ["d1", "d2"], "arrêtée puis lente, de la plus proche à la plus loin");
    eq(v[0].stopped, false, "immobile depuis 1,5 s : lente, pas encore arrêtée");
    approx(v[1].speedKmh, 36, 0.5, "vitesse de la lente");
    w.update(3.5, frame(3.5), 5000, 60);
    eq(w.slowAhead(3.5, 1000, 5000)[0]?.stopped, true, "immobile 3 s : arrêtée (même seuil que l'annonce)");
    eq(w.slowAhead(3.5, 1000, 5000, 300), [], "portée réduite : rien");
    // Lecture seule : l'annonce de l'ingénieur reste due après plusieurs lectures.
    const a = new HazardWatch();
    a.update(0, [me, hc(1, 1400)], 5000, 60);
    a.update(2, [me, hc(1, 1401)], 5000, 60);
    a.slowAhead(2, 1000, 5000);
    a.slowAhead(2, 1000, 5000);
    eq(a.update(3.5, [me, hc(1, 1401)], 5000, 60)[0]?.kind, "stopped", "slowAhead ne consomme pas l'annonce vocale");
  }

  section("overlayExtras — retour en piste (RejoinWatch.view)");
  {
    const L = 5000;
    const cars = (other: number): RejoinCar[] => [
      { id: 1, driver: "Moi", is_player: true, in_pits: false, finish_status: 0, lap_dist: 500 },
      { id: 2, driver: "Lui", is_player: false, in_pits: false, finish_status: 0, lap_dist: other },
    ];
    const w = new RejoinWatch();
    w.update(0, cars(200), 5, L);
    eq(w.view, null, "arrêté depuis peu : rien");
    w.update(1, cars(250), 5, L);
    eq(w.update(2.5, cars(325), 5, L), true, "voix : attends (inchangé)");
    eq(w.view?.kind, "wait", "écran : attends");
    if (w.view?.kind === "wait") {
      eq(w.view.driver, "Lui", "voiture qui arrive");
      approx(w.view.etaS ?? 0, 175 / (50 - 5), 0.05, "arrivée prévue (s)");
    }
    w.update(4, cars(400), 30, L);
    eq(w.view, null, "reparti : rien");
    const calm = new RejoinWatch();
    calm.update(0, cars(4000), 5, L);
    calm.update(1, cars(4050), 5, L);
    eq(calm.update(3, cars(4150), 5, L), false, "voix : rien (inchangé)");
    eq(calm.view?.kind, "clear", "écran : voie libre");
  }
}
