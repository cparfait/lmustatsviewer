/**
 * Annonces de course : place tenue avant d'être dite, résumé de reprise du volant,
 * virages muets (commandes vocales, zone, mémoire par circuit).
 */

import { eq, ok, section } from "../assert";
import type { Candidate } from "@/lib/engineer/arbiter";
import type { LiveData } from "@/lib/api";
import { parsePitOrder } from "@/lib/engineer/pitRequest";
import { answerIntent } from "@/lib/engineer/answers";
import { WatchList, chargePct } from "@/lib/engineer/watches";
import { RadioPolicy, type PolicyCtx } from "@/lib/engineer/policy";
import { HOLD_S, PositionHold } from "@/lib/engineer/positionHold";
import { MAX_WORDS, classNeighbourGaps, takeoverItems, takeoverPhrase, type TakeoverInput } from "@/lib/engineer/takeoverBrief";
import { cornerHere, findCorner, inMutedZone, metresToExit, nextCorner, parseCornerCommand, trackCornerList } from "@/lib/engineer/cornerMute";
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

const cornerOf = (text: string, lang: string) => parseCornerCommand(normalize(text, lang), lang);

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

  section("Silence passager « jusqu'au virage N »");
  {
    const cmd = (text: string, lang: string) => parseCornerCommand(normalize(text, lang), lang);
    const until = (n: string | null) => ({ mute: true, n, until: true as const });
    const said: [string, string, string | null][] = [
      ["fr", "Tais-toi jusqu'au virage 3", "3"],
      ["fr", "silence jusqu'au virage trois", "3"],
      ["fr", "pas un mot avant le virage 3", "3"],
      ["fr", "ne me parle plus jusqu'à la sortie du virage 10a", "10A"],
      ["fr", "chut jusqu'au 3e virage", "3"],
      ["fr", "ne dis rien d'ici le virage 5", "5"],
      ["fr", "tais-toi jusqu'au prochain virage", null],
      ["en", "quiet until turn 3", "3"],
      ["en", "don't talk before turn three", "3"],
      ["en", "not a word until the next corner", null],
      ["en", "silence till after turn 5", "5"],
      ["es", "silencio hasta la curva 3", "3"],
      ["es", "no me hables antes de la curva 3", "3"],
      ["es", "ni una palabra antes de la curva 3", "3"],
      ["it", "nemmeno una parola prima della curva 3", "3"],
      ["pt", "nem uma palavra antes da curva 3", "3"],
      ["es", "cállate hasta la próxima curva", null],
      ["de", "Ruhe bis Kurve 3", "3"],
      ["de", "kein Wort vor Kurve drei", "3"],
      ["de", "Funkstille bis zur nächsten Kurve", null],
      ["it", "silenzio fino alla curva 3", "3"],
      ["it", "non parlarmi prima della curva 3", "3"],
      ["it", "zitto fino alla prossima curva", null],
      ["pt", "silêncio até a curva 3", "3"],
      ["pt", "não fala antes da curva 3", "3"],
      ["pt-PT", "fica calado até à próxima curva", null],
    ];
    for (const [lang, text, n] of said) {
      eq(cmd(text, lang), until(n), `${lang} : ${text}`);
      eq(route(text, lang).intent, "cornerMute", `${lang} : routé « ${text} »`);
    }
    eq(cmd("tais-toi au virage 3", "fr"), { mute: true, n: "3" }, "« au virage 3 » : toujours le virage muet");
    eq(route("tais-toi jusqu'au tour 12", "fr").intent, "radioQuiet", "« jusqu'au tour 12 » : inchangé");
    eq(cmd("freine plus tard avant le virage 3", "fr"), null, "sans demande de silence : rien");

    const list = [{ n: "1", dist: 200 }, { n: "3", dist: 900 }];
    eq(nextCorner(list, 500, 3000)?.n, "3", "prochain virage");
    eq(nextCorner(list, 1000, 3000)?.n, "1", "prochain virage après la ligne");
    eq(metresToExit(list[1], 500, 3000), 500, "jusqu'à la sortie du virage 3");
    eq(metresToExit(list[1], 950, 3000), 3050, "sommet passé : au tour suivant");

    const ctx = (lapDist: number, lap = 5): PolicyCtx => ({
      nowS: 1000, lap, lapDist, trackLen: 3000, isRace: true, racing: true, inPits: false, finished: false,
      remainingS: null, lapsLeft: null, pitstops: 0, nearestGapS: 10, phases: false, budgets: false,
    });
    const flag = { key: "flag:yellow", text: "x", prio: "critical" } as Candidate;
    const gap = { key: "pos:change", text: "x", prio: "chatty" } as Candidate;
    const pass = (p: RadioPolicy, c: PolicyCtx) => p.filter([flag, gap], c).map((x) => x.key).join(",");
    const p = new RadioPolicy();
    p.quietForMetres(500, 500, 5, 0);
    eq(pass(p, ctx(520)), "flag:yellow", "silence tout de suite, sécurité gardée");
    ok(p.silenced(gap) && !p.silenced(flag), "message retenu avant la demande : jeté, sauf sécurité");
    ok(!p.coachAllowed(), "le coach se tait aussi");
    eq(pass(p, ctx(990)), "flag:yellow", "encore dans le virage 3");
    eq(pass(p, ctx(1001)), "flag:yellow,pos:change", "sortie du virage 3 : la parole revient");
    eq(p.regime.kind, "normal", "régime normal repris");
    // Virage après la ligne, et régime d'avant rendu même si la demande est répétée.
    p.setRegime("essential", 5, 0);
    p.quietForMetres(400, 2900, 5, 0);
    p.quietForMetres(400, 2900, 5, 0);
    p.filter([], ctx(10, 6));
    eq(p.regime.kind, "quiet", "ligne passée : toujours muet");
    p.filter([], ctx(310, 6));
    eq(p.regime.kind, "essential", "« juste l'essentiel » repris après le virage");
    p.quietForMetres(400, 2900, 5, 0);
    p.setRegime("normal", 5, 0);
    eq(pass(p, ctx(2910)), "flag:yellow,pos:change", "« reprends les annonces » lève le silence");
    p.quietForMetres(9000, 100, 5, 0);
    p.filter([], { ...ctx(0, 7), lapDist: undefined });
    eq(p.regime.kind, "normal", "position inconnue : levé au pire deux tours plus tard");
  }

  section("Phrases comprises de travers (2026-12-15)");
  {
    const pit = (text: string, lang: string) => parsePitOrder(normalize(text, lang), lang);
    const keep = { tyres: { kind: "keep", axle: "all" }, repair: "all" } as const;
    for (const [lang, text] of [
      ["fr", "annule les pneus pluie et répare"],
      ["en", "cancel the wets and repair"],
      ["es", "cancela los neumáticos de lluvia y repara"],
      ["de", "Regenreifen stornieren und reparieren"],
      ["it", "annulla le gomme da pioggia e ripara"],
      ["pt", "cancela os pneus de chuva e conserta"],
    ]) {
      eq(route(text, lang).intent, "pitOrder", `${lang} : ordre « ${text} »`);
      eq(pit(text, lang), keep, `${lang} : pluie annulée, réparation gardée`);
    }
    eq(pit("enlève les pneus pluie", "fr")?.tyres, { kind: "change", axle: "all", compound: "dry" }, "enlever les pluie : slicks");
    eq(pit("annule les slicks, mets les pluie", "fr")?.tyres, { kind: "change", axle: "all", compound: "wet" }, "annule puis mets : le second compte");
    eq(pit("répare et change les pneus", "fr"), { tyres: { kind: "change", axle: "all" }, repair: "all" }, "« répare et… » : réparation lue");

    for (const [lang, text] of [
      ["fr", "l'usure des 4 pneus"],
      ["en", "wear on the four tyres"],
      ["es", "desgaste de los 4 neumáticos"],
      ["de", "Verschleiß der 4 Reifen"],
      ["it", "usura delle 4 gomme"],
      ["pt", "desgaste dos 4 pneus"],
    ])
      eq(route(text, lang).intent, "tyres", `${lang} : question d'usure, pas un ordre`);
    eq(route("pneus usés, change les pneus", "fr").intent, "pitOrder", "usure puis ordre : un ordre");
    for (const [lang, text] of [
      ["fr", "les softs, t'en penses quoi ?"],
      ["en", "what do you think about the softs"],
      ["es", "los blandos, qué te parecen"],
      ["de", "die weichen, was meinst du"],
      ["it", "le soft, che ne pensi"],
      ["pt", "os macios, o que você acha"],
    ])
      eq(route(text, lang).intent, null, `${lang} : avis demandé, pas un ordre`);

    const below30 = { kind: "charge", of: "battery", below: 30 } as const;
    for (const [lang, text] of [
      ["fr", "préviens-moi quand la batterie passe sous 30 %"],
      ["en", "tell me when the battery drops below 30%"],
      ["es", "avísame cuando la batería baje del 30 %"],
      ["de", "sag mir, wenn die Batterie unter 30 % fällt"],
      ["it", "dimmi quando la batteria scende sotto il 30 %"],
      ["pt", "me avisa quando a bateria ficar abaixo de 30%"],
    ])
      eq(route(text, lang).watch, below30, `${lang} : alerte de batterie`);
    eq(route("préviens-moi sous 30 % ou au-dessus de 95 %", "fr").watch, { kind: "charge", below: 30, above: 95 }, "deux seuils");
    eq(route("préviens-moi quand la pression passe sous 1.7", "fr").watch, null, "pression : pas une alerte d'écart");
    eq(route("préviens-moi quand les pneus passent sous 30 %", "fr").watch, null, "usure : pas une alerte de batterie");
    eq(route("préviens-moi quand l'écart passe sous la seconde", "fr").watch, { kind: "gapAhead", seconds: 1 }, "écart : inchangé");

    const st = (o: object) => ({ in_pits: false, num_pitstops: 0, vehicle_class: "Hyper", vehicle_name: "", position: 1, ...o });
    const live = (soc: number, rivals: object[] = []) =>
      ({
        connected: true,
        session: { track: "X", session: 10, session_time: 100, end_et: 0, max_laps: 0, track_length: 5000 },
        player: { position: 2, total_laps: 3, num_pitstops: 0 },
        standings: [
          st({ driver: "Jean Rapide", is_player: false, class_position: 1, vehicle_name: "Equipe #7:LM" }),
          st({ driver: "Moi", is_player: true, position: 2, class_position: 2, vehicle_name: "Equipe #12:LM" }),
        ],
        extended: { boost_state: 1, state_of_charge: soc, virtual_energy: 0.5 },
        rest: { rivals: { state: "fresh", data: rivals } },
      }) as unknown as LiveData;
    const w = new WatchList();
    w.add({ kind: "charge", of: "battery", side: "below", pct: 30 });
    eq(w.evaluate(live(45), null).length, 0, "45 % : pas encore");
    eq(w.evaluate(live(29), null).length, 1, "29 % : alerte dite");
    eq(w.evaluate(live(28), null).length, 0, "dite une seule fois");
    eq(chargePct({ ...live(50), extended: { boost_state: 0, state_of_charge: 0, virtual_energy: 0 } } as unknown as LiveData, "battery"), null, "sans hybride : aucune charge");

    eq(route("combien d'énergie il reste à la 7", "fr").intent, "battery", "énergie de la 7");
    eq(route("combien d'énergie il reste à celui devant moi ?", "fr").intent, "battery", "énergie de la voiture devant");

    const say = ((k: string, o?: Record<string, unknown>) => (o ? `${k}(${JSON.stringify(o)})` : k)) as unknown as Parameters<typeof answerIntent>[2];
    const energy = (text: string, d: LiveData) => {
      const r = route(text, "fr");
      return answerIntent("battery", d, say, { entities: r.entities, norm: normalize(text, "fr") } as Parameters<typeof answerIntent>[3]);
    };
    const known = live(50, [{ driver: "Jean Rapide", slot_id: 1, energy_pct: 42.4, energy_per_lap_pct: 8 }]);
    for (const text of ["combien d'énergie il reste à la 7", "combien d'énergie il reste à celui devant moi ?", "combien d'énergie il reste à Rapide"]) {
      ok(energy(text, known).startsWith("live.spRivalEnergyLaps("), `« ${text} » : jauge du rival`);
      ok(energy(text, known).includes('"pct":42') && energy(text, known).includes('"count":5'), "42 %, 5 tours");
      ok(energy(text, live(50)).startsWith("live.spRivalEnergyNone("), "inconnue : dit, sans chiffre inventé");
    }
    ok(energy("combien d'énergie il reste à la 99", known).startsWith("live.spCarUnknown("), "voiture absente");
    ok(energy("combien de batterie", known).startsWith("live.spBatteryVe("), "ma batterie : inchangé");

    eq(cornerOf("laisse-moi rouler à la Parabolica", "fr"), { mute: true, n: null, name: "Curva Alboreto" }, "Parabolica : nom officiel");
    eq(cornerOf("silence aux Combes", "fr")?.name, "Les Combes", "les Combes");
    eq(cornerOf("tais-toi jusqu'à la Parabolica", "fr"), { mute: true, n: null, until: true, name: "Curva Alboreto" }, "jusqu'à la Parabolica");
    eq(cornerOf("let me drive at the Corkscrew", "en")?.name, "Zanardi Corkscrew", "EN Corkscrew");
    eq(cornerOf("déjame conducir en la Parabolica", "es")?.name, "Curva Alboreto", "ES");
    eq(cornerOf("lass mich fahren in der Parabolica", "de")?.name, "Curva Alboreto", "DE");
    eq(cornerOf("lasciami guidare alla Parabolica", "it")?.name, "Curva Alboreto", "IT");
    eq(cornerOf("me deixa pilotar na Parabolica", "pt")?.name, "Curva Alboreto", "PT");
    eq(cornerOf("silêncio, vale", "pt"), null, "PT « vale » : pas le virage Vale");
    eq(route("laisse-moi rouler", "fr").intent, "coachLess", "sans virage : moins de conseils, inchangé");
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
