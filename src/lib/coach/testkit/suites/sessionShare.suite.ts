/**
 * Suite « image à partager, parties reliées, anecdotes » : modèle de la carte
 * PNG d'une séance ou d'un tour, mémoire du lien masqué entre fichiers d'une
 * même course, mise en forme des anecdotes de carrière.
 */

import { section, eq, ok } from "../assert";
import type { LapRow, ResultRow, SessionDetail } from "@/lib/api";
import { bestLapNum, buildShareCard, shareFileName } from "@/lib/shareCard";
import { isLinkHidden, linkKey, partIndex, setLinkHidden, type SessionLinks } from "@/lib/sessionLinks";
import { factParams, sortFacts, type CareerFact } from "@/lib/careerFacts";

const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k);

const result = (o: Partial<ResultRow>): ResultRow =>
  ({
    id: 1,
    driver_name: "Moi",
    is_player: false,
    car_type: "",
    car_class: "Hyper",
    unique_car_name: "Peugeot 9x8",
    position: 1,
    class_position: 1,
    grid_pos: 0,
    laps_count: 3,
    best_lap: null,
    best_lap_s1: null,
    best_lap_s2: null,
    best_lap_s3: null,
    abs_best_s1: null,
    abs_best_s2: null,
    abs_best_s3: null,
    optimal_lap: null,
    std_dev: null,
    ...o,
  }) as ResultRow;

const lap = (n: number, time: number | null, o: Partial<LapRow> = {}): LapRow =>
  ({
    driver_name: "Moi",
    lap_num: n,
    position: 3,
    lap_time: time,
    s1: 30,
    s2: 40,
    s3: time != null ? time - 70 : null,
    top_speed: 301.4,
    fcompound: "Medium",
    is_pit: false,
    is_valid: true,
    et: null,
    ...o,
  }) as LapRow;

const detail = (type: string, results: ResultRow[], laps: LapRow[]): SessionDetail =>
  ({
    session: { id: 9, session_type: type, track: "Spa", track_course: "Circuit de Spa-Francorchamps", setting: "Multiplayer", timestamp: 1780950105 },
    siblings: [],
    results,
    laps,
    stream: [],
  }) as unknown as SessionDetail;

export function run() {
  section("Partage — carte de séance");
  {
    const me = result({
      is_player: true,
      position: 3,
      class_position: 2,
      grid_pos: 8,
      laps_count: 3,
      best_lap: 120.5,
      best_lap_s1: 30,
      best_lap_s2: 40,
      best_lap_s3: 50.5,
      abs_best_s1: 30,
      abs_best_s2: 39.8,
      abs_best_s3: 50.5,
      optimal_lap: 120.3,
      std_dev: 0.5,
    });
    const other = result({ id: 2, driver_name: "Autre", position: 1 });
    const laps = [lap(1, 125), lap(2, 120.5), lap(3, 121, { is_pit: true }), lap(1, 119, { driver_name: "Autre" })];
    const m = buildShareCard(detail("Race", [other, me], laps), "session", t, { date: "08/06/2026" })!;
    eq(m.title, "Circuit de Spa-Francorchamps", "titre = tracé");
    eq(m.headline.value, "P3", "course : position en titre");
    ok(m.kicker.includes("SHARE.TYPE.RACE") && m.kicker.includes("SHARE.ONLINE"), "type et en ligne");
    eq(m.subtitle, "Peugeot 9x8 · Hyper", "voiture et classe");
    ok(m.stats.some((s) => s.label === "share.bestLap" && s.value === "2:00.500"), "meilleur tour");
    ok(m.stats.some((s) => s.label === "share.classResult" && s.value === "P2/2"), "place en classe");
    ok(m.stats.some((s) => s.label === "share.gained" && s.value === "+5"), "places gagnées");
    eq(m.stats.length <= 5, true, "5 chiffres au plus");
    eq(m.sectors.map((s) => s.best), [true, false, true], "secteurs records marqués");
    eq(buildShareCard(detail("Race", [other], laps), "session", t), null, "sans joueur : rien");
    const q = buildShareCard(detail("Qualify", [me], laps), "session", t)!;
    eq(q.headline.label, "share.bestLap", "qualif : meilleur tour en titre");
  }

  section("Partage — carte d'un tour");
  {
    const me = result({ is_player: true, abs_best_s1: 30, abs_best_s2: 40, abs_best_s3: 50.5 });
    const laps = [lap(1, 125), lap(2, 120.5), lap(3, 118, { is_valid: false }), lap(4, null)];
    eq(bestLapNum(laps), 2, "meilleur tour valide (invalide ignoré)");
    const best = buildShareCard(detail("Practice1", [me], laps), "lap", t)!;
    ok(best.headline.label.includes('"n":2'), "tour 2 par défaut");
    eq(best.headline.value, "2:00.500", "chrono du tour");
    eq(best.stats[0].value, "share.isBest", "c'est le meilleur");
    ok(best.stats.some((s) => s.value === "301 km/h"), "vitesse de pointe");
    const l1 = buildShareCard(detail("Practice1", [me], laps), "lap", t, { lapNum: 1 })!;
    eq(l1.stats[0].value, "+4.500", "écart au meilleur");
    const inv = buildShareCard(detail("Practice1", [me], laps), "lap", t, { lapNum: 3 })!;
    ok(inv.stats.some((s) => s.value === "share.invalid"), "tour invalide signalé");
    eq(inv.stats[0].value, "-2.500", "invalide plus rapide : écart négatif");
    eq(buildShareCard(detail("Practice1", [me], laps), "lap", t, { lapNum: 4 }), null, "tour sans chrono : rien");
    eq(shareFileName("Circuit de Spa-Francorchamps", 1780950105, "session"), "lmu-circuit-de-spa-francorchamps-2026-06-08.png", "nom de fichier");
    eq(shareFileName("Autódromo São Paulo", 0, "lap", 7), "lmu-autodromo-sao-paulo-date-tour7.png", "accents retirés, tour");
  }

  section("Parties reliées — lien masqué réversible");
  {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    eq(linkKey([1137, 1136]), "1136+1137", "clé indépendante de l'ordre");
    eq(isLinkHidden([1136, 1137], store), false, "visible par défaut");
    setLinkHidden([1137, 1136], true, store);
    eq(isLinkHidden([1136, 1137], store), true, "masqué");
    setLinkHidden([1136, 1137], false, store);
    eq(isLinkHidden([1136, 1137], store), false, "réaffiché");
    mem.set("sessionLinks.hidden", "pas du json");
    eq(isLinkHidden([1, 2], store), false, "mémoire illisible : visible");
    const links = { parts: [{ session_id: 5 }, { session_id: 6 }] } as unknown as SessionLinks;
    eq(partIndex(links, 6), 2, "rang de la partie");
    eq(partIndex(links, 7), 0, "hors groupe");
  }

  section("Anecdotes de carrière — mise en forme");
  {
    const f = (kind: string, o: Partial<CareerFact> = {}): CareerFact =>
      ({ kind, session_id: null, timestamp: 0, track: "", text: "", value: 0, value2: 0, ...o }) as CareerFact;
    const sorted = sortFacts([f("distance"), f("bestComeback"), f("favoriteCar")]);
    eq(sorted.map((x) => x.kind), ["bestComeback", "favoriteCar", "distance"], "ordre d'affichage");
    const c = factParams(f("bestComeback", { track: "Spa", value: 12, value2: 6 }), "fr");
    eq([c.from, c.to, c.places], [12, 6, 6], "remontée P12 → P6");
    const d = factParams(f("distance", { value: 1234.4, value2: 7.26 }), "en");
    eq([d.km, d.hours], ["1,234", "7.3"], "distance et heures arrondies");
    const r = factParams(f("mostRegular", { value: 99.123, value2: 14 }), "en");
    eq([r.pct, r.laps], ["99.1", 14], "régularité");
  }
}
