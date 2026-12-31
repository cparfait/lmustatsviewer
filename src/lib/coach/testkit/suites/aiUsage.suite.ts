/**
 * Utilisation du Coach IA et questions non comprises (D-132) : tokens lus dans chaque forme de
 * réponse, coût jamais inventé, reste gratuit, noms masqués, rien d'autre n'est envoyé.
 */
import { eq, ok, section } from "../assert";
import type { AiUsageRow } from "@/lib/api";
import { measuredModel, tokensCost } from "@/lib/ai/costEstimate";
import { PAID_PRICES } from "@/lib/ai/bench/paid";
import { getProvider } from "@/lib/ai/providers";
import { cloudVoiceSnapshot, noteCloudFallback, resetCloudVoiceUsage } from "@/lib/cloudVoice";
import type { AIMessage } from "@/lib/ai/types";
import { estimateTokens, groupUsage, quotaLeft, UsageMeter, usageOf, callRow } from "@/lib/ai/usage";
import { LearnedPhrases } from "@/lib/engineer/didYouMean";
import type { DriverUtterance } from "@/lib/engineer/driverRadio";
import { heardWell, keepable, maskNames, MISSED_MAX, MissedPhrases, wasWrong, type SentPhrase } from "@/lib/engineer/missedPhrases";
import { route } from "@/lib/engineer/router";

function tokens(): void {
  section("utilisation IA — tokens annoncés");
  eq(usageOf({ usage: { prompt_tokens: 1200, completion_tokens: 40 } }), { input: 1200, output: 40 }, "OpenAI, Groq, Mistral, DeepSeek");
  eq(usageOf({ usage: { prompt_tokens: 10, completion_tokens: 4, cost: 0.0012 } }), { input: 10, output: 4, usd: 0.0012 }, "OpenRouter : coût réel");
  eq(usageOf({ usage: { input_tokens: 5, cache_read_input_tokens: 900, cache_creation_input_tokens: 100, output_tokens: 30 } }), { input: 1005, output: 30 }, "Claude : le cache compte dans l'entrée");
  eq(usageOf({ usageMetadata: { promptTokenCount: 700, candidatesTokenCount: 50, thoughtsTokenCount: 200 } }), { input: 700, output: 250 }, "Gemini : la réflexion compte dans la sortie");
  eq(usageOf({ message: { content: "ok" }, prompt_eval_count: 300, eval_count: 12 }), { input: 300, output: 12 }, "Ollama");
  for (const raw of [null, "x", {}, { usage: null }, { usage: { prompt_tokens: 0 } }, { choices: [] }]) eq(usageOf(raw), null, `rien d'annoncé : ${JSON.stringify(raw)}`);

  const claude = new UsageMeter();
  claude.feed('data: {"type":"message_start","message":{"usage":{"input_tokens":800,"output_tokens":1}}}');
  claude.feed('data: {"type":"content_block_delta","delta":{"text":"usage"}}');
  claude.feed('data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":95}}');
  claude.feed("data: [DONE] usage");
  eq(claude.usage, { input: 800, output: 95 }, "flux de Claude : entrée au début, sortie à la fin");
  const groq = new UsageMeter();
  groq.feed('data: {"choices":[],"x_groq":{"usage":{"prompt_tokens":6674,"completion_tokens":500}}}');
  eq(groq.usage, { input: 6674, output: 500 }, "flux de Groq");
  const none = new UsageMeter();
  none.feed('data: {"choices":[{"delta":{"content":"Salut"}}]}');
  eq(none.usage, null, "flux sans décompte");

  const body = (id: string, stream: boolean) => getProvider(id)!.buildBody([{ role: "user", content: "x" }], "m", 100, stream) as Record<string, unknown>;
  for (const id of ["openai", "deepseek"]) {
    eq(body(id, true).stream_options, { include_usage: true }, `${id} : décompte demandé en streaming`);
    ok(!("stream_options" in body(id, false)), `${id} : rien de plus hors streaming`);
  }
  for (const id of ["groq", "mistral", "openrouter", "nvidia", "cohere"]) ok(!("stream_options" in body(id, true)), `${id} : corps inchangé`);
}

function cost(): void {
  section("utilisation IA — coût et reste gratuit");
  // Une seule vérité pour les prix : ceux que `ai:bench -- paid` compare au catalogue.
  for (const [id, price] of Object.entries(PAID_PRICES)) eq([...measuredModel(id)!.price], [...price], `${id} : même prix que le contrôle des IA payantes`);
  const night = new Date("2026-12-30T20:00:00Z");
  eq(tokensCost("gpt-6-luna", "openai", 1e6, 1e6, night), 0.6, "prix d'entrée plus prix de sortie");
  ok(Math.abs(tokensCost("mistral-5-flash", "mistral", 1e6, 0, night)! - 0.21) < 1e-9, "Mistral en direct : 2,5 fois le prix d'OpenRouter");
  const flash = (iso: string) => tokensCost("deepseek-flash", "deepseek", 1e6, 0, new Date(iso));
  eq([flash("2026-12-30T02:00:00Z"), flash("2026-12-30T12:00:00Z"), flash("2027-01-02T02:00:00Z")], [0.3, 0.15, 0.15], "DeepSeek : double en heures pleines, pas le samedi");
  eq(tokensCost("claude-opus-4-1", "anthropic", 1000, 10), null, "modèle sans prix connu : aucun montant");

  const msgs: AIMessage[] = [{ role: "system", content: "a".repeat(290) }, { role: "user", content: "b".repeat(290) }];
  const row = (id: string, model: string, usage: Parameters<typeof callRow>[1], hasKey = true) =>
    callRow({ provider: getProvider(id)!, model, use: "radio", hasKey }, usage, msgs, "c".repeat(29), night);
  const paid = row("openai", "gpt-6-luna", { input: 1e6, output: 1e6 });
  eq([paid.usd, paid.unpriced, paid.estimated, paid.calls, paid.kind], [0.6, 0, 0, 1, "radio"], "payant : prix du modèle");
  const est = row("groq", "openai/gpt-oss-120b", null);
  eq([est.tokens_in, est.tokens_out, est.estimated, est.usd, est.unpriced], [200, 10, 1, 0, 0], "sans décompte : estimé d'après la longueur ; gratuit : 0");
  eq(row("openrouter", "x/inconnu", { input: 10, output: 5, usd: 0.002 }).usd, 0.002, "OpenRouter : le coût réel l'emporte");
  eq(row("openrouter", "openrouter/free", { input: 10, output: 5 }).unpriced, 0, "modèle gratuit d'OpenRouter : gratuit");
  eq([row("google", "gemini-3.8-flash", { input: 10, output: 5 }).usd, row("google", "gemini-3.8-flash", { input: 10, output: 5 }).unpriced], [0, 1], "Google : gratuit ou payant selon la clé, montant non deviné");
  eq(estimateTokens(0), 0, "texte vide : aucun token");

  const line = (over: Partial<AiUsageRow>): AiUsageRow => ({ day: "2026-12-30", provider: "groq", model: "a", kind: "radio", calls: 1, failed: 0, tokens_in: 10, tokens_out: 1, estimated: 0, usd: 0, unpriced: 0, ...over });
  const rows = [line({ calls: 40 }), line({ calls: 5, kind: "analysis" }), line({ model: "b", calls: 9, failed: 7 }), line({ day: "2026-12-29", calls: 80 }), line({ provider: "cohere", model: "c", day: "2026-12-02", calls: 300 })];
  eq(quotaLeft(rows, "groq", "a", "2026-12-30"), { left: 55, total: 100, per: "day" }, "Groq : par modèle et par jour, tous usages");
  eq(quotaLeft(rows, "groq", "b", "2026-12-30")?.left, 91, "une demande refusée n'use pas le quota");
  eq(quotaLeft(rows, "cohere", "c", "2026-12-30"), { left: 700, total: 1000, per: "month" }, "Cohere : par mois");
  eq(quotaLeft([line({ calls: 140 })], "groq", "a", "2026-12-30")?.left, 0, "jamais sous zéro");
  eq([quotaLeft(rows, "nvidia", "x"), quotaLeft(rows, "openai", "gpt-6-luna"), quotaLeft(rows, "openrouter", "openai/gpt-6-luna")], [null, null, null], "quota non publié ou modèle payant : rien");
  const g = groupUsage(rows, (r) => r.model);
  eq([g[0].key, g.find((x) => x.key === "a")!.total.calls, g.find((x) => x.key === "b")!.total.failed], ["c", 125, 7], "totaux par modèle, le plus utilisé d'abord");
}

async function missed(): Promise<void> {
  section("questions non comprises — ce qui est gardé");
  const names = ["Kévin Müller", "Jean de la Tour", "Ed"];
  eq(maskNames("il est où kevin muller", names), "il est où [nom]", "nom masqué, accents et casse ignorés");
  eq(maskNames("la tour et Jean devant", names), "la [nom] et [nom] devant", "chaque mot du nom de 3 lettres ou plus");
  eq(maskNames("je suis coincé", ["Ed"]), "je suis coincé", "nom trop court : pas de faux masque");
  eq(maskNames("где Иванов сейчас", ["Иванов"]), "где [nom] сейчас", "cyrillique");
  // Seuil de la dictée : 55 %, même sur deux mots ; sans mesure, la phrase est gardée.
  eq([0.2, 0.54, 0.55, 0.9, null, NaN].map((confidence) => heardWell({ confidence })), [false, false, true, true, true, true], "seuil de la dictée");
  eq(keepable("  combien  on tient ", []), "combien on tient", "espaces réduits");
  for (const t of ["", "pneus", "ecris a moi@exemple.fr", "appelle le 06 12 34 56 78", "x ".repeat(20), `le ${"a".repeat(150)}`]) eq(keepable(t, []), null, `jamais gardé : « ${t.slice(0, 30)} »`);

  const u = (text: string, at: number, over: Partial<DriverUtterance> = {}): DriverUtterance => ({ at, text, confidence: 0.9, via: "local", answered: true, cancelled: false, ...over });
  ok(wasWrong(u("et les pneus avant", 0), u("non je voulais dire l'essence", 5000)), "corrigé aussitôt : réponse à côté");
  ok(wasWrong(u("combien de tours avec cette essence", 0), u("combien de tours il reste d'essence", 9000)), "redemandé autrement : réponse à côté");
  ok(!wasWrong(u("et les pneus avant", 0), u("quel temps il fait", 5000)), "autre question : rien à redire");
  ok(!wasWrong(u("et les pneus avant", 0, { via: "ai" }), u("non pas ça", 5000)), "réponse de l'IA : pas une question incomprise");
  ok(!wasWrong(u("et les pneus avant", 0, { answered: false }), u("non pas ça", 5000)), "sans réponse : déjà comptée");
  ok(!wasWrong(undefined, u("non pas ça", 5000)), "première question de la séance");

  section("questions non comprises — liste et envoi");
  const m = new MissedPhrases();
  let saved = "";
  m.onChanged = (raw) => (saved = raw);
  ok(!m.auto, "envoi automatique coupé par défaut");
  const said = "raconte moi la gomme de Kevin";
  m.add(said, route(said, "fr").norm, "fr-FR", "none", ["Kevin Dupont"], 1);
  m.add(said.toUpperCase(), route(said, "fr").norm, "fr", "none", ["Kevin Dupont"], 2);
  m.add("les pneus alors", "les pneus alors", "fr", "wrong", [], 3);
  eq(m.items.map((x) => [x.text, x.n, x.lang]), [["raconte moi la gomme de [nom]", 2, "fr"], ["les pneus alors", 1, "fr"]], "même phrase : comptée, pas répétée");
  const again = new MissedPhrases();
  again.load(saved);
  eq(again.items, m.items, "relue telle quelle au démarrage");
  for (const bad of ["", "{", "null", '{"items":[{"text":1}]}', '{"auto":"oui"}']) {
    const x = new MissedPhrases();
    x.load(bad);
    eq([x.items.length, x.auto], [0, false], `réglage abîmé : ${bad}`);
  }

  const learned = new LearnedPhrases();
  m.setTopic(m.items[0], "yes", learned);
  eq(learned.items.length, 0, "jamais une commande ni un « oui »");
  m.setTopic(m.items[0], "tyres", learned);
  eq(learned.find(route(said, "fr").norm, "fr"), "tyres", "sens indiqué : retenu pour la prochaine fois");

  const posts: SentPhrase[][] = [];
  let fail = true;
  const post = async (b: SentPhrase[]) => {
    if (fail) throw new Error("HTTP 404");
    posts.push(b);
  };
  await m.send(post).catch(() => {});
  eq(m.pending().length, 2, "envoi raté : tout reste en attente");
  fail = false;
  eq(await m.send(post), 2, "deux questions parties");
  eq(posts[0], [
    { text: "raconte moi la gomme de [nom]", lang: "fr", why: "none", n: 2, topic: "tyres" },
    { text: "les pneus alors", lang: "fr", why: "wrong", n: 1 },
  ], "seulement le texte montré, la langue, le nombre et le sens");
  ok(!JSON.stringify(posts).toLowerCase().includes("kevin"), "aucun nom envoyé");
  eq([m.pending().length, m.items.length], [0, 2], "envoyées une seule fois, toujours visibles");
  m.add(said, route(said, "fr").norm, "fr", "none", ["Kevin Dupont"], 4);
  await m.send(post);
  eq(posts[1].map((x) => x.n), [1], "redite ensuite : seule la nouvelle fois part");
  m.remove(m.items[0]);
  eq(m.items.length, 1, "effacée");
  for (let i = 0; i < MISSED_MAX + 20; i++) m.add(`question numero ${"abcdefghij"[i % 10]}${"klmnopqrstuvwxyz"[Math.floor(i / 10)]}`, "x", "fr", "none", [], 10 + i);
  eq(m.items.length, MISSED_MAX, "liste bornée");
  posts.length = 0;
  await m.send(post);
  ok(posts.length === 3 && posts.every((b) => b.length <= 50), "envoyée par lots de 50");
}

async function voiceReset(): Promise<void> {
  section("utilisation IA — tout remettre à zéro (D-132)");
  noteCloudFallback();
  ok(cloudVoiceSnapshot().usage.fallbacks > 0, "voix en ligne : comptée");
  await resetCloudVoiceUsage().catch(() => {});
  const u = cloudVoiceSnapshot().usage;
  eq([u.chars, u.requests, u.cacheHits, u.fallbacks], [0, 0, 0, 0], "compteur de la voix en ligne remis à zéro aussi");
}

export async function run(): Promise<void> {
  await voiceReset();
  tokens();
  cost();
  await missed();
}
