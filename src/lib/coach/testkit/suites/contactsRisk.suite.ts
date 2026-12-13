/**
 * Suite « carte des contacts » et « pilotes à risque » (2026-12-13).
 *
 * Carte : contacts du joueur lus dans le fichier de résultats, situés dans le tour
 * (temps de tour et de secteurs, bornes du tracé) ; un contact qu'on ne sait pas situer
 * n'est jamais placé. Pilotes à risque : score de sécurité (D-69) pour tout le plateau,
 * et annonce radio d'un pilote qui touche souvent quand il est tout près.
 */

import { section, eq, ok, approx } from "../assert";
import { contactZones, isPlaced, locateContacts, playerContacts, type ContactSpot } from "@/lib/contactMap";
import { buildLocator, type LocatorBase } from "@/lib/eventLocator";
import { fieldSafety, riskyDrivers } from "@/lib/debrief/fieldSafety";
import {
  COOLDOWN_S,
  RiskyDriverWatch,
  raceFirstLap,
  carsNear,
  frequentInPast,
  type TrackCar,
} from "@/lib/engineer/riskyDrivers";
import { DEFAULT_EXTRAS, RADIO_EXTRAS } from "@/lib/radioSettings";
import type { LapRow, StreamEventRow } from "@/lib/api";

const inc = (et: number, text: string): StreamEventRow => ({ event_type: "Incident", et, text });

function lap(driver: string, n: number, et: number, time: number, s1: number | null = 30, s2: number | null = 30): LapRow {
  return {
    driver_name: driver,
    lap_num: n,
    position: 1,
    lap_time: time,
    s1,
    s2,
    s3: s1 != null && s2 != null ? time - s1 - s2 : null,
    top_speed: null,
    fuel: null,
    fuel_used: null,
    twfl: null,
    twfr: null,
    twrl: null,
    twrr: null,
    fcompound: "",
    rcompound: "",
    is_pit: false,
    is_valid: true,
    et,
  };
}

export function run(): void {
  section("contactMap : contacts du joueur");
  {
    const stream = [
      inc(100, "Me(1) reported contact (500.0) with another vehicle Bob(2)"),
      inc(100.4, "Bob(2) reported contact (480.0) with another vehicle Me(1)"),
      inc(100, "Me(1) reported contact (500.0) with another vehicle Bob(2)"),
      inc(200, "Ann(3) reported contact (1200.0) with another vehicle Me(1)"),
      inc(200.5, "Ann(3) reported contact (900.0) with another vehicle Me(1)"),
      inc(300, "Me(1) reported contact (50.0) with Immovable"),
      inc(400, "Bob(2) reported contact (50.0) with another vehicle Ann(3)"),
    ];
    const c = playerContacts(stream, "Me");
    eq(c.length, 3, "doublon exact, double signalement et contact des autres retirés");
    eq(c.map((x) => x.et), [100, 200, 300], "triés par heure");
    eq(c[1].other, "Ann", "contact signalé par l'autre seul : gardé, l'autre voiture nommée");
    eq(c[2].object, "Immovable", "contact avec un objet");
    eq(playerContacts(stream, ""), [], "sans nom de joueur : rien");
  }

  section("contactMap : placement honnête");
  {
    const base: LocatorBase = {
      course: "Test",
      outline: { points: [], dists: [], s1: 1000, s2: 2000 },
      length: 3000,
      corners: [{ dist: 480, label: "T1" }],
    };
    const laps = [lap("Me", 1, 0, 90), lap("Me", 2, 90, 90), lap("Me", 3, 180, 90, null, null)];
    const locate = buildLocator(base, laps, [
      { driver_name: "Me", best_lap_s1: null, best_lap_s2: null, best_lap_s3: null, finish_time: 270 },
    ]);
    const spots = locateContacts(
      [
        { et: 105, force: 300, other: "Bob", object: null },
        { et: 200, force: 300, other: "Bob", object: null },
        { et: -5, force: 300, other: "Bob", object: null },
      ],
      (et) => locate("Me", et, null),
    );
    eq(spots[0].lap, 2, "tour retrouvé par l'heure");
    approx(spots[0].dist ?? -1, 500, 1e-6, "milieu du S1 : 500 m (bornes du tracé)");
    eq(spots[0].corner, "T1", "repère officiel le plus proche");
    eq(spots[1].dist, null, "tour sans temps de secteurs ni meilleur tour : au prorata, donc non placé");
    eq(spots[1].lap, 3, "…mais le tour reste connu");
    eq(spots[2].dist, null, "avant le premier tour : non placé");
    ok(!isPlaced(spots[1]) && isPlaced(spots[0]), "isPlaced suit la méthode");
  }

  section("contactMap : zones où le joueur touche le plus");
  {
    const s = (dist: number | null, corner: string | null = null): ContactSpot => ({
      et: 0,
      force: 100,
      other: null,
      object: "Immovable",
      dist,
      lap: 1,
      corner,
      method: dist == null ? null : "sectors",
    });
    const z = contactZones([s(100, "T1"), s(120, "T1"), s(140), s(1600, "T5"), s(null)], 3000);
    eq(z.length, 2, "deux zones");
    eq(z[0].count, 3, "la plus chargée en premier");
    eq(z[0].corner, "T1", "repère le plus cité");
    approx(z[0].dist, 120, 1e-6, "centre moyen de la zone");
    eq(contactZones([s(10)], 0), [], "longueur inconnue : pas de zone");
  }

  section("fieldSafety : pilotes à risque");
  {
    const laps: LapRow[] = [];
    for (const d of ["Me", "Bob", "Ann", "Zed"]) for (let i = 1; i <= 10; i++) laps.push(lap(d, i, (i - 1) * 90, 90));
    const stream: StreamEventRow[] = [
      inc(10, "Bob(2) reported contact (6000.0) with another vehicle Ann(3)"),
      inc(20, "Bob(2) reported contact (6000.0) with another vehicle Me(1)"),
      inc(30, "Ann(3) reported contact (500.0) with another vehicle Bob(2)"),
      { event_type: "Penalty", et: 40, text: 'Zed received Drive Thru penalty, 0s, 0laps for "Speeding". Result: Pending' },
    ];
    const results = ["Me", "Bob", "Ann", "Zed"].map((n) => ({ driver_name: n, is_player: n === "Me" }));
    const all = fieldSafety(stream, results, laps);
    eq(all.length, 4, "un score par pilote classé");
    eq(all.find((d) => d.driver === "Me")?.safety.contacts, 0, "le joueur n'a rien signalé");
    const risky = riskyDrivers(all);
    eq(risky[0]?.driver, "Bob", "le moins bien noté en premier");
    ok(risky.every((d) => d.driver !== "Me"), "pilote propre : absent de la liste");
    ok((risky[0]?.safety.score ?? 100) < 80, "score sous le seuil");
    eq(risky.map((d) => d.driver), ["Bob", "Zed"], "drive-through reçu : 75, listé ; contact léger : non");
  }

  section("riskyDrivers : passé et séance en cours");
  {
    eq(frequentInPast({ name: "A", sessions: 10, hours: 2, car_contacts: 8, hard_contacts: 0 }), true, "8 contacts en 2 h : touche souvent");
    eq(frequentInPast({ name: "A", sessions: 10, hours: 10, car_contacts: 8, hard_contacts: 0 }), false, "8 contacts en 10 h : non");
    eq(frequentInPast({ name: "A", sessions: 2, hours: 0, car_contacts: 3, hard_contacts: 0 }), false, "moins de 4 contacts : non");
    eq(frequentInPast({ name: "A", sessions: 3, hours: 0, car_contacts: 4, hard_contacts: 0 }), true, "sans durée : par séance");
    eq(frequentInPast(undefined), false, "inconnu : non");

    const car = (driver: string, lap_dist: number, extra: Partial<TrackCar> = {}): TrackCar => ({
      driver,
      is_player: driver === "Me",
      in_pits: false,
      finish_status: 0,
      lap_dist,
      ...extra,
    });
    const cars = [car("Me", 10), car("Ahead", 50), car("Behind", 4980), car("Far", 1000), car("Pit", 20, { in_pits: true })];
    const near = carsNear(cars, 50, 5000);
    eq(near.map((n) => n.driver), ["Behind", "Ahead"], "le plus proche d'abord ; loin et stands exclus");
    ok(near[0].gapS < 0 && near[1].gapS > 0, "derrière (passage de la ligne) / devant");
    eq(carsNear(cars, 5, 5000), [], "trop lent : pas d'écart fiable");

    const w = new RiskyDriverWatch();
    w.setHistory([{ name: "Ahead", sessions: 5, hours: 1, car_contacts: 6, hard_contacts: 2 }]);
    eq(w.update(0, near), { driver: "Ahead", ahead: true, gapS: 0.8, reason: "past" }, "passé : annoncé devant");
    eq(w.update(10, near), null, "délai par pilote");
    for (let i = 0; i < 3; i++) w.noteContact("Behind", `k${i}`);
    w.noteContact("Behind", "k0");
    eq(w.reason("Behind"), "session", "trois contacts dans la séance : à risque");
    eq(w.update(11, near)?.driver, "Behind", "un autre pilote passe malgré le délai du premier");
    eq(w.update(COOLDOWN_S + 1, near)?.driver, "Ahead", "après le délai : de nouveau");
    w.reset();
    eq(w.reason("Behind"), null, "nouvelle séance : contacts en direct oubliés");
    eq(w.reason("Ahead"), "past", "…le passé reste");
  }

  section("riskyDrivers : réglage");
  {
    ok((RADIO_EXTRAS as readonly string[]).includes("riskyDrivers"), "interrupteur dans la Configuration");
    eq(DEFAULT_EXTRAS.riskyDrivers, false, "désactivé par défaut");
  }
  section("Pilotes à risque — premier tour de course ignoré");
  {
    const lap = (n: number) => ({ total_laps: n });
    ok(raceFirstLap({ session: { session: 10 }, standings: [lap(0), lap(0)] }), "course, personne n'a bouclé un tour");
    ok(!raceFirstLap({ session: { session: 10 }, standings: [lap(1), lap(0)] }), "le leader a bouclé un tour");
    ok(!raceFirstLap({ session: { session: 2 }, standings: [lap(0)] }), "essais : pas concerné");
    ok(!raceFirstLap({ session: null, standings: [] }), "hors séance");
  }
}
