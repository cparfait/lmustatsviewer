/**
 * Annonces de course : place tenue avant d'être dite, résumé de reprise du volant,
 * virages muets (commandes vocales, zone, mémoire par circuit).
 */

import { eq, ok, section } from "../assert";
import { HOLD_S, PositionHold } from "@/lib/engineer/positionHold";
import { MAX_WORDS, classNeighbourGaps, takeoverItems, takeoverPhrase, type TakeoverInput } from "@/lib/engineer/takeoverBrief";
import { cornerHere, findCorner, inMutedZone, parseCornerCommand, trackCornerList } from "@/lib/engineer/cornerMute";
import { mutedCornerBusy, noteMutedCornerFrame, useMutedCorners } from "@/lib/engineer/mutedCornerStore";
import { normalize, route } from "@/lib/engineer/router";
import type { LiveStanding } from "@/lib/api";
import type { Pt } from "@/lib/trackMapGeom";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";

/** Traducteur minimal sur un bundle (gabarits `{{x}}`). */
function trOf(bundle: unknown) {
  const live = (bundle as { live: Record<string, string> }).live;
  return (key: string, vars?: Record<string, unknown>) => {
    const raw = live[key.replace(/^live\./, "")] ?? key;
    return raw.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars?.[k] ?? ""));
  };
}
/** Toujours la première variante. */
const first = (_k: string, s: string) => s.split("|")[0].trim();

/**
 * Carré de 4 km, 4 virages nets (points tous les 20 m). La ligne est au milieu d'une
 * ligne droite : sommets vers 500, 1500, 2500 et 3500 m.
 */
function squareTrack(): { pts: Pt[]; dists: number[] } {
  const raw: Pt[] = [];
  const side = 1000;
  const step = 20;
  const corners: Pt[] = [[0, 0], [side, 0], [side, side], [0, side]];
  for (let c = 0; c < 4; c++) {
    const [ax, ay] = corners[c];
    const [bx, by] = corners[(c + 1) % 4];
    for (let d = 0; d < side; d += step) raw.push([ax + ((bx - ax) * d) / side, ay + ((by - ay) * d) / side]);
  }
  const half = raw.length / 8;
  const pts = [...raw.slice(raw.length - half), ...raw.slice(0, raw.length - half)];
  const dists = pts.map((_, i) => i * step);
  return { pts, dists };
}

export function run() {
  section("Place gagnée / perdue tenue");
  {
    const h = new PositionHold();
    h.sync(5, 0);
    eq(h.update(4, 10, 0), null, "dépassement : en attente");
    eq(h.update(5, 11, 0), null, "repris 1 s après (roue dans roue) : rien");
    eq(h.update(5, 20, 0), null, "toujours 5 : rien");
    eq(h.update(4, 21, 0), null, "repasse 4 : en attente");
    eq(h.update(4, 21 + HOLD_S - 0.5, 0), null, "pas encore tenu");
    eq(h.update(4, 21 + HOLD_S, 0), { from: 5, to: 4 }, `tenu ${HOLD_S} s : annoncé`);
    eq(h.update(4, 40, 0), null, "dit une fois");
    // Passage de secteur : annonce sans attendre les 3 s.
    eq(h.update(5, 50, 0), null, "perdue : en attente");
    eq(h.update(5, 51, 1), { from: 4, to: 5 }, "secteur passé : annoncé");
    // Deux places d'un coup puis une reprise : on dit la place tenue.
    const g = new PositionHold();
    g.sync(8);
    g.update(7, 0);
    g.update(6, 1);
    eq(g.update(6, 1 + HOLD_S), { from: 8, to: 6 }, "deux places : une seule annonce, de 8 à 6");
    // Stands : nouvelle base, sans annonce.
    const s = new PositionHold();
    s.sync(3);
    s.update(4, 0);
    s.sync(6);
    eq(s.update(6, 10), null, "base posée aux stands : rien");
  }

  section("Reprise du volant : résumé");
  {
    const base: TakeoverInput = {
      pos: 3,
      inClass: true,
      rangeLaps: 14.6,
      limitedBy: "fuel",
      stopInLaps: null,
      wear: [70, 72, 75, 74],
      damage: 0,
      rainInS: 600,
      aheadS: 2.34,
      behindS: 5.1,
    };
    const items = takeoverItems(base);
    eq(items.map((i) => i.kind), ["pos", "range", "tyres", "rain", "ahead", "behind"], "ordre et contenu");
    eq(items[1], { kind: "range", n: 14, energy: false }, "autonomie arrondie au tour inférieur");
    eq(takeoverItems({ ...base, stopInLaps: 8 }).find((i) => i.kind === "stop"), { kind: "stop", n: 8 }, "arrêt prévu avant la panne : dit");
    ok(!takeoverItems({ ...base, stopInLaps: 8 }).some((i) => i.kind === "range"), "… à la place de l'autonomie");
    ok(!takeoverItems({ ...base, wear: [95, 96, 97, 98] }).some((i) => i.kind === "tyres"), "pneus neufs : pas cités");
    ok(takeoverItems({ ...base, damage: 12 }).some((i) => i.kind === "damage"), "dégâts cités");
    ok(!takeoverItems({ ...base, rainInS: 3600 }).some((i) => i.kind === "rain"), "pluie lointaine : pas citée");
    const none = takeoverItems({ ...base, pos: null, rangeLaps: null, wear: null, rainInS: null, aheadS: null, behindS: null });
    eq(none, [], "rien de connu : aucun élément");
    for (const [lang, b] of Object.entries({ fr, en, es, de, it, pt, "pt-PT": ptPT })) {
      const tr = trOf(b);
      const text = takeoverPhrase(takeoverItems({ ...base, damage: 20, stopInLaps: 6 }), tr, first);
      const words = text.split(/\s+/).filter(Boolean).length;
      ok(words <= MAX_WORDS, `${lang} : ${words} mots ≤ ${MAX_WORDS} (« ${text} »)`);
      ok(!/\{\{|live\./.test(text), `${lang} : gabarits tous résolus`);
      ok(text.startsWith(first("", tr("live.vDriverSwapYou"))), `${lang} : commence par l'accroche`);
    }
    eq(takeoverPhrase([], trOf(fr), first), "", "sans élément : vide (l'appelant dit l'accroche seule)");
    // Voisins de classe au même tour.
    const car = (cls: string, cp: number, tbl: number, lbl = 0) =>
      ({ vehicle_class: cls, class_position: cp, time_behind_leader: tbl, laps_behind_leader: lbl }) as LiveStanding;
    const me = car("GT3", 4, 50);
    const gaps = classNeighbourGaps([car("GT3", 3, 47.5), me, car("GT3", 5, 51.2, 1), car("LMP2", 5, 51)], me);
    eq(gaps.ahead != null ? Math.round(gaps.ahead * 10) / 10 : null, 2.5, "devant : 2,5 s");
    eq(gaps.behind, null, "derrière, un tour de retard : pas cité");
  }

  section("Virages muets : commandes vocales");
  {
    const cmd = (text: string, lang: string) => parseCornerCommand(normalize(text, lang), lang);
    eq(cmd("ne me parle pas dans ce virage", "fr"), { mute: true, n: null }, "FR ce virage");
    eq(cmd("silence au virage 3", "fr"), { mute: true, n: "3" }, "FR silence au virage 3");
    eq(cmd("silence au virage trois", "fr"), { mute: true, n: "3" }, "FR nombre en lettres");
    eq(cmd("tu peux reparler au virage 3", "fr"), { mute: false, n: "3" }, "FR reprise");
    eq(cmd("tais-toi au virage 10a", "fr"), { mute: true, n: "10A" }, "FR virage 10A");
    eq(cmd("silence au 3e virage", "fr"), { mute: true, n: "3" }, "FR 3e virage");
    eq(cmd("don't talk in this corner", "en"), { mute: true, n: null }, "EN this corner");
    eq(cmd("silence in turn 3", "en"), { mute: true, n: "3" }, "EN turn 3");
    eq(cmd("you can talk again in turn three", "en"), { mute: false, n: "3" }, "EN unmute");
    eq(cmd("no me hables en esta curva", "es"), { mute: true, n: null }, "ES");
    eq(cmd("puedes volver a hablar en la curva 3", "es"), { mute: false, n: "3" }, "ES unmute");
    eq(cmd("Ruhe in Kurve drei", "de"), { mute: true, n: "3" }, "DE");
    eq(cmd("du kannst wieder reden in Kurve 3", "de"), { mute: false, n: "3" }, "DE unmute");
    eq(cmd("non parlarmi in questa curva", "it"), { mute: true, n: null }, "IT");
    eq(cmd("puoi riparlare alla curva 3", "it"), { mute: false, n: "3" }, "IT unmute");
    eq(cmd("não fala comigo nessa curva", "pt"), { mute: true, n: null }, "PT");
    eq(cmd("podes voltar a falar na curva 3", "pt-PT"), { mute: false, n: "3" }, "PT-PT unmute");
    eq(cmd("silence radio", "fr"), null, "silence sans virage : pas une commande de virage");
    eq(cmd("note pour ce virage freiner plus tôt", "fr"), null, "note vocale : pas un silence");
    eq(route("silence au virage 3", "fr").intent, "cornerMute", "routeur : avant le silence général");
    eq(route("tu peux reparler au virage 3", "fr").intent, "cornerUnmute", "routeur : reprise du virage");
    eq(route("tu peux reparler", "fr").intent, "radioNormal", "« tu peux reparler » seul : inchangé");
    eq(route("ne me parle plus de la météo", "fr").intent, "radioQuiet", "silence par sujet : inchangé");
  }

  section("Virages muets : virages du circuit et zone");
  {
    const { pts, dists } = squareTrack();
    const list = trackCornerList("Circuit inventé", pts, dists);
    eq(list.length, 4, "quatre virages détectés, numérotés dans l'ordre du tour");
    eq(list.map((c) => c.n), ["1", "2", "3", "4"], "numéros 1 à 4");
    const lapLen = 4000;
    const c2 = findCorner(list, "2");
    ok(!!c2 && Math.abs(c2.dist - 1500) <= 40, `virage 2 vers 1500 m (${c2?.dist})`);
    eq(cornerHere(list, (c2?.dist ?? 0) + 60, lapLen)?.n ?? null, "2", "ce virage : le plus proche");
    eq(cornerHere(list, 1000, lapLen), null, "en pleine ligne droite : aucun");
    eq(findCorner(list, "9"), null, "virage inconnu");
    const muted = [{ n: "2", dist: 500 }];
    ok(inMutedZone(muted, 500, lapLen, 30), "au sommet : muet");
    ok(inMutedZone(muted, 380, lapLen, 0), "au freinage : muet");
    ok(inMutedZone(muted, 300, lapLen, 50), "approche rapide (anticipation) : muet");
    ok(!inMutedZone(muted, 300, lapLen, 0), "loin à l'arrêt : pas muet");
    ok(inMutedZone(muted, 590, lapLen, 30), "sortie : muet");
    ok(!inMutedZone(muted, 650, lapLen, 30), "après la sortie : la parole revient");
    // Virage juste après la ligne : la zone traverse la ligne.
    ok(inMutedZone([{ n: "1", dist: 40 }], 3950, lapLen, 20), "zone à cheval sur la ligne");
  }

  section("Virages muets : mémoire par circuit et garde vocale");
  {
    const st = useMutedCorners.getState();
    st.mute("Test Ring", { n: "3", dist: 800 });
    st.mute("Test Ring", { n: "1", dist: 100 });
    st.mute("Test Ring", { n: "3", dist: 805 });
    eq(useMutedCorners.getState().byTrack["Test Ring"].map((c) => c.n), ["1", "3"], "un seul virage 3, trié par distance");
    noteMutedCornerFrame("Test Ring", 790, 3000, 30, 1000);
    ok(mutedCornerBusy(1100), "dans le virage 3 : la parole attend");
    ok(!mutedCornerBusy(5000), "trame périmée : garde levée");
    noteMutedCornerFrame("Test Ring", 1500, 3000, 30, 6000);
    ok(!mutedCornerBusy(6100), "ligne droite : la parole passe");
    noteMutedCornerFrame("Autre circuit", 790, 3000, 30, 7000);
    ok(!mutedCornerBusy(7100), "autre circuit : rien de muet");
    eq(useMutedCorners.getState().unmute("Test Ring", "3"), true, "levée du virage 3");
    eq(useMutedCorners.getState().unmute("Test Ring", "3"), false, "déjà levé");
    useMutedCorners.getState().unmute("Test Ring", "1");
    ok(!("Test Ring" in useMutedCorners.getState().byTrack), "plus aucun virage : circuit retiré");
    noteMutedCornerFrame("", 0, 0, 0);
  }
}
