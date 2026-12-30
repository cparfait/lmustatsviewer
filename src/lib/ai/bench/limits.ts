/**
 * Limites des offres gratuites (`npm run ai:bench -- limits [fournisseur…]`) : combien de
 * tokens prend chaque demande de l'app, et ce que le service dit qu'il reste. Sert à traduire
 * une offre gratuite en temps de jeu. Dure environ une minute.
 *
 * Peu gourmand exprès : les quotas du jour ne sont pas vidés, ils sont lus dans les en-têtes.
 * Seul le rythme par minute est cherché en rafale, chez ceux qui ne le publient pas.
 */

import { sampleLiveData } from "@/components/overlay/sampleData";
import { REMARK_TASK, remarkContext } from "@/lib/engineer/aiRemarks";
import { aiTopicChoices } from "@/lib/engineer/router";
import { withFit } from "../coach";
import { capContext, contextLimit, fitInput } from "../context/budget";
import { setFreeFallbackSource, withFreeFallback } from "../freeFallback";
import { defaultModel } from "../models";
import { POST_RACE_MAX_TOKENS, postRacePrompt } from "../prompts/postrace";
import { systemPrompt } from "../prompts/system";
import { languageLock, radioSystemPrompt, voiceUserMessage } from "../prompts/radio";
import { FREE_PROVIDERS } from "../providers/free";
import type { AIMessage, AIProvider } from "../types";
import { analysis, benchRaceContext, readKeys } from "./free";
import { BENCH_CASES, benchContext } from "./reference";

/** Rafale : demandes minuscules, arrêtée au premier refus. */
const BURST: Record<string, number> = { nvidia: 50, kilo: 30 };
const BURST_PARALLEL = 5;

interface Reply { status: number; usage: string; headers: string; retryS: number; error: string }

async function post(p: AIProvider, model: string, key: string, messages: AIMessage[], maxTokens: number, stream = false): Promise<Reply> {
  // Corps de l'app (`stream` change la marge et la réflexion), lu d'un bloc pour avoir le décompte.
  const body = { ...(p.buildBody(messages, model, maxTokens, stream) as object), stream: false };
  let r: Response;
  let text: string;
  try {
    r = await fetch(p.chatUrl(model, key), {
      method: "POST", headers: p.buildHeaders(key), body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
    });
    text = await r.text();
  } catch (e) {
    return { status: 0, usage: "", headers: "", retryS: 0, error: e instanceof Error ? e.message : String(e) };
  }
  const headers = [...r.headers].filter(([k]) => /limit|remaining|quota|retry-after/i.test(k) && !/expose/i.test(k)).map(([k, v]) => `${k}=${v}`).join(" ");
  let usage = "";
  try {
    const u = (JSON.parse(text) as { usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } }).usage;
    if (u) usage = `entrée ${u.prompt_tokens ?? "?"}, sortie ${u.completion_tokens ?? "?"}, en cache ${u.prompt_tokens_details?.cached_tokens ?? 0}`;
  } catch {
    /* corps d'erreur non JSON : montré tel quel */
  }
  return { status: r.status, usage, headers, retryS: Number(r.headers.get("retry-after")) || 0, error: r.ok ? "" : text.replace(/\s+/g, " ").slice(0, 260) };
}

function requests(p: AIProvider): { name: string; messages: AIMessage[]; max: number; stream?: boolean }[] {
  const c = BENCH_CASES[0];
  const system = { role: "system" as const, content: radioSystemPrompt("fr") };
  const topics = Object.entries(aiTopicChoices()).map(([id, d]) => `- ${id}: ${d}`).join("\n");
  const remark = remarkContext({
    facts: [{ key: "pace", text: "Pace is dropping: last 3 laps 0.6 s slower than the median." }],
    data: sampleLiveData(300), classScope: true, notes: "", said: [],
  });
  return [
    { name: "choix du sujet", max: 16, messages: [{ role: "system", content: "Route the driver's question to ONE intent id from the list. Reply with the id only, or none." }, { role: "user", content: `Intents:\n${topics}\n\nQuestion: ${c.ask.fr}` }] },
    { name: "question radio", max: 160, messages: [system, { role: "user", content: voiceUserMessage({ question: c.ask.fr, contextText: benchContext(c), lang: "fr", radio: true }) }] },
    { name: "remarque", max: 160, messages: [system, { role: "user", content: [remark, REMARK_TASK, languageLock("fr")].join("\n\n") }] },
    { name: "analyse complète", max: POST_RACE_MAX_TOKENS.full, stream: true, messages: analysis(p, "full") },
  ];
}

async function measure(p: AIProvider, key: string): Promise<void> {
  const say = (s: string) => console.log(`  [${p.id}] ${key ? s.split(key).join("(clé)") : s}`);
  try {
    const r = await fetch(p.modelsUrl(key), { headers: p.buildHeaders(key), signal: AbortSignal.timeout(20_000) });
    if (!r.ok) return say(`! clé ou service refusé : HTTP ${r.status}`);
    const model = defaultModel(p, p.parseModels(await r.json()).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)));
    say(`modèle : ${model}`);
    for (const q of requests(p)) {
      let a = await post(p, model, key, q.messages, q.max, q.stream);
      if (a.status === 429 && a.retryS > 0 && a.retryS <= 60) {
        say(`${q.name} : refus 429, attendre ${a.retryS} s (${a.error})`);
        await new Promise((done) => setTimeout(done, (a.retryS + 1) * 1000));
        a = await post(p, model, key, q.messages, q.max, q.stream);
      }
      say(`${q.name} : ${a.status ? `HTTP ${a.status}` : "pas de réponse"} ; ${a.usage || a.error} ; ${a.headers || "aucune limite annoncée"}`);
    }
    const max = BURST[p.id] ?? 0;
    if (!max) return;
    const start = Date.now();
    let sent = 0;
    let ok = 0;
    let stop = "";
    const worker = async () => {
      while (!stop && sent < max && Date.now() - start < 60_000) {
        sent++;
        const a = await post(p, model, key, [{ role: "user", content: "Reply with the single word: OK" }], 1);
        if (a.status === 200) ok++;
        else if (a.status) stop ||= `HTTP ${a.status} ${a.error} ${a.headers}`;
      }
    };
    await Promise.all(Array.from({ length: BURST_PARALLEL }, worker));
    say(`rafale : ${ok} réussies sur ${sent} en ${((Date.now() - start) / 1000).toFixed(0)} s ; ${stop || "aucun refus"}`);
  } catch (e) {
    say(`! ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Longue course : le plafond de contexte de l'app est atteint, comme après 6 h de roulage. */
function longThread(p: AIProvider): AIMessage[] {
  const laps = Array.from({ length: 220 }, (_, i) => `L${i + 1} | 3:${(28 + (i % 7) * 0.413).toFixed(3)} | S1 ${(33 + (i % 5) * 0.127).toFixed(3)} | fuel ${(90 - (i % 12) * 6.8).toFixed(1)} l | tyres ${(98 - (i % 30) * 1.4).toFixed(1)} %`);
  const context = capContext(`${benchRaceContext()}\n\n## Stints\n${laps.join("\n")}`, contextLimit(p));
  return [
    { role: "system", content: systemPrompt("fr") },
    { role: "user", content: `${postRacePrompt("full", "fr")}\n\n---\n${context}` },
  ];
}

/**
 * Longue analyse, puis suite et questions radio aussitôt après (`npm run ai:bench -- long`) :
 * mêmes réduction (`fitInput`) et relais (`withFreeFallback`) que l'app, chez les services qui
 * ont un quota par modèle (D-129).
 */
export async function benchLong(): Promise<number> {
  const targets = FREE_PROVIDERS.filter((p) => p.freeTier?.perModelQuota);
  const keys = await readKeys(targets);
  setFreeFallbackSource(() => ({ enabled: true, configured: targets.map((p) => p.id), keys: Object.fromEntries(keys) }));
  for (const p of targets) {
    const apiKey = keys.get(p.id);
    if (!apiKey) continue;
    const say = (s: string) => console.log(`  [${p.id}] ${s.split(apiKey).join("(clé)")}`);
    try {
      const r = await fetch(p.modelsUrl(apiKey), { headers: p.buildHeaders(apiKey), signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`clé ou service refusé : HTTP ${r.status}`);
      const model = defaultModel(p, p.parseModels(await r.json()).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)));
      const run = async (name: string, messages: AIMessage[], max: number, stream: boolean) => {
        const size = (ms: AIMessage[]) => ms.reduce((n, m) => n + m.content.length, 0);
        const got = await withFreeFallback({ provider: p, model, apiKey }, (tg) => withFit(tg.provider, async (limit) => {
          const sent = fitInput(messages, limit);
          const a = await post(tg.provider, tg.model, tg.apiKey, sent, max, stream);
          say(`${name}, ${tg.model} : ${size(messages)} → ${size(sent)} caractères ; HTTP ${a.status} ; ${a.usage || a.error}`);
          if (a.status !== 200) throw new Error(`HTTP ${a.status}: ${a.error}`);
          return tg.model;
        }));
        say(`${name} : réussie avec ${got}`);
      };
      const thread = longThread(p);
      const follow: AIMessage[] = [...thread, { role: "assistant", content: "Analyse de la course. ".repeat(220) }, { role: "user", content: "Et sur le dernier relais, que faire de mieux ?" }];
      const radio = requests(p)[1];
      for (const [name, messages, max, stream] of [
        ["longue analyse", thread, POST_RACE_MAX_TOKENS.full, true],
        ["suite d'analyse", follow, 900, true],
        ["question radio", radio.messages, radio.max, false],
      ] as const) await run(name, messages, max, stream).catch((e: Error) => say(`${name} : ÉCHEC, ${e.message}`));
    } catch (e) {
      say(`! ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log("\n===== FIN =====");
  return 0;
}

export async function benchLimits(only: string[] = []): Promise<number> {
  const targets = FREE_PROVIDERS.filter((p) => !only.length || only.includes(p.id));
  const keys = await readKeys(targets);
  console.log("\nMesure en cours, environ une minute.\n");
  await Promise.all(targets.filter((p) => !p.needsKey || keys.get(p.id)).map((p) => measure(p, keys.get(p.id) ?? "")));
  console.log("\n===== FIN =====");
  return 0;
}
