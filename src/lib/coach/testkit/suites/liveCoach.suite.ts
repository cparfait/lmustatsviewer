/**
 * Suite « coach en direct » (2026-12-17) : chiffres remplis au moment de parler, conseils aux
 * pédales, mémoire par circuit, remarques spontanées du coach IA.
 */
import { section, ok, eq } from "../assert";
import { synthMeasurement } from "../synth";
import { pedalUse, type CornerMeasurement, type PedalUse } from "../../engine";
import { createDiagState, diagnoseCorner } from "../../diagnostics";
import { PUSH_SUFFIXES } from "@/lib/engineer/tone";
import { sentences, trimToWords } from "@/lib/ai/voiceGuard";
import { fillSlots, slotsBlock, slotValues } from "@/lib/ai/voiceSlots";
import { CoachNotes, NOTES_PER_TRACK, notesBlock, parseNoteCommand, parseNotes, spokenNotes } from "@/lib/engineer/coachNotes";
import { RemarkWatch, remarkContext, remarkToSay, type LapSample } from "@/lib/engineer/aiRemarks";
import { classOf } from "@/lib/engineer/policy";
import { route } from "@/lib/engineer/router";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { LANGS, loadDict } from "@/i18n/dicts";
import type { RecentDiag } from "../../service";

const clean: PedalUse = { peakBrake: 90, coastS: 0.1, throttleDip: false };

/** Même virage passé assez de fois pour sortir du calibrage et confirmer. */
function diagOf(over: Partial<CornerMeasurement>, refMode: "fresh" | "indicative" = "fresh") {
  const st = createDiagState();
  const pass = (lapNum: number) =>
    diagnoseCorner(synthMeasurement({ lapNum, dtVsRef: 0.2, pedals: clean, refPedals: clean, ...over }), st, { level: "fast", calibrationLaps: 5, refMode });
  pass(1);
  return pass(2);
}

function pedals(): void {
  section("coach — gestes aux pédales");
  // 10 Hz : frein 0,5 s, rien 0,6 s, gaz remis, relâchés 0,3 s, remis.
  const brake = [0, 80, 80, 80, 60, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const thr = [100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 70, 70, 10, 10, 10, 70, 100, 100];
  const time = brake.map((_, i) => i / 10);
  const speed = brake.map((_, i) => 100 + Math.abs(i - 8) * 5);
  const p = pedalUse(time, brake, thr, speed, 0, brake.length - 1);
  eq(p?.peakBrake, 80, "frein le plus fort");
  ok(p != null && p.coastS > 0.45 && p.coastS < 0.55, `roue libre mesurée (${p?.coastS})`);
  ok(p?.throttleDip === true, "gaz remis puis relâchés : vu");
  const short = [...thr];
  short[14] = short[15] = 70;
  ok(pedalUse(time, brake, short, speed, 0, brake.length - 1)?.throttleDip === false, "lever d'un instant (rapport) : ignoré");
  eq(pedalUse(time, brake.map(() => 0), thr, speed, 0, brake.length - 1), null, "virage sans frein : rien à comparer");

  eq(diagOf({}).kind, "none", "mêmes gestes que la référence : rien");
  const codeOf = (over: Partial<CornerMeasurement>, mode?: "fresh" | "indicative") => {
    const d = diagOf(over, mode);
    return d.kind === "diagnostic" ? d.diag.code : d.kind;
  };
  eq(codeOf({ pedals: { ...clean, throttleDip: true } }), "throttle-dip", "gaz relâchés");
  eq(codeOf({ pedals: { ...clean, coastS: 0.6 } }), "coasting", "roue libre");
  eq(codeOf({ pedals: { ...clean, peakBrake: 60 } }), "brake-light", "frein peu appuyé");
  eq(codeOf({ pedals: { ...clean, peakBrake: 60 }, absActive: true }), "none", "ABS actif : pas « freine plus fort »");
  eq(codeOf({ pedals: { ...clean, coastS: 0.6 }, dtVsRef: 0 }), "none", "geste différent sans temps perdu : rien");
  eq(codeOf({ pedals: { ...clean, coastS: 0.6 } }, "indicative"), "none", "référence périmée : rien");
  eq(codeOf({ pedals: { ...clean, throttleDip: true }, refPedals: { ...clean, throttleDip: true } }), "none", "la référence fait pareil : rien");
  eq(codeOf({ pedals: undefined, refPedals: undefined }), "none", "anciennes mesures sans pédales : comme avant");
  ok(PUSH_SUFFIXES.has("vCornerBrakeLight") && PUSH_SUFFIXES.has("vCornerCoasting"), "tus quand le ton est prudent");
}

function slots(): void {
  section("coach IA — chiffres remplis au moment de parler");
  const d = sampleLiveData(300);
  const v = slotValues(d, true);
  ok(!!v.position && !!v.last_lap, "valeurs du direct");
  ok(slotsBlock(v).includes("{position}") && slotsBlock({}) === "", "bloc : seules les valeurs connues");
  eq(fillSlots("Devant, {gap_ahead} secondes.", { gap_ahead: "1.2" }), "Devant, 1.2 secondes.", "repère rempli");
  eq(fillSlots("Devant, {gapahead} s, [Gap_Behind] derrière.", { gap_ahead: "1.2", gap_behind: "3.4" }), "Devant, 1.2 s, 3.4 derrière.", "« _ » retirés, crochets, casse");
  eq(fillSlots("Reste propre. Il est à {gap_ahead} s.", {}), "Reste propre.", "valeur inconnue : sa phrase est retirée");
  eq(fillSlots("{tyre_wear} %.", v), "", "repère inventé : jamais lu");
  eq(fillSlots("Virage 1 [La Source], plus tard.", v), "Virage 1 [La Source], plus tard.", "crochets ordinaires gardés");
  eq(fillSlots("Rien à remplir.", v), "Rien à remplir.", "sans repère : texte identique");
  eq(sentences("Il est à 1.2 s. Pousse."), ["Il est à 1.2 s.", "Pousse."], "le point d'un nombre ne coupe pas la phrase");
  eq(sentences("Tour 3. Il pousse."), ["Tour 3.", "Il pousse."], "nombre en fin de phrase : coupée comme avant");
  ok(!trimToWords(`Ton tour : 1:42.8 ${"mot ".repeat(80)}`).includes("42. 8"), "chrono jamais coupé en deux");
}

const KEEP: Record<string, [string, string]> = {
  fr: ["Retiens que je freine au panneau 100 au virage 1.", "je freine au panneau 100 au virage 1"],
  en: ["Remember that I brake at the 100 board into turn 1", "I brake at the 100 board into turn 1"],
  es: ["Recuerda que freno en el cartel de 100", "freno en el cartel de 100"],
  de: ["Merk dir, dass ich am 100er-Schild bremse", "ich am 100er-Schild bremse"],
  it: ["Ricorda che freno al cartello dei 100", "freno al cartello dei 100"],
  pt: ["Lembra que eu freio na placa de 100", "eu freio na placa de 100"],
  ru: ["Запомни, что я торможу у щита 100", "я торможу у щита 100"],
  pl: ["Zapamiętaj, że hamuję przy tablicy 100", "hamuję przy tablicy 100"],
  nl: ["Onthoud dat ik bij het bord 100 rem", "ik bij het bord 100 rem"],
};
const FORGET: Record<string, string> = {
  fr: "oublie la dernière note", en: "forget the last note", es: "olvida la última nota", de: "vergiss die letzte Notiz", it: "dimentica l'ultima nota",
  pt: "esquece a última nota", ru: "забудь последнюю заметку", pl: "zapomnij ostatnią notatkę", nl: "vergeet de laatste notitie",
};
const READ: Record<string, string> = {
  fr: "Relis mes notes du circuit", en: "Read my track notes", es: "Lee mis notas del circuito", de: "Lies meine Streckennotizen", it: "Leggi le mie note della pista",
  pt: "Lê minhas notas da pista", ru: "Прочитай мои заметки по трассе", pl: "Przeczytaj moje notatki z toru", nl: "Lees mijn circuitnotities",
};

async function notes(): Promise<void> {
  section("coach — mémoire par circuit");
  for (const [lang, [said, text]] of Object.entries(KEEP)) {
    eq(parseNoteCommand(said, lang), { kind: "keep", text }, `${lang} : note retenue`);
    eq(parseNoteCommand(FORGET[lang], lang)?.kind, "forgetLast", `${lang} : dernière note oubliée`);
    eq(parseNoteCommand(READ[lang], lang)?.kind, "read", `${lang} : notes relues`);
  }
  eq(parseNoteCommand("Lê as minhas notas do circuito", "pt-PT")?.kind, "read", "pt-PT : notes relues");
  eq(parseNoteCommand("Lembra-te que travo na placa dos 100", "pt-PT"), { kind: "keep", text: "travo na placa dos 100" }, "pt-PT : note retenue");
  eq(parseNoteCommand("oublie mes notes de ce circuit", "fr")?.kind, "forgetAll", "tout oublier ici");
  eq(parseNoteCommand("retiens pour ce circuit, pas de vibreur au 5", "fr"), { kind: "keep", text: "pas de vibreur au 5" }, "portée dite : « que » facultatif");
  eq(parseNoteCommand("qu'est-ce que je t'ai dit ici ?", "fr")?.kind, "read", "« qu'est-ce que je t'ai dit ici ? »");
  // Ce qui existait garde son chemin.
  for (const s of ["note que le virage glisse", "note pour ce virage", "oublie mes réglages radio", "tu te souviens de quoi ?", "qu'est-ce que je t'ai demandé", "préviens-moi quand il est à 2 secondes", "retiens-le", "oublie", "répète"])
    eq(parseNoteCommand(s, "fr"), null, `« ${s} » : pas une note`);
  eq(route("note que le virage glisse", "fr").intent, "voiceNote", "« note… » reste la note audio du virage");
  for (const s of ["remember", "forget it", "don't forget", "note for this corner"]) eq(parseNoteCommand(s, "en"), null, `« ${s} » : pas une note`);

  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, x: string) => void mem.set(k, x) };
  const n = new CoachNotes(store);
  n.keep("Spa-Francorchamps", "LMGT3", "frein tôt au 1", 1);
  n.keep("Spa-Francorchamps", "LMGT3", "Frein tôt au 1.", 2);
  n.keep("Monza", "LMGT3", "autre piste", 3);
  n.keep("Spa-Francorchamps", "Hyper", "autre classe", 4);
  eq(n.here("Spa-Francorchamps", "LMGT3").map((x) => x.at), [2], "même note redite : une seule ; autre piste et autre classe à part");
  eq(new CoachNotes(store).items.length, 3, "relu au lancement suivant");
  ok(notesBlock(n.here("Monza", "LMGT3")).includes("autre piste") && notesBlock([]) === "", "jointe au coach IA");
  for (let i = 0; i < 15; i++) n.keep("Monza", "LMGT3", `note ${i}`, 10 + i);
  eq(n.here("Monza", "LMGT3").length, NOTES_PER_TRACK, "nombre borné par circuit");
  eq(n.here("Monza", "LMGT3").at(-1)?.text, "note 14", "les plus récentes sont gardées");
  eq(spokenNotes(n.here("Monza", "LMGT3")), "note 12. note 13. note 14", "trois notes dites au plus");
  eq(n.forgetHere("Monza", "LMGT3"), NOTES_PER_TRACK, "oublier ce circuit");
  eq(n.items.length, 2, "les autres circuits restent");
  eq([parseNotes("pas du json"), parseNotes('[{"track":1},null]')], [[], []], "mémoire abîmée : ignorée");

  for (const lang of LANGS) {
    const dict = (await loadDict(lang)) as { live: Record<string, string>; config: Record<string, string> };
    for (const k of ["spNoteKept", "spNotesHere", "spNotesNone", "spNoteForgotten", "spNotesForgotten", "spNoteNoTrack", "vCornerThrottleDip", "vCornerCoasting", "vCornerBrakeLight"])
      ok((dict.live[k] ?? "").split(" | ").length >= 2, `${lang} : ${k} a des variantes`);
    // Les phrases données en exemple dans la Configuration doivent marcher.
    const ex = [...dict.config.coachNotesHint.matchAll(/"([^"]+)"|«\s?([^»]+?)\s?»|“([^“”]+)”|„([^“”]+)[“”]|(?<!\p{L})'([^']+)'/gu)].map((m) => m.slice(1).find(Boolean) ?? "");
    eq(ex.map((x) => parseNoteCommand(x, lang)?.kind), ["keep", "read", "forgetLast"], `${lang} : exemples de la Configuration compris`);
  }
}

function remarks(): void {
  section("coach IA — remarques spontanées");
  const lap = (n: number, time: number, gap: number | null = null): LapSample => ({ lap: n, time, ahead: gap == null ? null : { id: "7", gap }, behind: null });
  const w = new RemarkWatch();
  const none = (d: RecentDiag) => d.code;
  eq(w.due(0, 1, [], none), [], "rien de mesuré : aucun appel");
  [100.6, 100.5, 100.6, 100.0, 100.1, 100.0].forEach((x, i) => w.push(lap(i + 1, x)));
  const f = w.due(600, 6, [], none);
  eq(f[0]?.key, "paceUp", "rythme qui monte");
  w.called(600, 6, f);
  w.push(lap(7, 100.0));
  eq(w.due(1200, 8, [], none), [], "pas d'appel avant 3 tours");
  eq(w.due(700, 12, [], none), [], "ni avant 3 minutes");
  ok(!w.due(1200, 12, [], none).some((x) => x.key === "paceUp"), "le même fait attend 8 tours");

  const g = new RemarkWatch();
  [9, 8.5, 8.1, 7.6].forEach((x, i) => g.push(lap(i + 1, 100 + i * 0.01, x)));
  eq(g.due(600, 4, [], none).map((x) => x.key), ["gap:ahead"], "écart lointain qui fond");
  const near = new RemarkWatch();
  [3, 2.5, 2.1, 1.6].forEach((x, i) => near.push(lap(i + 1, 100 + i * 0.01, x)));
  eq(near.due(600, 4, [], none), [], "écart court : déjà dit par l'ingénieur");
  g.pit();
  eq(g.due(600, 4, [], none), [], "après un arrêt : on repart de rien");
  const diag = { n: 3, uid: "c500", code: "over-slow", magnitude: 5, unit: "km/h", sign: 1, lapNum: 4 } as RecentDiag;
  eq(new RemarkWatch().due(600, 5, [diag, diag, diag], none).map((x) => x.key), ["corner:c500:over-slow"], "même erreur trois fois");

  const data = sampleLiveData(300);
  const ctx = remarkContext({ facts: [{ key: "paceUp", text: "Pace is 0.6 s per lap faster" }], data, classScope: true, notes: "", said: ["Bon tour"] });
  ok(ctx.includes("0.6 s") && ctx.includes("Bon tour"), "faits et phrases déjà dites fournis");
  const say = (a: string) => remarkToSay(a, ctx, data, true, "fr");
  eq([say("SILENCE"), say("Silence."), say("« SILENCE »"), say("")], [null, null, null, null], "droit de se taire");
  eq(say("Tu veux que je regarde les pneus ?"), null, "jamais de question");
  eq(say("Tu gagnes 0.6 s au tour, continue comme ça."), "Tu gagnes 0.6 s au tour, continue comme ça.", "fait mesuré : dit");
  eq(say("Tu gagnes 4.7 s au tour, continue comme ça."), null, "chiffre inventé : écarté");
  eq(say("Tu es {position}, beau rythme."), "Tu es {position}, beau rythme.", "repères gardés jusqu'à la voix");
  eq(classOf({ key: "ai:remark", text: "x", prio: "chatty" }), "comfort", "annonce de confort : jamais avant le reste");
}

export async function run(): Promise<void> {
  pedals();
  slots();
  await notes();
  remarks();
}
