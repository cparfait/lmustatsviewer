/**
 * Suite « retours testeurs 1.0.9 » : positions annoncées dans la classe
 * (multiclasse), raisonnement des modèles « thinking » masqué, contexte live du
 * Coach IA sans fausses valeurs (S3 0.000, pneus à −273 °C).
 */

import { section, ok, eq } from "../assert";
import { scopedPosition } from "@/lib/livePosition";
import { brakeAvgLimits, greenIsNews } from "@/lib/engineer/useRaceEngineer";
import { predictPitExit } from "@/lib/spotter";
import { stripThinking, ThinkingStreamFilter } from "@/lib/ai/thinking";
import { openaiProvider, openrouterProvider } from "@/lib/ai/providers/openai-compat";
import { buildLiveContext } from "@/lib/ai/context/live-context";
import { lastPbInfo, trackCarSummaryText, trackOtherCarsText, trackSessionsText } from "@/lib/ai/context/driver-history-context";
import type { SessionListRow, SetupGroup, SetupSummary, TrackCarSummaryRow } from "@/lib/api";
import { communityCarIndexText, communityCombos, communityCompareTable, isCommunityCarQuestion, isSetupQuestion, leaderboardCombos, mentionKeywords, mostDrivenCombos, normalizeSpokenClasses, ohneSpeedText, pickBaseSetup, playerVsLeaderText, recentSessionsText, tracksInQuestion, unknownClassNote } from "@/lib/ai/context/general-context";
import { parseCoachChart, splitCharts } from "@/lib/ai/coachCharts";
import { citedCorners, cornerSpeedChart, type ChartCorner } from "@/lib/ai/cornerCharts";
import type { PaceBenchmark } from "@/lib/ohne_speed";
import { addHrefLink, addLapLink, addTrackMention, communityComboHref, splitAnswer, splitLapTimes, type LapLinks } from "@/lib/ai/lapLinks";
import { isHistoricalQuestion, recordsDigestText } from "@/lib/ai/context/records-context";
import { enterChoice, exactOption } from "@/components/ui/combobox-logic";
import type { LiveData, LiveStanding, RecordOverviewRow } from "@/lib/api";
import { sampleLiveData } from "@/components/overlay/sampleData";

const car = (o: Partial<LiveStanding>): LiveStanding =>
  ({
    is_player: false,
    in_pits: false,
    position: 0,
    class_position: 0,
    vehicle_class: "LMP3",
    time_behind_leader: 0,
    laps_behind_leader: 0,
    time_behind_next: 0,
    ...o,
  }) as LiveStanding;

export function run(): void {
  // Multiclasse : 2 Hypercars devant, le joueur 1er des LMP3 (P3 au général).
  const multi: LiveStanding[] = [
    car({ position: 1, class_position: 1, vehicle_class: "Hypercar", time_behind_leader: 0 }),
    car({ position: 2, class_position: 2, vehicle_class: "Hypercar", time_behind_leader: 4, time_behind_next: 4 }),
    car({ position: 3, class_position: 1, is_player: true, time_behind_leader: 30, time_behind_next: 26 }),
    car({ position: 4, class_position: 2, time_behind_leader: 30.8, time_behind_next: 0.8 }),
    car({ position: 5, class_position: 1, vehicle_class: "GT3", time_behind_leader: 40, time_behind_next: 9.2 }),
    car({ position: 6, class_position: 3, time_behind_leader: 50, time_behind_next: 10 }),
  ];

  section("livePosition.scopedPosition");
  {
    const c = scopedPosition(multi, true)!;
    eq(c.pos, 1, "classe : P1 LMP3 (et non P3 au général)");
    eq(c.cls, "LMP3", "classe renseignée");
    ok(c.ahead === null && c.gapLeader === null, "leader de classe : personne devant");
    ok(Math.abs((c.gapBehind ?? 0) - 0.8) < 1e-6, "poursuivant de classe à 0,8 s");
    const g = scopedPosition(multi, false)!;
    eq(g.pos, 3, "réglage désactivé : P3 au général (historique)");
    eq(g.cls, null, "pas de classe au général");
    eq(g.gapAhead, 26, "écart au précédent (général) fourni par le jeu");
    // Monoclasse : identique au général même avec le réglage.
    const mono = multi.filter((s) => s.vehicle_class === "LMP3").map((s, i) => ({ ...s, position: i + 1 }));
    eq(scopedPosition(mono, true)!.cls, null, "monoclasse : pas de suffixe de classe");
    // Seul de sa classe (18 Hypercars et une GT3) : la place au général, pas « en tête ».
    const solo = multi.map((s) => (s.is_player ? { ...s, vehicle_class: "GT3 seule", class_position: 1 } : s));
    const only = scopedPosition(solo, true)!;
    eq(only.pos, 3, "seul de sa classe : place au général");
    eq(only.cls, null, "seul de sa classe : pas de suffixe de classe");
    ok(only.ahead?.position === 2 && only.behind?.position === 4, "seul de sa classe : voisins au général");
  }

  section("spotter.predictPitExit (classe)");
  {
    const d = { standings: multi } as unknown as LiveData;
    const p = predictPitExit(d, 15, true)!;
    eq(p.currentPos, 1, "position de classe");
    eq(p.lost, 1, "seule la LMP3 à 0,8 s passe devant (la GT3 à 10 s n'est pas un rival)");
    eq(p.newPos, 2, "ressort P2 de la classe");
    const g = predictPitExit(d, 15, false)!;
    eq(g.currentPos, 3, "général : comportement historique");
    eq(g.lost, 2, "général : la GT3 compte aussi");
  }

  section("spotter.predictPitExit : trafic d'autres classes à la sortie");
  {
    // Piste de 6 000 m en 100 s (60 m/s) ; perte au stand 25 s → je ressors autour des
    // voitures que je précède de 15 à 27 s (900 à 1 620 m derrière moi).
    const me = car({ position: 3, class_position: 1, is_player: true, vehicle_class: "Hypercar", time_behind_leader: 30, last_lap_time: 100, best_lap_time: 100, lap_dist: 3000 });
    const gt = (d: number, extra: Partial<LiveStanding> = {}) => car({ position: 9, vehicle_class: "GT3", time_behind_leader: 200, lap_dist: d, ...extra });
    const st = [me, gt(2000), gt(1800), gt(1500, { in_pits: true }), gt(2900), gt(1300, { vehicle_class: "Hypercar" })];
    const d = { standings: st, session: { track_length: 6000 } } as unknown as LiveData;
    eq(predictPitExit(d, 25, true)!.traffic, 2, "deux GT3 dans la fenêtre ; celle aux stands, celle trop près et l'Hypercar ne comptent pas");
    eq(predictPitExit({ standings: st } as unknown as LiveData, 25, true)!.traffic, null, "sans longueur de piste : inconnu");
  }

  section("engineer.greenIsNews");
  eq(greenIsNews("none", false, true), false, "arrivée en essais déjà au vert : silence");
  eq(greenIsNews("none", false, false), false, "essais qui passent au vert : silence");
  eq(greenIsNews("none", true, false), true, "départ de course vu en direct : annoncé");
  eq(greenIsNews("none", true, true), false, "course rejointe déjà au vert : silence");
  eq(greenIsNews("yellow", false, false), true, "relance après un jaune, en essais : annoncée");
  eq(greenIsNews("fcy", true, false), true, "relance après FCY : annoncée");
  eq(greenIsNews("stopped", true, false), true, "relance après drapeau rouge : annoncée");

  section("engineer.brakeAvgLimits");
  eq(brakeAvgLimits("Hypercar").hot, 850, "Hypercar : carbone, 850 °C");
  eq(brakeAvgLimits("LMP2_ELMS").hot, 850, "LMP2 : carbone");
  eq(brakeAvgLimits("LMP3").hot, 750, "LMP3 : acier, 750 °C");
  eq(brakeAvgLimits("LMGT3").hot, 750, "LMGT3 : fonte, 750 °C");
  eq(brakeAvgLimits("").hot, 750, "classe inconnue : valeur d'origine");

  section("ai.thinking");
  eq(stripThinking("<think>brouillon</think>Réponse"), "Réponse", "bloc fermé retiré");
  eq(stripThinking("Réponse <think>suite non fermée"), "Réponse ", "bloc non fermé masque la suite");
  eq(stripThinking("raisonnement sans balise ouvrante</think>\nRéponse"), "Réponse", "fermante orpheline");
  eq(stripThinking("Écart < 1 s"), "Écart < 1 s", "un « < » ordinaire est conservé");
  {
    const f = new ThinkingStreamFilter();
    const out = ["<thi", "nk>abc</th", "ink>Bon", "jour"].map((c) => f.push(c)).join("");
    eq(out, "Bonjour", "flux : balises coupées entre fragments");
  }
  {
    const msgs = [{ role: "user" as const, content: "x" }];
    const quick = openrouterProvider.buildBody(msgs, "qwen/qwen3.5-35b-a3b", 300) as Record<string, unknown>;
    eq(JSON.stringify(quick.reasoning), '{"effort":"none"}', "OpenRouter : raisonnement coupé sur appel court");
    const stream = openrouterProvider.buildBody(msgs, "m", 4000, true) as Record<string, unknown>;
    // Changé exprès (D-127) : laissé libre, le raisonnement épuisait le budget et l'analyse revenait vide.
    eq(JSON.stringify(stream.reasoning), '{"effort":"low"}', "OpenRouter : raisonnement court en streaming (analyse)");
    ok((stream.max_tokens as number) >= 8000, "OpenRouter : marge de réflexion élargie en streaming");
    const back = openrouterProvider.fallbackBody?.(quick) as Record<string, unknown> | null;
    eq(JSON.stringify(back?.reasoning), '{"effort":"low"}', "repli 400 sur « none » : raisonnement court (modèle à raisonnement obligatoire)");
    const back2 = openrouterProvider.fallbackBody?.(back) as Record<string, unknown> | null;
    ok(!!back2 && !("reasoning" in back2) && back2.model === "qwen/qwen3.5-35b-a3b", "« low » refusé aussi : même requête sans reasoning");
    ok(openaiProvider.fallbackBody?.(openaiProvider.buildBody(msgs, "m", 16)) === null, "OpenAI : pas de repli");
  }

  section("ai.history (autres voitures du circuit)");
  {
    const row = (car: string, best: number, n: number, track = "Spa"): RecordOverviewRow => ({
      track, track_course: track, car, car_type: car, car_class: "GT3", best_lap: best,
      best_lap_s1: null, best_lap_s2: null, best_lap_s3: null, optimal_lap: null, vmax: null,
      record_date: 0, game_version: "1.3", sessions_count: n,
    }) as RecordOverviewRow;
    const rows = [row("Mercedes-AMG LMGT3", 147.324, 28), row("BMW M4 LMGT3", 146.707, 10), row("Ferrari 296", 140, 3, "Monza")];
    const txt = trackOtherCarsText(rows, "Spa", "BMW M4 LMGT3");
    ok(txt.includes("Mercedes-AMG LMGT3") && txt.includes("28 sessions"), "Mercedes à Spa présente");
    ok(txt.includes("BMW M4 LMGT3 · GT3: 2:26.707") && txt.includes("← car of this session"), "voiture courante marquée");
    ok(!txt.includes("Ferrari"), "autre circuit exclu");
    eq(trackOtherCarsText([rows[1]], "Spa", "BMW M4 LMGT3"), "", "seule la voiture courante → rien");
    ok(isHistoricalQuestion("est ce que je fais mieux en bmw qu'en mercedes à SPA ?"), "« mieux » = question d'historique");
    ok(isHistoricalQuestion("Sono più veloce con la Ferrari?"), "italien couvert");
    ok(!isHistoricalQuestion("dois-je rentrer au stand ?"), "question courante : pas d'historique");

    const links: LapLinks = new Map();
    trackOtherCarsText(
      [{ ...rows[0], record_session_id: 41 }, { ...rows[1], record_session_id: 7 }],
      "Spa", "BMW M4 LMGT3", links, 7,
    );
    eq(links.get("2:27.324")?.sessionId, 41, "record Mercedes → sa session");
    ok(!links.has("2:26.707"), "session courante : pas de lien vers elle-même");

    // « Compare à mes autres courses ici » : sessions du circuit en autres voitures.
    const sess = (id: number, car: string, best: number | null, pos = 0): SessionListRow =>
      ({ session_id: id, session_type: "Race", timestamp: 1761400000 + id, car, car_class: "GT3",
        best_lap: best, class_position: pos, class_participants: pos ? 12 : 0, setting: "Multiplayer" }) as SessionListRow;
    const list = [sess(818, "BMW M4 LMGT3", 114.1732, 3), sess(675, "Oreca 07", 149.13), sess(676, "Porsche 911 GT3 R LMGT3", null), sess(674, "Oreca 07", 109.73)];
    const sl: LapLinks = new Map();
    const st = trackSessionsText(list, "Oreca 07", 674, sl);
    ok(st.includes("BMW M4 LMGT3 (GT3): 1:54.173 · P3/12 in class"), "autre voiture : meilleur tour et place en classe");
    ok(st.includes("no timed lap") && !st.includes("Oreca"), "sans tour chronométré signalé ; voiture de la session exclue");
    ok(st.includes("not comparable"), "rappel : temps d'une autre classe non comparables");
    // Course hors ligne (contre l'IA) : la place est tue, la séance marquée « offline ».
    const off = trackSessionsText([{ ...sess(819, "BMW M4 LMGT3", 114.5, 1), setting: "RaceWeekend" }], "Oreca 07");
    ok(off.includes("offline session") && !off.includes("P1/"), "course locale : pas de place en classe");
    eq(sl.get("1:54.173")?.sessionId, 818, "temps cité → sa session");
    eq(trackSessionsText(list.slice(1, 2), "Oreca 07", 674), "", "seulement la voiture courante → rien");
    // Gros joueur : bilan SQL par voiture (`get_track_car_summary`), quel que soit le nombre de séances.
    const car = (c: string, cls: string, n: number, races: number, best: number | null, avg: number | null, top: number | null, pod = 0, wins = 0): TrackCarSummaryRow =>
      ({ car: c, car_class: cls, sessions: n, races, first_ts: 1761218364, last_ts: 1761494452, best_lap: best,
        best_session_id: best ? 800 + n : null, avg_class_pos: avg, best_class_pos: top, podiums: pod, wins });
    const summary = [
      car("BMW M4 LMGT3", "GT3", 2400, 900, 113.7604, 8.3333, 1, 120, 31),
      car("Ferrari 296 LMGT3", "GT3", 2, 2, 115.0225, 1, 1, 2, 2),
      car("Oreca 07", "LMP2 WEC", 1, 1, 149.1322, 20, 20),
      car("Porsche 911 GT3 R LMGT3", "GT3", 1, 0, null, null, null),
    ];
    const sumLinks: LapLinks = new Map();
    const sum = trackCarSummaryText(summary, "Oreca 07", sumLinks);
    eq(sumLinks.get("1:53.760")?.sessionId, 3200, "meilleur tour d'une voiture → sa séance (cliquable)");
    eq(sumLinks.size, 3, "pas de lien sans meilleur tour");
    ok(sum.includes("2404 other sessions, by car"), "des milliers de séances comptées");
    ok(sum.includes("BMW M4 LMGT3 (GT3): 2400 sessions, 900 races") && sum.includes("avg P8.3 in class, best P1, 120 podiums, 31 wins"), "bilan BMW complet");
    ok(sum.includes("Ferrari 296 LMGT3 (GT3): 2 sessions, 2 races") && sum.includes("2 podiums, 2 wins"), "pluriels");
    ok(sum.includes("Oreca 07 (LMP2 WEC)") && sum.includes("← car of this session"), "voiture de la session marquée");
    ok(sum.includes("Porsche 911 GT3 R LMGT3 (GT3): 1 session, 0 races, 2025-10-23 → 2025-10-26") && !sum.split("\n")[5].includes("best"), "sans tour ni course : ligne courte");
    ok(sum.split("\n").length === 6, "une ligne par voiture : taille bornée par les voitures");
    eq(trackCarSummaryText([], "Oreca 07"), "", "pas d'autre séance → rien");

    // Page Coach (hors séance) : circuits reconnus dans la question, noms de la base.
    const dbTracks = [
      "Algarve International Circuit", "Autodromo Enzo e Dino Ferrari", "Autodromo Nazionale Monza",
      "Circuit de Barcelona", "Circuit de Spa-Francorchamps", "Circuit de la Sarthe", "Circuit of the Americas",
      "Fuji Speedway", "Michelin Raceway Road Atlanta", "Sebring International Raceway",
    ];
    eq(tracksInQuestion("je progresse à Monza ?", dbTracks).join("|"), "Autodromo Nazionale Monza", "Monza");
    eq(tracksInQuestion("Le Mans ou Spa, où je suis meilleur ?", dbTracks).join("|"), "Circuit de Spa-Francorchamps|Circuit de la Sarthe", "Le Mans → Sarthe, Spa");
    eq(tracksInQuestion("mes temps à Imola", dbTracks).join("|"), "Autodromo Enzo e Dino Ferrari", "Imola → Enzo e Dino Ferrari");
    eq(tracksInQuestion("et à Barcelone ?", dbTracks).join("|"), "Circuit de Barcelona", "Barcelone ≈ Barcelona");
    eq(tracksInQuestion("Portimão en GT3", dbTracks).join("|"), "Algarve International Circuit", "accent ignoré, Portimão → Algarve");
    eq(tracksInQuestion("quelle voiture me va le mieux en espace de freinage ?", dbTracks).join("|"), "", "« espace » n'est pas Spa ; aucun circuit");
    eq(tracksInQuestion("un circuit international rapide ?", dbTracks).join("|"), "", "mots génériques ignorés");
    // Demande de setup : on part du setup du garage (circuit cité ou évoqué), sinon du défaut du jeu.
    const mkSetup = (id: number, name: string, best: number | null, at: string): SetupSummary =>
      ({ id, name, svm_path: "", updated_at: at, setup_type: "Course", source: "game", linked_session_id: null, best_lap: best }) as SetupSummary;
    const garage: SetupGroup[] = [
      { car: "BMW M4 LMGT3", car_class: "GT3", tracks: [
        { name: "Spa", setups: [mkSetup(1, "race", 140.2, "2026-11-01"), mkSetup(2, "quali", 139.8, "2026-10-01")] },
        { name: "Monza", setups: [mkSetup(3, "monza", null, "2026-12-01")] },
      ] },
      { car: "Oreca 07", car_class: "LMP2", tracks: [] },
    ];
    const spaPick = pickBaseSetup(garage, "fais moi un setup pour la bmw", ["Circuit de Spa-Francorchamps"]);
    ok(spaPick?.setup?.id === 2 && spaPick.sameTrack === true, "BMW à Spa : setup au meilleur tour lié");
    const elsewherePick = pickBaseSetup(garage, "setup bmw à Imola", ["Autodromo Enzo e Dino Ferrari"]);
    ok(elsewherePick?.setup?.id === 3 && elsewherePick.sameTrack === false, "pas de setup sur ce circuit : le plus récent ailleurs");
    ok(pickBaseSetup(garage, "un setup pour l'oreca", [])?.setup === undefined && pickBaseSetup(garage, "un setup pour l'oreca", [])?.car === "Oreca 07", "voiture sans setup → défaut du jeu");
    eq(pickBaseSetup(garage, "un setup pour la ferrari", []), null, "voiture absente du garage");
    ok(isSetupQuestion("fais moi un setup pour la bmw") && isSetupQuestion("quels réglages à Spa ?") && !isSetupQuestion("mon temps à Spa ?"), "demande de setup reconnue");
    // Voitures de la communauté : fréquentation et rythme, classes dictées.
    eq(normalizeSpokenClasses("Quels sont les GT trois les plus utilisées ?"), "Quels sont les GT3 les plus utilisées ?", "« GT trois » dicté → GT3");
    eq(normalizeSpokenClasses("en LMP deux"), "en LMP2", "« LMP deux » → LMP2");
    ok(isCommunityCarQuestion("Quels sont les GT trois les plus utilisées par la communauté?"), "question voitures de la communauté");
    ok(!isCommunityCarQuestion("mon temps à Spa face à la communauté"), "un temps face à la communauté n'est pas l'index des voitures");
    const carIdx = communityCarIndexText({
      car_class: "GT3", layouts: [{ track: "Spa", track_course: "Spa" }, { track: "Monza", track_course: "Monza" }],
      cars: [
        { car_model: "Ferrari 296", avg_pct: 100.1, worst_pct: 100.4, tracks: 2, cells: [{ time: 1, pct: 100, drivers: 40 }, { time: 1, pct: 100.2, drivers: 30 }] },
        { car_model: "BMW M4 LMGT3", avg_pct: 100.6, worst_pct: 101, tracks: 2, cells: [{ time: 1, pct: 100.6, drivers: 90 }, null] },
      ],
    });
    ok(carIdx.indexOf("BMW M4 LMGT3: 90 driver entries") < carIdx.indexOf("Ferrari 296: 70 driver entries"), "la plus utilisée d'abord");
    ok(carIdx.includes("Ferrari 296: 70 driver entries on 2 layouts · pace 100.10% (worst layout 100.40%) · pace rank 1/2"), "rythme et rang");
    // Graphiques dans les réponses : bloc ```chart``` retiré du texte, validé, borné.
    const chartAns = 'Tes records :\n```chart\n{"type":"bar","title":"Records","unit":"lap","labels":["Spa","Monza"],"series":[{"name":"Toi","values":[138.2,"107,9"]}]}\n```\nÀ bientôt.\n```json\n{"objectives":[]}\n```';
    // Courbes tirées des données : virages cités dans la réponse, dans l'ordre où elle en parle.
    const cc = (n: number, short: string, title: string): ChartCorner => ({ n, short, title, brakeDist: 200, apexDist: 300 });
    const spaTurns = [cc(1, "T1", "La Source (T1)"), cc(2, "T2-4", "Eau Rouge / Raidillon (T2-4)"), cc(5, "T10", "Pouhon (T10)"), cc(6, "C6", "C6")];
    const cited = (s: string) => citedCorners(s, spaTurns).map((c) => c.short);
    eq(cited("Au Pouhon tu lèves trop, puis à La Source tu freines tôt."), ["T10", "T1"], "noms, dans l'ordre de la réponse");
    eq(cited("Freine plus tard en T3."), ["T2-4"], "numéro compris dans un groupe");
    eq(cited("Le T10 est propre."), ["T10"], "T10 n'est pas T1");
    eq(cited("À EAU ROUGE, garde le pied."), ["T2-4"], "sans la casse");
    eq(cited("Ton rythme est régulier, 6 tours propres."), [], "aucun virage cité : aucune courbe");
    eq(cited("La Source, Raidillon, Pouhon").length, 2, "deux courbes au plus");
    const tr = { dist: Array.from({ length: 100 }, (_, i) => i * 10), speed: Array.from({ length: 100 }, (_, i) => 100 + Math.abs(i - 30)) };
    const names = { title: "x", me: "Tour", ref: "Réf", unit: "km/h", convert: (v: number) => v };
    const drawn = cornerSpeedChart(spaTurns[0], tr, tr, names);
    eq([drawn?.series.length, drawn?.labels[0], drawn?.labels[40]], [2, "-160", "180"], "mètres autour du point le plus lent");
    eq(cornerSpeedChart(spaTurns[0], tr, null, names)?.series.length, 1, "sans référence : mon tour seul");
    eq(cornerSpeedChart(spaTurns[0], { dist: [], speed: [] }, null, names), null, "sans trace : pas de courbe");
    const sc = splitCharts(chartAns);
    eq(sc.charts.length, 1, "un graphique lu");
    ok(sc.charts[0].unit === "lap" && sc.charts[0].series[0].values[1] === 107.9, "valeur « 107,9 » lue");
    ok(!sc.body.includes("```chart") && sc.body.includes("```json"), "bloc chart retiré, bloc des objectifs intact");
    eq(splitCharts('Texte\n```chart\n{"type":"bar","lab').charts.length, 0, "bloc incomplet (stream) : rien dessiné");
    eq(splitCharts('Texte\n```chart\n{"type":"bar","lab').body, "Texte", "bloc incomplet masqué");
    eq(parseCoachChart({ labels: ["a"], series: [{ name: "x", values: ["?"] }] }), null, "aucune valeur → pas de graphique");
    eq(
      parseCoachChart({ labels: ["a", "b"], series: [{ name: "x", values: ["1:53.760", "107,5"] }] })?.series[0].values,
      [113.76, 107.5],
      "temps « m:ss.mmm » et virgule décimale convertis en secondes",
    );
    eq(
      parseCoachChart({ labels: ["", "", ""], series: [{ name: "x", values: [1, 2, 3] }] }),
      null,
      "points sans libellé → pas de graphique",
    );
    eq(parseCoachChart({ labels: ["a", "b"], series: [{ name: "x", values: [5, 5] }] }), null, "valeurs toutes égales → pas de graphique");
    eq(parseCoachChart({ labels: ["a", "b"], series: [{ name: "x", values: [5, null] }] }), null, "un seul point → pas de graphique");
    eq(
      parseCoachChart({ labels: ["a", "", "c"], series: [{ name: "x", values: [1, 2, 3] }] })?.labels,
      ["a", "c"],
      "point sans libellé retiré, le reste gardé",
    );
    // OhneSpeed : paliers et niveau du pilote.
    const bench = { track: "Spa", carClass: "GT3", patch: "1.3", hotlapTimeMs: 136000, racePaceMs: { alien: 137000, competitive: 138370, good: 139740, pct103: 141110, midpack: 142480, pct105: 143850, tailEnder: 145220, offline: 146590 } } as unknown as PaceBenchmark;
    const oh = ohneSpeedText(bench, 139.5);
    ok(oh.includes("race pace alien 2:17.000 (100%)") && oh.includes("→ your best 2:19.500 = 101.8% of alien, tier Good"), "OhneSpeed : paliers et niveau");
    eq(ohneSpeedText(null, 139.5), "", "pas de repère → rien");
    // Classement communautaire : combos du circuit, classe citée.
    const srv = [
      { track: "Circuit de Spa-Francorchamps", track_course: "Spa", car_class: "Hyper" },
      { track: "Circuit de Spa-Francorchamps", track_course: "Spa", car_class: "GT3" },
      { track: "Autodromo Nazionale Monza", track_course: "Monza", car_class: "Hyper" },
    ];
    eq(leaderboardCombos("qui est le plus rapide sur spa en hyper ?", srv, "Circuit de Spa-Francorchamps").map((c) => c.car_class).join(","), "Hyper", "classe citée (hyper ≈ Hyper)");
    eq(leaderboardCombos("qui est le plus rapide à Spa ?", srv, "Circuit de Spa-Francorchamps").length, 2, "sans classe : toutes celles du circuit");
    // Leader du classement ↔ pilote : même combo (secteurs), autre tracé, estimation OhneSpeed.
    ok(!mentionKeywords("Autodromo Enzo e Dino Ferrari").includes("ferrari"), "« Ferrari » (voiture) n'est pas Imola");
    const spaCombo = { track: "Circuit de Spa-Francorchamps", track_course: "Spa", car_class: "GT3" };
    const leaderRow = { time: 138.242, s1: 39.1, s2: 63.9, s3: 35.242 };
    const myRec = (course: string, best: number, cls = "GT3") =>
      ({ ...row("BMW M4 LMGT3", best, 3, "Circuit de Spa-Francorchamps"), track_course: course, car_class: cls, best_lap_s1: 39.5, best_lap_s2: 65.0, best_lap_s3: 35.6 }) as RecordOverviewRow;
    const vsExact = playerVsLeaderText({ combo: spaCombo, leader: leaderRow, records: [myRec("Spa", 140.1)], bench: null, classPct: null });
    ok(vsExact.includes("your record on this combo: 2:20.100 in BMW M4 LMGT3 · gap +1.858 s"), "même combo : écart au leader");
    ok(vsExact.includes("gaps S1 +0.400 s · S2 +1.100 s · S3 +0.358 s (biggest: S2)"), "écarts par secteur");
    ok(playerVsLeaderText({ combo: spaCombo, leader: leaderRow, records: [myRec("Spa Endurance", 141)], bench: null, classPct: null }).includes("different layout"), "autre tracé : signalé non comparable");
    const vsEst = playerVsLeaderText({ combo: spaCombo, leader: leaderRow, records: [], bench, classPct: { pct: 102, where: "Monza" } });
    ok(vsEst.includes("about 2:19.740 on this combo · ≈ +1.498 s from the leader") && vsEst.includes("estimate"), "aucun tour : estimation depuis le rythme de la classe");
    ok(playerVsLeaderText({ combo: spaCombo, leader: leaderRow, records: [], bench: null, classPct: null }).includes("no GT3 lap"), "rien à comparer : dit");
    // Classe inconnue dans la question : le dire, ne pas en substituer une autre.
    const cls = ["GT3", "GTE", "LMP2 ELMS", "Hyper"];
    ok(unknownClassNote("compare mon meilleur temps en gt2 sur spa", cls).includes("Unknown class in the question: GT2"), "GT2 inconnue → consigne");
    ok(unknownClassNote("en GT2", cls).includes("GT3, GTE, LMP2 ELMS, Hyper"), "classes existantes proposées");
    eq(unknownClassNote("mon temps en LMGT3 et en hypercar ?", cls), "", "LMGT3 ≈ GT3, hypercar ≈ Hyper");
    eq(unknownClassNote("en lmp2 et en GTE ?", cls), "", "LMP2 ≈ LMP2 ELMS, GTE connue");
    ok(unknownClassNote("et en LMP3 ?", cls).includes("LMP3"), "LMP3 sans record → signalée");
    eq(unknownClassNote("quel circuit me va le mieux ?", cls), "", "aucune classe citée");
    // « Comparer à la communauté » : combos les plus roulés (séances cumulées), meilleur record de chacun.
    const driven = mostDrivenCombos(
      [row("BMW M4 LMGT3", 140.5, 3), row("Mercedes-AMG LMGT3", 139.9, 5), row("Ferrari 296", 100, 7, "Monza"), row("McLaren", 0, 50, "Imola")],
      2,
    );
    eq(driven.map((r) => `${r.track}|${r.car}`).join(" / "), "Spa|Mercedes-AMG LMGT3 / Monza|Ferrari 296",
      "Spa (8 séances cumulées) avant Monza (7), meilleur record ; pas de tour → ignoré");
    eq(driven[0].sessions_count, 8, "séances cumulées sur le combo, toutes voitures");
    // Tableau calculé par l'app : trié du mieux au moins bien classé, marques posées par l'app.
    const pos = (rank: number, drivers: number) =>
      ({ version: "1.3", drivers, rank, top_pct: Math.round((rank / drivers) * 100), gap_best: 5, gap_median: 1 });
    const fuji = { ...row("Mercedes-AMG LMGT3", 106.53, 6, "Fuji"), optimal_lap: 106.1, record_date: 1_765_000_000 };
    const table = communityCompareTable(
      [
        { record: fuji, ref: { pos: pos(114, 124), step: { drivers: 5, lap: 105.9, target: [35, 40, 30.9], gaps: [0.1, 0.4, 0.13], worst: 1 } } },
        { record: { ...row("Oreca 07", 134.232, 12), car_class: "LMP2" }, ref: { pos: pos(37, 45), step: null } },
        { record: row("BMW M4 LMGT3", 140, 3, "Monza"), ref: { pos: pos(5, 50), step: null } },
        { record: row("Ferrari 296", 100, 2, "Imola"), ref: { pos: pos(60, 80), step: null } },
      ],
      1_765_000_000 + 10 * 86400,
    );
    const tl = table.split("\n");
    ok(tl.some((l) => l.startsWith("1. [STRONGEST] Monza")) && tl.some((l) => l.startsWith("2. [STRONGEST] Imola")), "les 2 mieux classés marqués en tête");
    ok(tl.some((l) => l.startsWith("4. [WEAKEST] Fuji")) && tl.some((l) => l.startsWith("3. [WEAKEST] Spa")), "rang 114/124 = le plus faible, jamais un point fort");
    ok(table.includes("biggest loss S2 +0.400 s") && table.includes("0.430s from consistency"), "secteur le plus coûteux et gain de régularité");
    ok(table.includes("6 sessions on this combo") && table.includes("(10 days ago)"), "séances et âge du record");
    // Référence communautaire hors séance : combos retenus (voiture citée, meilleur par tracé × classe).
    const spa = [
      row("BMW M4 LMGT3", 140.5, 3), row("Mercedes-AMG LMGT3", 139.9, 5),
      { ...row("Oreca 07", 128, 2), car_class: "LMP2" }, { ...row("BMW M4 LMGT3", 141, 1), track_course: "Spa Endurance" },
    ];
    eq(communityCombos("mon temps en bmw sur spa ?", spa).map((r) => `${r.track_course}|${r.car}`).sort().join(" / "),
      "Spa Endurance|BMW M4 LMGT3 / Spa|BMW M4 LMGT3", "voiture citée : ses records seulement, un par tracé");
    eq(communityCombos("et sur spa ?", spa).map((r) => `${r.car_class}|${r.car}|${r.track_course}`).sort().join(" / "),
      "GT3|BMW M4 LMGT3|Spa Endurance / GT3|Mercedes-AMG LMGT3|Spa / LMP2|Oreca 07|Spa", "sans voiture : le meilleur par tracé × classe");
    const rs = recentSessionsText([sess(818, "BMW M4 LMGT3", 114.1732, 3)].map((r) => ({ ...r, track: "Autodromo Nazionale Monza" })));
    ok(rs.includes("Race · Autodromo Nazionale Monza · BMW M4 LMGT3 (GT3): 1:54.173 · P3/12 in class"), "dernières séances : circuit, voiture, temps, place");

    // Digest en course : le circuit en cours passe la coupe, même classé dernier.
    const many = Array.from({ length: 130 }, (_, i) => row(`Voiture ${i}`, 100 + i, 1, `Circuit ${String(i).padStart(3, "0")}`));
    const zolder = { ...row("Mercedes-AMG LMGT3", 90, 5, "Zolder"), car_class: "GTE" };
    const curve = { ...row("BMW M4 LMGT3", 80, 2, "Zolder"), track_course: "Zolder Short", car_class: "GTE" };
    const digest = recordsDigestText([...many, zolder, curve], "Zolder");
    ok(digest.includes("Zolder · GTE · Mercedes-AMG LMGT3") && digest.includes("Zolder (Zolder Short)"), "circuit courant présent malgré la coupe à 120");
    ok(digest.indexOf("Zolder") < digest.indexOf("Circuit 000"), "circuit courant d'abord");
    ok(digest.includes("… and 12 more combos."), "la coupe reste annoncée");
    ok(recordsDigestText([...many, zolder, curve], "Zolder Short").indexOf("Mercedes-AMG LMGT3") < digest.indexOf("Circuit 000"), "nommé par son tracé : tout le circuit passe devant");
    ok(!recordsDigestText([...many, zolder], undefined).includes("Zolder"), "sans circuit courant : l'ordre habituel");
    eq(recordsDigestText([]), "", "aucun record → rien");

    // Dernier PB : jamais un PB posé après la session analysée (« -88 days before »).
    const D = 86400;
    const pts = [
      { session_id: 1, timestamp: 100 * D, is_pb: true },
      { session_id: 2, timestamp: 110 * D, is_pb: false },
      { session_id: 3, timestamp: 120 * D, is_pb: true },
      { session_id: 4, timestamp: 208 * D, is_pb: true },
    ];
    ok(lastPbInfo(pts, 2, 5).text.endsWith("(10 days before this session)"), "seul le PB antérieur compte");
    eq(lastPbInfo(pts, 3, 5), { text: "set in this session", pbIsCurrent: true }, "PB du moment, battu plus tard : posé dans cette session");
    eq(lastPbInfo([pts[1], pts[3]], 2, 5), { text: "", pbIsCurrent: false }, "aucun PB antérieur : rien à dire");
    ok(lastPbInfo(pts, undefined, 5).text.endsWith("(5 days ago)"), "sans session analysée : daté d'aujourd'hui");
  }

  section("ai.modèle (saisie libre et recherche)");
  {
    const options = [{ value: "qwen/x:free" }, { value: "deepseek/r1" }];
    const free = { freeEnter: true, navigated: false, active: "qwen/x:free", options };
    eq(enterChoice({ ...free, typed: "qwen/x" }), null, "id absent, sous-chaîne d'un id listé : ce qui est tapé");
    eq(enterChoice({ ...free, typed: "qwen/x", navigated: true }), "qwen/x:free", "navigation aux flèches : la suggestion");
    eq(enterChoice({ ...free, typed: "QWEN/X:FREE" }), "qwen/x:free", "même id que la liste : l'id listé");
    eq(enterChoice({ ...free, freeEnter: false, typed: "qwen/x" }), "qwen/x:free", "autres usages : la suggestion active, comme avant");
    eq(exactOption("deep", options), null, "quitter le champ : une recherche n'est pas un modèle");
    eq(exactOption(" deepseek/r1 ", options), "deepseek/r1", "quitter le champ : id exact d'un modèle listé");
    eq(exactOption("", options), null, "champ vide : rien");
  }

  section("ai.lapLinks (temps cliquables)");
  {
    const links: LapLinks = new Map();
    addLapLink(links, 146.707, 12, "a");
    addLapLink(links, 150.5, 20, "b");
    addLapLink(links, 150.5, 21, "c");
    addLapLink(links, 146.707, 12, "a bis");
    const parts = splitLapTimes("PB 2:26.707 contre 2:30.500 et 2:31.000.", links);
    eq(parts.length, 3, "un seul temps relié");
    const link = parts[1];
    ok(typeof link !== "string" && link.time === "2:26.707" && link.link.sessionId === 12, "temps relié à sa session");
    ok(links.get("2:30.500") === null, "même temps, deux sessions → ambigu, pas de lien");
    eq(splitLapTimes("12:26.7071 et 22:26.707", links).length, 1, "morceau d'un nombre plus long ignoré");
    eq(splitLapTimes("2:26.707", undefined).length, 1, "sans table : texte intact");

    // Circuits cités (drapeau) et temps de la communauté (lien vers Classements).
    const ml: LapLinks = new Map();
    addTrackMention(ml, mentionKeywords("Circuit de Spa-Francorchamps"), { track: "Circuit de Spa-Francorchamps" });
    const href = communityComboHref("Circuit de Spa-Francorchamps", "Spa", "GT3");
    addTrackMention(ml, mentionKeywords("Circuit de Spa-Francorchamps"), { track: "Circuit de Spa-Francorchamps", href });
    addHrefLink(ml, 138.242, href, "Community best");
    const ans = splitAnswer("À Spa, le meilleur est 2:18.242 ; en espace, rien.", ml);
    const spaPart = ans.find((p) => typeof p !== "string" && "mention" in p);
    ok(!!spaPart && typeof spaPart !== "string" && "mention" in spaPart && spaPart.word === "Spa" && spaPart.mention.href === href, "« Spa » → drapeau + lien du combo");
    const comm = ans.find((p) => typeof p !== "string" && "time" in p);
    ok(!!comm && typeof comm !== "string" && "time" in comm && comm.link.href === href, "temps de la communauté → classement");
    eq(ans.filter((p) => typeof p !== "string").length, 2, "« espace » n'est pas Spa");
    ok(href.startsWith("/classement?tab=position&combo=") && decodeURIComponent(href).endsWith("Spa|GT3"), "lien du combo");
    ok(mentionKeywords("Autodromo Enzo e Dino Ferrari").includes("imola"), "Imola reconnu");
    eq(splitAnswer("Spa", new Map()).length, 1, "aucun circuit déclaré : texte intact");
    const sf = splitAnswer("Spa-Francorchamps (GT3)", ml);
    ok(sf.length === 2 && typeof sf[0] !== "string" && "mention" in sf[0] && sf[0].word === "Spa-Francorchamps", "Spa-Francorchamps : un seul drapeau");
  }

  section("ai.live-context (garage)");
  {
    const wheel = { wear: 100, temp: -273.15, pressure: 0, temp3: [0, 0, 0], brake_temp: -1 };
    const data = {
      connected: true,
      paused: false,
      session: { track: "Le Mans", session: 1, max_laps: 0, end_et: 0, session_time: 100, num_vehicles: 1 },
      player: {
        position: 1, total_laps: 5, num_pitstops: 0, num_penalties: 0,
        last_lap_time: 0, best_lap_time: 229.636, lap_delta: 0,
        last_sectors: [36.002, 90.254, 0], best_sectors: [36.002, 90.254, 0],
      },
      standings: [car({ is_player: true, position: 1, class_position: 1, in_pits: true })],
      telemetry: null,
      weather: null,
      extended: null,
    } as unknown as LiveData;
    const txt = buildLiveContext(data);
    ok(!txt.includes("S3 0.000"), "S3 inconnu jamais écrit 0.000");
    ok(txt.includes("S3 N/A"), "S3 inconnu écrit N/A");
    ok(txt.includes("IN THE PITS"), "état stands/garage signalé");
    const withTel = buildLiveContext({
      ...data,
      telemetry: {
        speed_kmh: 0, gear: 0, rpm: 0, water_temp: 0, oil_temp: 0, damage_total: 0,
        fuel: 100, fuel_capacity: 100, fuel_consumption: 0, fuel_laps_remaining: 0,
        wheels: [wheel, wheel, wheel, wheel],
      },
    } as unknown as LiveData);
    ok(!withTel.includes("-273"), "pneus à 0 K jamais transmis");
    // Testeur IA sans séance : la course d'exemple passe, et un champ absent ne plante plus.
    ok(buildLiveContext(sampleLiveData(300)).includes("Battery SoC: 58%"), "course d'exemple : contexte hybride complet");
    const partial = buildLiveContext({ ...data, extended: { virtual_energy: 0.5, track_limits_per_penalty: 0 } } as unknown as LiveData);
    ok(partial.includes("Battery SoC: N/A") && partial.includes("Regen: N/A"), "champs hybrides absents : N/A, pas d'erreur");
  }
}
