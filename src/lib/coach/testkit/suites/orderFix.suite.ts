/**
 * Essence mal corrigée (D-140) : « mets 40 litres », « mets-en 30 », « oui » écrivait 40.
 * La chaîne complète, de la phrase du pilote au menu du jeu (faux jeu, aucun appel réseau).
 */
import { section, ok, eq } from "../assert";
import { fakeApp } from "./audit2812.suite";
import { talks } from "./audit3112.suite";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData, PitMenuItem } from "@/lib/api";
import { cancelHeldAnswer } from "@/lib/engineer/answerHold";
import { askEngineer } from "@/lib/engineer/ask";
import { amendedAmount } from "@/lib/engineer/orderAmend";
import { parsePitOrder } from "@/lib/engineer/pitRequest";
import { planPitRequest } from "@/lib/engineer/pitVoice";
import { normalize } from "@/lib/engineer/router";
import { engineer } from "@/lib/engineer/state";
import { benchT } from "@/lib/replay/askBench";
import { useAppStore } from "@/stores/app";

/** Ordre de 40 litres, sa correction, la moitié, et le « oui », par langue. */
const SAID: Record<string, { order: string; fix: string[]; half: string[]; yes: string; swap: string; oneGo: string }> = {
  fr: { order: "mets 40 litres", fix: ["mets-en 30", "mets-en 30 plutôt", "mets 30", "finalement 30"], half: ["la moitié suffit", "mets-en la moitié", "non, la moitié"], yes: "oui", swap: "enlève 10 litres et mets 25 à la place", oneGo: "mets 40 litres, non plutôt 50" },
  en: { order: "put 40 litres", fix: ["put 30", "make it 30", "put 30 instead"], half: ["half is enough", "just half of that"], yes: "yes", swap: "remove 10 litres and put 25 instead", oneGo: "put 40 litres, no make it 50" },
  es: { order: "pon 40 litros", fix: ["ponme 30", "mejor 30"], half: ["la mitad basta"], yes: "sí", swap: "quita 10 litros y pon 25 en su lugar", oneGo: "pon 40 litros, no mejor 50" },
  de: { order: "40 Liter tanken", fix: ["mach 30", "nein lieber 30"], half: ["die Hälfte reicht"], yes: "ja", swap: "entferne 10 Liter und mach 25 stattdessen", oneGo: "40 Liter, nein lieber 50" },
  it: { order: "metti 40 litri", fix: ["mettine 30", "anzi 30"], half: ["la metà basta"], yes: "sì", swap: "togli 10 litri e metti 25 al posto", oneGo: "metti 40 litri, no anzi 50" },
  pt: { order: "coloca 40 litros", fix: ["coloca 30", "melhor 30"], half: ["a metade basta"], yes: "sim", swap: "tira 10 litros e coloca 25 no lugar", oneGo: "coloca 40 litros, não melhor 50" },
  ru: { order: "залей 40 литров", fix: ["поставь 30", "лучше 30"], half: ["половины хватит"], yes: "да", swap: "убери 10 литров и залей 25 вместо этого", oneGo: "залей 40 литров, нет лучше 50" },
  pl: { order: "wlej 40 litrów", fix: ["daj 30", "raczej 30"], half: ["połowa wystarczy"], yes: "tak", swap: "odejmij 10 litrów i wlej 25 zamiast tego", oneGo: "wlej 40 litrów, nie raczej 50" },
  nl: { order: "doe 40 liter", fix: ["doe maar 30", "liever 30"], half: ["de helft is genoeg"], yes: "ja", swap: "verwijder 10 liter en doe 25 in plaats daarvan", oneGo: "doe 40 liter, nee liever 50" },
};

async function amounts(): Promise<void> {
  section("essence corrigée : « mets-en 30 », « la moitié », « à la place » (D-140)");
  const cases: Parameters<typeof talks>[0] = [];
  for (const [l, s] of Object.entries(SAID)) {
    for (const f of s.fix) cases.push([l, [s.order, f, s.yes], ["FUEL:30"], "30, pas 40"]);
    for (const h of s.half) cases.push([l, [s.order, h, s.yes], ["FUEL:20"], "la moitié de 40"]);
    cases.push([l, [s.order, s.swap, s.yes], ["FUEL:25"], "la nouvelle quantité, pas un retrait"]);
    cases.push([l, [s.swap, s.yes], ["FUEL:25"], "même chose sans ordre avant"]);
    cases.push([l, [s.oneGo, s.yes], ["FUEL:50"], "reprise dans la même phrase"]);
  }
  cases.push(
    ["fr", ["mets 40 litres et change les pneus", "mets-en 30", "oui"], ["FUEL:30", "TIRES:1"], "pneus gardés"],
    ["fr", ["mets 40 litres et change les pneus", "la moitié suffit", "oui"], ["FUEL:20", "TIRES:1"], "pneus gardés"],
    ["fr", ["mets 40 litres et change les pneus", "mets 30 litres", "oui"], ["FUEL:30"], "ordre entier : il remplace, comme avant (D-122)"],
    ["fr", ["mets 40 litres", "enlève 10 litres", "oui"], ["FUEL:30"], "retrait simple : inchangé"],
    ["fr", ["mets 40 litres", "mets la moitié du réservoir", "oui"], ["FUEL:10"], "moitié du réservoir, 28 litres à bord : inchangé"],
    ["fr", ["change les pneus", "mets-en 30", "oui"], ["TIRES:1"], "pas d'essence dans l'ordre : pas une correction"],
  );
  await talks(cases);

  for (const q of ["30", "8", "je rentre dans 3 tours", "mets 4 pneus neufs", "mets 30 litres et change les pneus", "la moitié de la course", "j'ai perdu la moitié de l'aileron", "mets le chauffage"])
    eq(amendedAmount(normalize(q, "fr"), "fr"), null, `« ${q} » : pas une correction`);
  eq(amendedAmount(normalize("mets 30 litres", "fr"), "fr"), null, "« mets 30 litres » : un ordre entier");
  const two = parsePitOrder(normalize("enlève 10 litres et mets 4 pneus neufs", "fr"), "fr");
  eq(two?.fuel, { kind: "less", value: 10, unit: "l" }, "« et mets 4 pneus » : pas des litres");

  // Énergie virtuelle : la moitié du niveau visé.
  const ve = [{ name: "VIRTUAL ENERGY:", current: 0, options: Array.from({ length: 101 }, (_, i) => `${i}% ${Math.round(i / 4)} laps`) }] as unknown as PitMenuItem[];
  const plan = planPitRequest({ fuel: { kind: "half" } }, ve, { energyNow: 0.1, pending: [{ name: "VIRTUAL ENERGY:", index: 80, label: "80%" }] }, await benchT("fr"));
  eq(plan.changes.map((c) => c.index), [40], "énergie : 80 % demandés, la moitié = 40 %");
}

/** Le filet : rien de compris, l'ordre est relu, et il ne vaut qu'une fois relu. */
async function safetyNet(): Promise<void> {
  section("correction pas comprise : l'ordre qui attend est relu (D-140)");
  const frame = structuredClone(sampleLiveData(0)) as LiveData;
  if (frame.player) frame.player.pit_state = 0;
  for (const s of frame.standings) if (s.is_player) s.control = 0;
  const menu = [
    { name: "FUEL:", current: 0, options: Array.from({ length: 76 }, (_, i) => `+${i}l/${Math.round(i / 3)} laps`) },
    { name: "TIRES:", current: 0, options: ["No Change", "New Medium"] },
  ] as unknown as PitMenuItem[];
  let ai: string | null = "";
  const app = fakeApp(menu, frame, (cmd) => {
    if (cmd !== "ai_chat") return null;
    return ai == null ? Promise.reject(new Error("HTTP 500")) : { message: { role: "assistant", content: ai }, done: true };
  });
  const st = useAppStore.getState();
  const before = { aiProvider: st.aiProvider, aiModel: st.aiModel, aiVoiceProvider: st.aiVoiceProvider, aiVoiceModel: st.aiVoiceModel, aiCoachEnabled: st.aiCoachEnabled, localAnswers: st.localAnswers, gameWrites: st.gameWrites, voiceAnnouncements: st.voiceAnnouncements, didYouMean: st.didYouMean };
  useAppStore.setState({ aiCoachEnabled: false, localAnswers: true, gameWrites: true, voiceAnnouncements: true, didYouMean: true });
  const reset = () => {
    cancelHeldAnswer();
    engineer.pitOrders.reset();
    engineer.questions.reset();
    engineer.driver = null;
    app.writes.length = 0;
    for (const m of menu) m.current = 0;
  };
  try {
    for (const lang of ["fr", "en", "es", "de", "it", "pt", "pt-PT", "ru", "pl", "nl"]) {
      const s = SAID[lang.slice(0, 2)];
      const t = await benchT(lang);
      const ask = (q: string) => askEngineer(q, { lang, t });
      reset();
      await ask(s.order);
      const r = await ask("zorglub patatra");
      const label = (/\b40\b/.exec(r.text) ?? [])[0];
      ok(label === "40" && engineer.pitOrders.waiting, `${lang} : pas compris, l'ordre est relu (${r.text})`);
      ok(!/[.]{2}|[?!] ?\./.test(r.text) && !/[|{}]/.test(r.text), `${lang} : phrase propre`);
      await ask(s.yes);
      eq(app.writes, ["FUEL:40"], `${lang} : le oui écrit ce qui vient d'être relu`);
    }
    const t = await benchT("fr");
    const ask = (q: string) => askEngineer(q, { lang: "fr", t });

    reset();
    eq(/40|attend/.test((await ask("zorglub patatra")).text), false, "aucun ordre : réponse habituelle");

    reset();
    await ask("mets 40 litres");
    const asked = await ask("quel temps il va faire");
    ok(!/tu veux dire|c'est ça|tu me demandes/i.test(asked.text), `pas de seconde question pendant qu'un ordre attend (${asked.text})`);
    ok(/40/.test(asked.text), "et l'ordre est relu après la réponse");

    reset();
    await ask("mets 40 litres");
    const gap = await ask("quel est l'écart devant");
    ok(/40 l/.test(gap.text), `question comprise : répondue, puis l'ordre relu (D-141) (${gap.text})`);

    // Freinage : la relecture attend, le « oui » d'ici là n'écrit rien (D-117).
    reset();
    await ask("mets 40 litres");
    engineer.driver = { brake: 1, steer: 0, distToBrake: 5000, speedMs: 50, at: Date.now() };
    await ask("zorglub patatra");
    await ask("oui");
    eq(app.writes, [], "relecture retenue par le freinage : rien d'écrit");
    await ask("annule tout");
    engineer.driver = null;
    await ask("oui");
    eq(app.writes, [], "« annule tout » pendant le freinage : ordre vraiment abandonné");
    // Coach IA : sa réponse libre ne change pas l'ordre, et le pilote l'entend.
    useAppStore.setState({ aiCoachEnabled: true, aiProvider: "ollama", aiModel: "essai", aiVoiceProvider: "", aiVoiceModel: "" });
    for (const [text, what] of [["Garde ton rythme, la piste sèche.", "réponse de l'IA"], [null, "IA en panne"]] as const) {
      reset();
      ai = text;
      await ask("mets 40 litres");
      app.spoken.length = 0;
      const r = await ask("zorglub patatra machin chose");
      await new Promise((done) => setTimeout(done, 30));
      ok(/40/.test(app.spoken.join(" ") || r.text) && engineer.pitOrders.waiting, `${what} : l'ordre est relu (${app.spoken.join(" / ") || r.text})`);
      await ask("oui");
      eq(app.writes, ["FUEL:40"], `${what} : le oui écrit ce qui a été relu`);
    }
    reset();
    ai = "Garde ton rythme, la piste sèche.";
    eq(/40|attend/.test((await ask("zorglub patatra machin chose")).text), false, "IA, aucun ordre : réponse habituelle");
  } finally {
    reset();
    useAppStore.setState(before);
    app.restore();
  }
}

export async function run(): Promise<void> {
  await amounts();
  await safetyNet();
}
