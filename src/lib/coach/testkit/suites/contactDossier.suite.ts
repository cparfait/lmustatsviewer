/**
 * Suite « dossier d'un contact » : faits des secondes d'avant le choc
 * (autre voiture, rapprochement, frein, drapeau bleu, hors piste).
 */

import { section, eq, ok } from "../assert";
import type { LiveData, NearbyCar } from "@/lib/api";
import { buildContactDossiersText, ContactWatch } from "@/lib/contactDossier";
import { EventDetector } from "@/lib/liveEvents";

function frame(o: { speed?: number; brake?: number; flag?: number; off?: number; near?: NearbyCar[]; impact?: number; calibrated?: boolean }): LiveData {
  return {
    connected: true,
    paused: false,
    session: { track: "Spa", session: 10, session_time: 100, end_et: 3600, max_laps: 0, num_vehicles: 2, track_length: 7000, game_phase: 5 },
    player: { total_laps: 2, flag: o.flag ?? 0 },
    telemetry: {
      speed_kmh: o.speed ?? 150,
      brake: o.brake ?? 0,
      last_impact_magnitude: o.impact ?? 0,
      wheels: [0, 1, 2, 3].map((i) => ({ surface: i < (o.off ?? 0) ? 2 : 0 })),
    },
    extended: { track_limits: 0 },
    nearby: o.near ?? [],
    spotter_calibrated: o.calibrated ?? true,
    standings: [
      { driver: "Me", is_player: true, in_pits: false, vehicle_class: "GT3", class_position: 3, total_laps: 2, lap_dist: 1234, id: 0 },
      { driver: "Rival", is_player: false, in_pits: false, vehicle_class: "GT3", class_position: 2, total_laps: 2, lap_dist: 1240, id: 7 },
    ],
  } as unknown as LiveData;
}

export function run(): void {
  section("dossier d'un contact");
  {
    // 20 trames par seconde pendant 2 s : la voiture 7 arrive par derrière à 10 m/s
    // (36 km/h), je freine depuis 0,4 s, drapeau bleu depuis 1,5 s.
    const w = new ContactWatch();
    for (let i = 0; i <= 40; i++) {
      const t = i * 50;
      const gap = 21 - (t / 1000) * 10; // 21 m → 1 m
      w.push(frame({ brake: t >= 1600 ? 0.8 : 0, flag: t >= 500 ? 6 : 0, near: [{ id: 7, lat: 0, lon: -gap, dv: 10 }] }), t);
    }
    const d = w.dossier(frame({}).standings)!;
    eq(d.other, "Rival", "autre voiture : la plus proche, nommée par son id");
    eq(d.where, "behind", "elle arrivait derrière");
    eq(d.closingKmh, 36, "rapprochement : 10 m/s = 36 km/h");
    eq(d.brakingS, 0.4, "frein tenu depuis 0,4 s");
    eq(d.blueS, 2, "drapeau bleu depuis 1,5 s (arrondi)");
    eq(d.offTrack, false, "pas hors piste");
    eq(d.speedKmh, 150, "vitesse au choc");
  }
  {
    // Personne à moins de 8 m, roues dehors 0,5 s avant, pas de frein, pas de bleu.
    const w = new ContactWatch();
    for (let i = 0; i <= 20; i++) w.push(frame({ off: i === 10 ? 2 : 0, near: [{ id: 7, lat: 0, lon: 25, dv: 0 }] }), i * 50);
    const d = w.dossier([])!;
    eq(d.other, undefined, "voiture trop loin : pas d'autre voiture");
    eq(d.where, undefined, "ni de position");
    eq(d.brakingS, 0, "ne freinait pas");
    eq(d.blueS, undefined, "pas de drapeau bleu");
    eq(d.offTrack, true, "deux roues dehors dans la seconde d'avant");
  }
  {
    // Sur le côté, repère pas encore calibré : « à côté », pas gauche/droite.
    const w = new ContactWatch();
    w.push(frame({ calibrated: false, near: [{ id: 7, lat: 2, lon: 0.5, dv: 0 }] }), 0);
    eq(w.dossier([])?.where, "side", "côté inconnu tant que le repère n'est pas calibré");
    const w2 = new ContactWatch();
    w2.push(frame({ near: [{ id: 7, lat: -2, lon: 0.5, dv: 0 }] }), 0);
    eq(w2.dossier([])?.where, "left", "calibré : à gauche");
  }
  {
    // Les trames de plus de 5 s sont oubliées.
    const w = new ContactWatch();
    w.push(frame({ flag: 6 }), 0);
    w.push(frame({ flag: 6 }), 6000);
    eq(w.dossier([])?.blueS, 0, "drapeau bleu : seulement ce qui reste des 5 dernières secondes");
  }
  {
    // Le détecteur d'événements joint le dossier au contact.
    const det = new EventDetector();
    det.push(frame({ impact: 0 }), 0);
    const evs = det.push(frame({ impact: 4000, brake: 1, near: [{ id: 7, lat: 0, lon: 3, dv: -5 }] }), 50);
    const c = evs.find((e) => e.kind === "contact");
    ok(!!c?.dossier, "contact : dossier joint");
    eq(c?.dossier?.where, "ahead", "voiture devant");
  }
  section("dossier d'un contact : rubrique du Coach IA");
  {
    eq(buildContactDossiersText([{ lap: 3, value: 2000 }]), "", "contacts sans dossier : rien");
    const txt = buildContactDossiersText([
      { lap: 12, value: 4000, dossier: { other: "Rival", where: "behind", closingKmh: 28, speedKmh: 142, brakingS: 0.4, blueS: 6, offTrack: false } },
      { lap: 5, value: 1800, dossier: { speedKmh: 90, brakingS: 0, offTrack: true } },
    ]);
    ok(txt.startsWith("## Contact facts recorded live"), "titre de rubrique");
    ok(/do not assign blame/.test(txt), "consigne : pas de verdict sur la faute");
    ok(txt.indexOf("- L5") < txt.indexOf("- L12"), "dans l'ordre des tours");
    ok(txt.includes("with Rival (car behind); closing speed +28 km/h; your speed 142 km/h; you had been braking for 0.4 s; blue flag shown to you for 6 s"), "faits du contact avec Rival");
    ok(txt.includes("no car within 8 m") && txt.includes("you were not braking") && txt.includes("two wheels off track"), "contact seul, hors piste");
    const many = buildContactDossiersText(Array.from({ length: 11 }, (_, k) => ({ lap: k + 1, value: k * 100, dossier: { speedKmh: 100, brakingS: 0, offTrack: false } })));
    eq(many.split("\n").filter((l) => l.startsWith("- L")).length, 8, "8 dossiers au plus");
    ok(many.includes("… (3 more, lighter)"), "les plus légers résumés");
    ok(!many.includes("- L1:") && !many.includes("- L3 "), "les plus légers écartés");
  }

}
