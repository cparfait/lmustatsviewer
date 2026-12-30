/**
 * Audit du 27 décembre 2026, ingénieur en direct : un test par point corrigé (file vocale,
 * micro relâché trop tôt, spotter aux stands, retour en piste, phrases mal comprises, Ollama).
 */
import { section, ok, eq } from "../assert";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { ollamaModelsLeft, ollamaModelsUsed, ollamaUnloadBody } from "@/lib/ai/providers/ollama";
import { ProximitySpotter, playerOnTrack } from "@/lib/engineer/proximity";
import { RejoinWatch, type RejoinCar } from "@/lib/engineer/rejoin";
import { route } from "@/lib/engineer/router";
import { startCapture, stopCapture } from "@/lib/mic";
import { HELD_MAX_MS, HeldPhrase } from "@/lib/pttGuard";
import { announceAnswer, cancelSpeech, onDriverTalk, speak } from "@/lib/voice";

/** Portée d'une quantité : une question, dans chaque langue. */
const REACH: [string, string][] = [
  ["fr", "30 litres ça fait 12 tours ?"], ["fr", "Avec 30 litres je fais 12 tours ?"], ["fr", "Je tiens 20 minutes avec 47 % ?"],
  ["en", "Can I do 12 laps with 30 litres?"], ["en", "30 litres gets me 12 laps?"],
  ["es", "¿Con 30 litros llego a 12 vueltas?"], ["es", "¿30 litros me dan para 12 vueltas?"],
  ["de", "Komme ich mit 30 Litern 12 Runden weit?"], ["de", "Halten 30 Liter 12 Runden?"],
  ["it", "Con 30 litri faccio 12 giri?"], ["it", "30 litri durano 12 giri?"],
  ["pt", "30 litros dá para 12 voltas?"], ["pt", "47% dá pra 20 minutos?"], ["pt-PT", "Com 30 litros chego a 12 voltas?"],
  ["nl", "Kom ik met 30 liter 12 ronden ver?"], ["pl", "Na 30 litrach przejadę 12 okrążeń?"], ["ru", "На 30 литрах проеду 12 кругов?"],
];
/** Mêmes mots, mais un ordre. */
const ORDER: [string, string][] = [
  ["fr", "Mets 30 litres pour 12 tours"], ["fr", "Fais 30 litres pour 12 tours"], ["fr", "Je fais encore 3 tours et je rentre, 30 litres"],
  ["en", "Give me 30 litres for 12 laps"], ["en", "I'll do 3 more laps then box, 30 litres"], ["es", "Dame 30 litros para 12 vueltas"],
  ["de", "30 Liter für 12 Runden tanken"], ["it", "Dammi 30 litri per 12 giri"], ["pt", "Me dá 30 litros para 12 voltas"],
  ["nl", "Tank 30 liter voor 12 ronden"], ["pl", "Zatankuj 30 litrów na 12 okrążeń"], ["ru", "Залей 30 литров на 12 кругов"],
];
/** « Dis-moi si quelqu'un est à côté » : aucune alerte à poser, on répond. */
const BESIDE: [string, string][] = [
  ["fr", "Préviens-moi si quelqu'un est à gauche"], ["fr", "Dis-moi juste s'il y a quelqu'un à côté"],
  ["en", "Tell me if there's someone on my left"], ["en", "Let me know if I'm clear"], ["es", "Avísame si hay alguien a la izquierda"],
  ["de", "Sag mir wenn rechts jemand ist"], ["it", "Avvisami se c'è qualcuno a sinistra"], ["pt", "Me avisa se tem alguém na esquerda"],
  ["pt-PT", "Avisa-me se está alguém à direita"], ["nl", "Laat me weten als er iemand rechts is"],
  ["pl", "Daj znać, jeśli ktoś jest po lewej"], ["ru", "Предупреди, если справа машина"],
];

/** Voix du navigateur simulée : `said` = phrases commencées ; `end()` finit celle en cours. */
export function fakeSpeech(yearsAgo = 20) {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = { window: g.window, utt: g.SpeechSynthesisUtterance, now: Date.now };
  const said: string[] = [];
  let cur: { text: string; onend: (() => void) | null } | null = null;
  // Heure simulée loin dans le passé (le banc de rejeu se place au 1er janvier 2026) : aucun silence radio posé ici ne dure dans les suites suivantes.
  let shift = -yearsAgo * 365 * 86_400_000;
  g.SpeechSynthesisUtterance = class {
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public text: string) {}
  };
  g.window = {
    SpeechSynthesisUtterance: g.SpeechSynthesisUtterance,
    speechSynthesis: {
      getVoices: () => [],
      addEventListener: () => {},
      cancel: () => (cur = null),
      speak: (u: NonNullable<typeof cur>) => {
        cur = u;
        said.push(u.text);
      },
    },
  };
  Date.now = () => before.now() + shift;
  const settle = async (ms = 0) => {
    for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
    if (ms) await new Promise((r) => setTimeout(r, ms));
  };
  return {
    said,
    settle,
    later: (ms: number) => (shift += ms),
    end: async () => {
      const u = cur;
      cur = null;
      u?.onend?.();
      await settle();
    },
    /** File vide et liste remise à zéro entre deux cas. */
    clear: async () => {
      cancelSpeech();
      shift += 60_000;
      await settle();
      said.length = 0;
    },
    restore: () => {
      cancelSpeech();
      g.window = before.window;
      g.SpeechSynthesisUtterance = before.utt;
      Date.now = before.now;
    },
  };
}

async function voiceQueue(): Promise<void> {
  const v = fakeSpeech();
  const alert = { replayPrefix: "Encore :", retryIfLost: true };
  const spot = { replaceTag: "spotter" };
  try {
    section("audit 27/12 — spotter : un vieux « libre » ne suit jamais « voiture à droite »");
    await v.clear();
    speak("Drapeau jaune", "fr", "critical");
    await v.settle();
    speak("Libre", "fr", "critical", 3000, spot);
    speak("Voiture à droite", "fr", "spotter", 1200, spot);
    await v.settle();
    await v.end();
    eq(v.said, ["Drapeau jaune", "Voiture à droite"], "le « libre » en file est retiré");
    speak("Libre", "fr", "critical", 3000, spot);
    await v.settle();
    eq(v.said.at(-1), "Libre", "le « libre » suivant est dit");

    section("audit 27/12 — réponse au pilote : l'alerte coupée est redite une fois");
    await v.clear();
    speak("Rentre au box", "fr", "critical", undefined, alert);
    await v.settle();
    announceAnswer("Reçu", "fr");
    await v.settle();
    eq(v.said, ["Rentre au box", "Reçu"], "la réponse passe tout de suite");
    await v.end();
    eq(v.said.at(-1), "Encore : Rentre au box", "puis l'alerte coupée");
    announceAnswer("Tu es quatrième", "fr");
    await v.settle();
    eq(v.said.length, 3, "alerte déjà redite : la réponse suivante attend sa fin");
    await v.end();
    await v.end();
    await v.settle();
    eq(v.said.slice(3), ["Tu es quatrième"], "ni boucle, ni double");
    await v.clear();
    speak("Voiture à gauche", "fr", "spotter", 1200, spot);
    await v.settle();
    announceAnswer("Tu es quatrième", "fr");
    await v.settle();
    eq(v.said, ["Voiture à gauche"], "un appel du spotter n'est pas coupé");
    await v.end();
    eq(v.said.at(-1), "Tu es quatrième", "la réponse suit");
    await v.clear();
    announceAnswer("Première réponse", "fr");
    await v.settle();
    announceAnswer("Deuxième réponse", "fr");
    await v.settle();
    await v.end();
    eq(v.said, ["Première réponse", "Deuxième réponse"], "une réponse remplace la précédente, sans la redire");

    section("audit 27/12 — alerte à vie courte : tout de suite ou jamais");
    await v.clear();
    speak("Drapeau jaune", "fr", "critical");
    await v.settle();
    speak("Vas-y", "fr", "critical", 3000, alert);
    v.later(3500);
    await v.end();
    eq(v.said, ["Drapeau jaune"], "« vas-y » périmé : jamais dit en retard");
    speak("Drapeau jaune", "fr", "critical");
    await v.settle();
    speak("Rentre au box", "fr", "critical", 6000, alert);
    v.later(6500);
    await v.end();
    eq(v.said.at(-1), "Rentre au box", "vie plus longue : seconde chance, comme avant");
    await v.clear();
    announceAnswer("Longue réponse", "fr");
    await v.settle();
    speak("Voiture arrêtée devant", "fr", "critical", 4000, alert);
    await v.settle();
    eq(v.said, ["Longue réponse", "Voiture arrêtée devant"], "le danger coupe la réponse");
    await v.end();
    eq(v.said.length, 2, "la réponse ne repart pas aussitôt");
    v.later(4100);
    await v.settle(200);
    eq(v.said.at(-1), "Longue réponse", "elle est reprise après un silence");
    await v.clear();
    announceAnswer("Longue réponse", "fr");
    await v.settle();
    speak("Libre", "fr", "critical", 3000, spot);
    speak("Rentre au box", "fr", "critical", undefined, alert);
    await v.settle();
    eq(v.said, ["Longue réponse"], "« libre » et les alertes durables attendent la fin de la réponse");
  } finally {
    v.restore();
  }
}

async function micReleasedEarly(): Promise<void> {
  section("audit 27/12 — micro relâché avant son ouverture");
  const g = globalThis as unknown as Record<string, unknown>;
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const ctxBefore = g.AudioContext;
  let live = 0;
  let open: () => void = () => {};
  const stream = () => {
    live++;
    const track = { stop: () => live--, getSettings: () => ({ deviceId: "a" }), label: "Casque" };
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { mediaDevices: { enumerateDevices: async () => [], getUserMedia: () => new Promise((r) => (open = () => r(stream()))) } },
  });
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 0 } });
  g.AudioContext = class {
    sampleRate = 48000;
    destination = {};
    createMediaStreamSource = node;
    createScriptProcessor = node;
    createGain = node;
    close = async () => {};
  };
  let talking = false;
  const off = onDriverTalk((on) => (talking = on));
  const tick = () => new Promise((r) => setTimeout(r, 0));
  try {
    const slow = startCapture();
    await tick();
    eq(stopCapture().length, 0, "relâché pendant l'ouverture : rien de capté");
    open();
    eq(await slow, false, "l'ouverture est abandonnée");
    eq([live, talking], [0, false], "micro refermé, radio pas retenue");
    const normal = startCapture();
    await tick();
    open();
    eq(await normal, true, "appui normal : capture ouverte");
    eq([live, talking], [1, true], "micro ouvert, radio retenue");
    stopCapture();
    eq([live, talking], [0, false], "relâchement : tout est rendu");
  } finally {
    off();
    g.AudioContext = ctxBefore;
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
  }
}

function spotterInPits(): void {
  section("audit 27/12 — spotter muet aux stands et au garage");
  const base = { ...sampleLiveData(0), connected: true, paused: false, player_in_garage_stall: false };
  const me = (p: object) => ({ ...base, standings: base.standings.map((s) => (s.is_player ? { ...s, in_pits: false, in_garage: false, ...p } : s)) });
  eq(playerOnTrack(me({})), true, "en piste");
  eq(playerOnTrack(me({ in_pits: true })), false, "voie des stands");
  eq(playerOnTrack(me({ in_garage: true })), false, "garage");
  eq(playerOnTrack({ ...me({}), player_in_garage_stall: true }), false, "box de garage");
  eq(playerOnTrack({ ...me({}), paused: true }), false, "pause");

  const s = new ProximitySpotter();
  const beside = [{ lat: 3, lon: 0, dv: 0, id: 1 }] as never;
  const calls: (string | null)[] = [];
  for (let k = 0; k < 4; k++) calls.push(s.update(beside, 50, true, k * 0.05));
  eq(calls.filter(Boolean), ["right"], "voiture à droite");
  s.reset(); // ce que fait l'ingénieur quand le spotter se tait
  const after = Array.from({ length: 6 }, (_, k) => s.update([], 50, true, 600 + k * 0.05));
  eq(after.filter(Boolean), [], "reprise sans personne autour : ni « toujours là » ni « libre »");
}

function rejoinNear(): void {
  section("audit 27/12 — retour en piste : jamais « voie libre » avec une voiture juste derrière");
  const drive = (from: number, v: number) => {
    const w = new RejoinWatch();
    let me = 1000;
    let him = from;
    const seen = new Set<string>();
    for (let k = 0; k < 160 && him < me; k++) {
      me += 12 * 0.05;
      him += v * 0.05;
      const cars: RejoinCar[] = [
        { id: 1, driver: "Moi", is_player: true, in_pits: false, finish_status: 0, lap_dist: me },
        { id: 2, driver: "Lui", is_player: false, in_pits: false, finish_status: 0, lap_dist: him },
      ];
      w.update(k * 0.05, cars, 12, 5000);
      if (w.view) seen.add(w.view.kind);
    }
    return [...seen];
  };
  eq(drive(940, 17), [], "61 km/h derrière moi à 43 : pas de feu vert");
  eq(drive(960, 0), ["clear"], "voiture arrêtée derrière : voie libre");
  eq(drive(500, 13), ["clear"], "voiture loin derrière au même rythme : voie libre");
}

export async function run(): Promise<void> {
  await voiceQueue();
  await micReleasedEarly();
  spotterInPits();
  rejoinNear();

  section("audit 27/12 — « 30 litres, ça fait 12 tours ? » : une question, pas un ordre");
  for (const [l, said] of REACH) eq(route(said, l).intent, "fuelEnough", `${l} « ${said} »`);
  for (const [l, said] of ORDER) ok(/^pit/.test(route(said, l).intent ?? ""), `${l} « ${said} » : reste un ordre`);

  section("audit 27/12 — « préviens-moi si quelqu'un est à côté » : on répond");
  for (const [l, said] of BESIDE) eq(route(said, l).intent, "sideCheck", `${l} « ${said} »`);
  eq(route("Préviens-moi si l'écart derrière passe sous 2 secondes", "fr").intent, "watch", "une vraie alerte reste une alerte");
  eq(route("Tell me if the car ahead pits", "en").intent, "watch", "arrêt d'un rival : alerte");

  section("audit 27/12 — phrase gardée pendant une réponse");
  const h = new HeldPhrase();
  h.put("oui", 0);
  eq(h.take(3000), "oui", "traitée juste après");
  eq(h.take(3000), null, "une seule fois");
  h.put("oui", 0);
  eq(h.take(HELD_MAX_MS + 1), null, "trop vieille : oubliée");

  section("audit 27/12 — Ollama libéré quand le Coach IA est coupé");
  eq(ollamaUnloadBody("gemma4:12b"), { model: "gemma4:12b", keep_alive: 0 }, "retrait immédiat");
  const st = { aiProvider: "ollama", aiModel: "a", aiVoiceProvider: "", aiVoiceModel: "" };
  eq(ollamaModelsUsed(st), ["a"], "modèle du coach");
  eq(ollamaModelsUsed({ ...st, aiVoiceModel: "b" }), ["a", "b"], "et celui de la voix");
  eq(ollamaModelsUsed({ ...st, aiVoiceProvider: "openai", aiVoiceModel: "b" }), ["a"], "voix chez un autre fournisseur");
  eq(ollamaModelsUsed({ ...st, aiProvider: "openai" }), [], "coach en ligne : rien à libérer");
  // Changement de modèle (30/12) : l'ancien est retiré, celui qui sert encore reste.
  eq(ollamaModelsLeft(["gemma4:12b"], ["gemma4:e4b"]), ["gemma4:12b"], "modèle changé : l'ancien est retiré");
  eq(ollamaModelsLeft(["a", "b"], ["b"]), ["a"], "l'autre modèle, encore utilisé, reste");
  eq(ollamaModelsLeft(["a"], ["a", "b"]), [], "modèle de course ajouté : rien à retirer");
  eq(ollamaModelsLeft(["a"], []), ["a"], "coach coupé ou passé en ligne : tout est retiré");
  eq(ollamaModelsLeft(["a"], ["a:latest"]), [], "« a » et « a:latest » : le même modèle");
  eq(ollamaModelsLeft(["a:latest"], ["a"]), [], "dans l'autre sens aussi");
}
