/**
 * Banc des questions de référence (`scripts/ai-bench.mjs`). Appelle le fournisseur en direct
 * avec les mêmes corps, prompts et contrôles que la radio. La clé vient de `AI_BENCH_KEY`,
 * jamais de la ligne de commande (historique du terminal). `free` : essai des offres gratuites.
 */

import { finishAnswer } from "../coach";
import { radioSystemPrompt, voiceUserMessage } from "../prompts/radio";
import { getProvider, PROVIDERS } from "../providers";
import { stripThinking } from "../thinking";
import type { AIProvider } from "../types";
import { benchFree } from "./free";
import { benchLimits, benchLong } from "./limits";
import { benchPaid } from "./paid";
import { BENCH_CASES, BENCH_LANGS, benchBrief, benchContext, judge, type BenchCase, type BenchLang } from "./reference";

const PARALLEL = 3;
const TIMEOUT_MS = 60_000;

async function ask(provider: AIProvider, model: string, key: string, c: BenchCase, lang: BenchLang, context: string): Promise<string> {
  let body: unknown = provider.buildBody(
    [
      { role: "system", content: radioSystemPrompt(lang) },
      { role: "user", content: voiceUserMessage({ question: c.ask[lang], contextText: context, lang, radio: true, brief: benchBrief(c) }) },
    ],
    model,
    160,
  );
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(provider.chatUrl(model, key), {
      method: "POST",
      headers: provider.buildHeaders(key),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (r.ok) {
      const raw: unknown = await r.json();
      return finishAnswer(stripThinking(provider.parseResponse(raw)).trim(), provider.parseStop?.(raw) ?? null);
    }
    const next = attempt < 2 && r.status === 400 ? provider.fallbackBody?.(body) : null;
    if (!next) throw new Error(`HTTP ${r.status} : ${(await r.text()).slice(0, 200)}`);
    body = next;
  }
}

async function main(): Promise<number> {
  const [providerId, model, only] = process.argv.slice(2);
  if (providerId === "free") return benchFree(process.argv.slice(3));
  if (providerId === "limits") return benchLimits(process.argv.slice(3));
  if (providerId === "long") return benchLong();
  if (providerId === "paid") return benchPaid();
  const provider = providerId ? getProvider(providerId) : undefined;
  const key = process.env.AI_BENCH_KEY ?? "";
  if (!provider || !model || (provider.needsKey && !key)) {
    console.error("Usage : AI_BENCH_KEY=… npm run ai:bench -- <fournisseur> <modèle> [fr|en|es]");
    console.error("     ou : npm run ai:bench -- free   (offres gratuites, clés demandées une par une)");
    console.error("     ou : npm run ai:bench -- limits [fournisseur…]   (quotas gratuits et tokens par demande)");
    console.error("     ou : npm run ai:bench -- long   (Groq : longue analyse, suite et relais entre modèles)");
    console.error("     ou : npm run ai:bench -- paid   (IA payantes : prix changés, modèles retirés ou nouveaux, sans clé)");
    console.error(`Fournisseurs : ${PROVIDERS.map((p) => p.id).join(", ")}`);
    return 2;
  }
  const langs = BENCH_LANGS.filter((l) => !only || l === only);
  const jobs = BENCH_CASES.flatMap((c) => langs.map((lang) => ({ c, lang, context: benchContext(c, lang) })));
  let bad = 0;
  let failed = 0;
  const worker = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const name = `${j.c.id} [${j.lang}]`;
      try {
        const answer = await ask(provider, model, key, j.c, j.lang, j.context);
        const faults = judge(j.c, j.lang, answer, j.context);
        if (faults.length) bad++;
        console.log(`${faults.length ? "✗" : "✓"} ${name} : ${answer}${faults.map((f) => `\n    → ${f}`).join("")}`);
      } catch (e) {
        failed++;
        console.log(`! ${name} : pas de réponse (${e instanceof Error ? e.message : String(e)})`);
      }
    }
  };
  const total = jobs.length;
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log(`\n${provider.id} / ${model} : ${total - bad - failed} bonnes, ${bad} fautives, ${failed} sans réponse, sur ${total}.`);
  return bad || failed ? 1 : 0;
}

void main().then((code) => process.exit(code));
