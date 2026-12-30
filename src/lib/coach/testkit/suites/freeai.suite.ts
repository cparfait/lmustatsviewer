/**
 * Suite « fournisseurs IA gratuits » : enregistrement dans le catalogue, clé
 * facultative (pas d'en-tête Authorization vide), tri des catalogues mélangés
 * (voix, embeddings, modèles payants) et message d'erreur dédié à la limite
 * gratuite.
 */

import { section, ok, eq } from "../assert";
import { PROVIDERS, getProvider } from "@/lib/ai/providers";
import {
  DROPPED_FREE_PROVIDERS,
  FREE_LIST_URL,
  cohereProvider,
  freeLimitsText,
  FREE_PROVIDERS,
  isFreeListProvider,
  kiloProvider,
  llm7Provider,
  nvidiaProvider,
  ovhcloudProvider,
} from "@/lib/ai/providers/free";
import { openaiProvider, openrouterProvider } from "@/lib/ai/providers/openai-compat";
import { googleProvider } from "@/lib/ai/providers/google";
import {
  findOllamaModel,
  OLLAMA_DEFAULT_PORT,
  OLLAMA_KEEP_ALIVE,
  ollamaLoadBody,
  ollamaProvider,
  parseOllamaPort,
  setOllamaPort,
  setOllamaThink,
} from "@/lib/ai/providers/ollama";
import { friendlyError } from "@/lib/ai/coach";
import { defaultModel, fetchModels } from "@/lib/ai/models";
import { ai, config } from "@/lib/api";
import { missingPermission, permissionLabel } from "@/lib/cloudVoiceProviders";
import {
  freeFallbackModel,
  freeFallbackTargets,
  freeRelayPossible,
  isBusyError,
  isFreeLimitError,
  setFreeFallbackSource,
  withBusyRelay,
  withFreeFallback,
} from "@/lib/ai/freeFallback";

const t = (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key);

export async function run(): Promise<void> {
  section("ai.free.catalogue");
  for (const p of FREE_PROVIDERS) {
    ok(PROVIDERS.includes(p), `${p.id} est dans la liste des fournisseurs`);
    ok(!!p.freeTier && freeLimitsText(p.freeTier, t) !== "", `${p.id} : limites renseignées, ou dites non publiées`);
    ok(/^[a-z0-9-]+$/.test(p.id), `${p.id} : id accepté par le stockage chiffré des clés`);
    ok(p.fallbackModels.length > 0, `${p.id} : liste de repli hors-ligne`);
  }
  eq(new Set(PROVIDERS.map((p) => p.id)).size, PROVIDERS.length, "ids uniques");
  ok(getProvider("openai")?.freeTier === undefined, "OpenAI n'est pas marqué gratuit");
  ok(!!getProvider("google")?.freeTier, "Google marqué gratuit");
  // Revue du 2026-12-30 (D-125) : plus d'accès API gratuit, mais toujours proposés.
  for (const id of ["mistral", "huggingface", "ollama-cloud"]) {
    ok(!!getProvider(id) && !getProvider(id)?.freeTier, `${id} : proposé, plus marqué gratuit`);
    ok(!isFreeListProvider(id), `${id} : liste classique`);
  }
  // OVHcloud et LLM7 (D-126) : plus proposés, encore connus des pilotes qui les ont.
  eq(DROPPED_FREE_PROVIDERS.map((p) => p.id), ["ovhcloud", "llm7"], "fournisseurs retirés");
  for (const p of DROPPED_FREE_PROVIDERS) {
    ok(p.freeTier?.dropped === true && getProvider(p.id) === p, `${p.id} : retiré, carte existante gardée`);
    ok(!FREE_PROVIDERS.includes(p) && isFreeListProvider(p.id), `${p.id} : absent des deux menus d'ajout`);
    eq(freeFallbackModel(p), null, `${p.id} : plus jamais pris en relais`);
  }
  // Essai avec clés du 2026-12-30 (D-128).
  eq(FREE_PROVIDERS.map((p) => p.id), ["groq", "cohere", "nvidia", "kilo"], "ordre : Groq en tête, Kilo en dernier");
  eq(PROVIDERS.filter((p) => p.freeTier?.recommended).map((p) => p.id), ["groq"], "un seul conseillé : Groq");
  ok(!kiloProvider.fallbackModels.some((m) => m.id.includes("lightning")), "Kilo : Lightning retiré");
  ok(!cohereProvider.fallbackModels.some((m) => m.id.includes("plus")), "Cohere : Command A+ retiré");
  eq(freeLimitsText({ limits: "" }, t), "config.aiFreeLimitsUnpublished", "limites non publiées : dit en clair");
  // Bascule : le modèle de relais fait partie des modèles connus du fournisseur.
  for (const p of PROVIDERS) {
    const relay = freeFallbackModel(p);
    if (relay) ok(p.fallbackModels.some((m) => m.id === relay), `${p.id} : modèle de relais dans sa liste de repli`);
  }

  section("ai.ollama");
  eq(PROVIDERS[0].id, "ollama", "Ollama en tête du catalogue");
  eq(freeFallbackModel(ollamaProvider), null, "Ollama ne reçoit pas la bascule des offres gratuites");
  eq(parseOllamaPort(""), OLLAMA_DEFAULT_PORT, "port vide : valeur par défaut");
  eq(parseOllamaPort(" 11500 "), 11500, "port saisi, blancs ignorés");
  for (const bad of ["0", "65536", "abc", "11434/x", "-1", "1.5"]) eq(parseOllamaPort(bad), null, `port refusé : ${bad}`);
  eq(ollamaProvider.modelsUrl(""), "http://localhost:11434/api/tags", "modèles sur le port par défaut");
  setOllamaPort(11500);
  eq(ollamaProvider.chatUrl("", ""), "http://localhost:11500/api/chat", "analyse sur le port réglé");
  eq(ollamaProvider.streamChatUrl?.("", ""), "http://localhost:11500/api/chat", "conversation sur le port réglé");
  eq(ollamaProvider.modelsUrl(""), "http://localhost:11500/api/tags", "modèles sur le port réglé");
  setOllamaPort(OLLAMA_DEFAULT_PORT);
  const installed = ollamaProvider.parseModels({ models: [{ name: "gemma4:12b" }, { model: "local:latest" }] });
  eq(findOllamaModel(installed, "gemma4:12b")?.id, "gemma4:12b", "Ollama : modèle installé reconnu");
  eq(findOllamaModel(installed, "local")?.id, "local:latest", "Ollama : tag latest implicite conservé");
  eq(findOllamaModel(installed, "gemma-4-26b-a4b-it"), undefined, "Ollama : ancien identifiant Google absent");
  eq(findOllamaModel(installed, "gemma4"), undefined, "Ollama : ne substitue pas un autre tag au tag latest");
  eq(ollamaProvider.parseModels({ models: [] }), [], "Ollama : catalogue vide valide");

  // Retour joueur (2026-12-25) : le modèle repartait à froid pendant une séance.
  type OllamaBody = { keep_alive?: string; options?: { num_ctx?: number } };
  const msgs = [{ role: "user" as const, content: "x" }];
  for (const th of [false, true]) {
    setOllamaThink(th);
    const load = ollamaLoadBody("gemma4:12b") as OllamaBody;
    const ask = ollamaProvider.buildBody(msgs, "gemma4:12b", 1200) as OllamaBody;
    const radio = ollamaProvider.buildBody(msgs, "gemma4:12b", 200, true) as OllamaBody;
    const tag = th ? "réflexion" : "sans réflexion";
    eq(load.options?.num_ctx, ask.options?.num_ctx, `Ollama (${tag}) : chargement et question, même fenêtre (pas de rechargement)`);
    eq(radio.options?.num_ctx, ask.options?.num_ctx, `Ollama (${tag}) : radio et analyse, même fenêtre`);
    eq(load.keep_alive, OLLAMA_KEEP_ALIVE, `Ollama (${tag}) : chargement gardé en mémoire`);
    eq(ask.keep_alive, OLLAMA_KEEP_ALIVE, `Ollama (${tag}) : chaque question prolonge la garde`);
  }
  setOllamaThink(false);

  const { listModels } = ai;
  const { get: getConfig } = config;
  try {
    ai.listModels = async () => ({ models: [] });
    config.get = async () => JSON.stringify(installed);
    eq(await fetchModels(ollamaProvider, ""), [], "Ollama : aucun modèle du cache quand le serveur n'en a plus");
  } finally {
    ai.listModels = listModels;
    config.get = getConfig;
  }

  section("ai.free.cle");
  for (const p of [ovhcloudProvider, kiloProvider, llm7Provider]) {
    ok(!p.needsKey && !!p.freeTier?.noKey, `${p.id} : utilisable sans clé`);
    ok(!p.buildHeaders("").some(([k]) => k === "Authorization"), `${p.id} : pas d'Authorization sans clé`);
    ok(p.buildHeaders("abc").some(([k, v]) => k === "Authorization" && v === "Bearer abc"), `${p.id} : clé envoyée si saisie`);
  }
  ok(getProvider("groq")?.needsKey === true, "Groq : clé exigée");
  ok(openaiProvider.buildHeaders("").some(([k]) => k === "Authorization"), "OpenAI : en-tête inchangé");

  section("ai.free.corps");
  type Body = { max_tokens: number; chat_template_kwargs?: { enable_thinking?: boolean } };
  const cap = (m: string, n: number) => (cohereProvider.buildBody(msgs, m, n, true) as Body).max_tokens;
  eq(cap("command-a-03-2025", 8000), 8192, "Cohere Command A : analyse complète plafonnée à 8 192 (refus réel à 9 024)");
  eq(cap("command-a-03-2025", 400), 1424, "Cohere : analyse rapide inchangée");
  eq(cap("command-r7b-12-2024", 8000), 4096, "Cohere R7B : 4 096 au plus");
  const long = nvidiaProvider.buildBody(msgs, "m", 400, true) as Body;
  ok(long.max_tokens === 400 + 4096 && !("chat_template_kwargs" in long), "NVIDIA, analyse : place pour réfléchir");
  const again = nvidiaProvider.noReasoningBody?.(long) as Body;
  eq(again.chat_template_kwargs?.enable_thinking, false, "NVIDIA, réponse vide : relance sans réflexion");
  eq(nvidiaProvider.noReasoningBody?.(again), null, "NVIDIA : une seule relance");
  const short = nvidiaProvider.buildBody(msgs, "m", 160) as Body;
  eq(short.chat_template_kwargs?.enable_thinking, false, "NVIDIA, radio : sans réflexion");
  const plain = nvidiaProvider.fallbackBody?.(short) as Body;
  ok(!("chat_template_kwargs" in plain) && plain.max_tokens === short.max_tokens, "NVIDIA, champ refusé : renvoyé sans lui");
  eq(nvidiaProvider.fallbackBody?.(plain), null, "NVIDIA : plus rien à enlever");
  ok(!("chat_template_kwargs" in (openaiProvider.buildBody(msgs, "m", 160) as object)), "autres fournisseurs : corps inchangé");

  section("ai.free.modeles");
  const ovh = ovhcloudProvider
    .parseModels({
      data: [
        "stable-diffusion-xl-base-v10",
        "bge-m3",
        "Qwen3-Embedding-8B",
        "nvr-tts-de-de",
        "whisper-large-v3",
        "Qwen3Guard-Gen-8B",
        "gpt-oss-120b",
        "Mistral-Small-3.2-24B-Instruct-2506",
      ].map((id) => ({ id })),
    })
    .map((m) => m.id);
  eq(ovh, ["gpt-oss-120b", "Mistral-Small-3.2-24B-Instruct-2506"], "OVHcloud : seuls les modèles de chat");
  const kilo = kiloProvider
    .parseModels({ data: [{ id: "kilo-auto/free" }, { id: "x/y:free" }, { id: "anthropic/claude-x" }] })
    .map((m) => m.id);
  eq(kilo, ["kilo-auto/free", "x/y:free"], "Kilo : seuls les modèles gratuits");
  const llm7 = llm7Provider
    .parseModels({
      data: [
        { id: "gpt-oss:20b", tier: "turbo", model_type: "chat" },
        { id: "gpt-6-sol", tier: "pro", model_type: "chat" },
        { id: "whisper-x", tier: "turbo", model_type: "audio_to_text" },
      ],
    })
    .map((m) => m.id);
  eq(llm7, ["gpt-oss:20b"], "LLM7 : palier gratuit et chat seulement");
  // Google liste pêle-mêle Gemma, variantes spécialisées et Gemini : le premier
  // de la liste sert de modèle par défaut, ce doit être un Gemini Flash stable.
  const g = ["generateContent"];
  const google = googleProvider
    .parseModels({
      models: [
        { name: "models/gemma-4-26b-a4b-it", supportedGenerationMethods: g },
        { name: "models/gemini-3.7-flash-image", supportedGenerationMethods: g },
        { name: "models/gemini-3.8-pro-preview", supportedGenerationMethods: g },
        { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: g },
        { name: "models/gemini-3.6-flash", supportedGenerationMethods: g },
        { name: "models/gemini-3.7-pro", supportedGenerationMethods: g },
        { name: "models/gemini-3.7-flash", supportedGenerationMethods: g },
        { name: "models/gemini-embedding-2", supportedGenerationMethods: ["embedContent"] },
      ],
    })
    .map((m) => m.id);
  eq(
    google,
    [
      "gemini-3.7-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.7-pro",
      "gemini-3.8-pro-preview",
      "gemini-3.7-flash-image",
      "gemma-4-26b-a4b-it",
    ],
    "Google : Gemini Flash stable en tête, Gemma en dernier",
  );
  ok(openrouterProvider.fallbackModels.some((m) => m.id === "openrouter/free"), "OpenRouter : routeur gratuit en repli");

  section("ai.free.erreur");
  const rate = friendlyError(new Error("HTTP 429: too many"), t, kiloProvider);
  ok(rate.startsWith("coach.errRateFree") && rate.includes("Kilo"), "429 gratuit → limite rappelée");
  // Refus réel d'OVHcloud sans clé (2026-12-30).
  const tooLong = 'HTTP 400: {"message":"Prompt too long, max size allowed for unauthenticated users is 1000 characters"}';
  for (const m of [tooLong, "HTTP 429: too many"]) {
    ok(friendlyError(new Error(m), t, ovhcloudProvider).startsWith("coach.errFreeDropped"), `OVHcloud retiré, message clair : ${m.slice(0, 8)}`);
  }
  ok(!friendlyError(new Error(tooLong), t, openaiProvider).startsWith("coach.errFreeDropped"), "autre fournisseur : inchangé");
  eq(friendlyError(new Error("HTTP 429: too many"), t, openaiProvider), "coach.errRate", "429 payant inchangé");
  eq(friendlyError(new Error("HTTP 429: too many"), t), "coach.errRate", "sans fournisseur : inchangé");
  eq(friendlyError(new Error("HTTP 401: bad"), t, ovhcloudProvider), "coach.errKey", "401 gratuit : clé");
  // Offre mixte (Z.ai) : limite gratuite seulement sur un modèle gratuit.
  const zai = getProvider("zai")!;
  ok(
    friendlyError(new Error("HTTP 429: x"), t, zai, "glm-4.7-flash").startsWith("coach.errRateFree"),
    "Z.ai, modèle Flash : limite gratuite",
  );
  eq(friendlyError(new Error("HTTP 429: x"), t, zai, "glm-5.3"), "coach.errRate", "Z.ai, modèle payant : message habituel");
  ok(
    friendlyError(new Error("HTTP 429: x"), t, zai).startsWith("coach.errRatePartial"),
    "Z.ai, modèle inconnu : message qui évoque les deux",
  );
  ok(
    friendlyError(new Error("HTTP 429: x"), t, getProvider("google")!, "gemini-x").startsWith("coach.errRatePartial"),
    "Google (modèles gratuits non distinguables) : message qui évoque les deux",
  );

  section("ai.free.offre-mixte");
  for (const id of ["openrouter", "google", "zai"]) {
    ok(getProvider(id)?.freeTier?.partial === true, `${id} : offre mixte (« Modèles gratuits »)`);
  }
  for (const id of ["ovhcloud", "kilo", "llm7", "groq"]) {
    ok(!getProvider(id)?.freeTier?.partial, `${id} : entièrement gratuit`);
  }

  // GLM-5.3-Flash et GLM-4.7-FlashX sont facturés : « Flash » ne veut pas dire gratuit.
  for (const id of ["glm-4.7-flash", "glm-4.5-flash", "glm-4.6v-flash"]) ok(zai.freeTier?.isFreeModel?.(id) === true, `Z.ai ${id} : gratuit`);
  for (const id of ["glm-5.3-flash", "glm-4.7-flashx", "glm-4.6v-flashx", "glm-5.4"]) {
    ok(zai.freeTier?.isFreeModel?.(id) === false, `Z.ai ${id} : payant`);
  }
  // Premier modèle posé d'office : jamais un modèle payant chez une offre mixte.
  const listed = (...ids: string[]) => ids.map((id) => ({ id, label: id }));
  eq(defaultModel(zai, listed("glm-5.4", "glm-5.3-flash")), "glm-5.4", "Z.ai : plus de modèle gratuit saturé posé d'office");
  eq(defaultModel(openrouterProvider, listed("anthropic/claude-x", "x/y:free")), "openrouter/free", "OpenRouter : routeur gratuit par défaut");
  eq(defaultModel(ovhcloudProvider, listed("Qwen3.8-27B", "gpt-oss-120b")), "Qwen3.8-27B", "OVHcloud : le plus récent, inchangé");
  // Catalogues réels du 2026-12-30 : le premier de la liste est un modèle de code ou de traduction.
  eq(defaultModel(getProvider("nvidia")!, listed("bigcode/starcoder2-15b", "nvidia/nemotron-3-ultra-550b-a55b")), "nvidia/nemotron-3-ultra-550b-a55b", "NVIDIA : pas un modèle de code");
  eq(
    defaultModel(ovhcloudProvider, [
      { id: "Olala-v1.0-translate", label: "", createdAt: 9 },
      { id: "gpt-oss-120b", label: "", createdAt: 2 },
      { id: "Qwen3.8-27B", label: "", createdAt: 5 },
    ]),
    "Qwen3.8-27B",
    "OVHcloud : le plus récent des modèles connus",
  );
  eq(defaultModel(kiloProvider, listed("scaledown/toolcall:free", "x/y:free")), "scaledown/toolcall:free", "aucun modèle connu : le premier, comme avant");
  eq(defaultModel(getProvider("google")!, listed("gemini-2.5-flash", "gemini-3.8-flash")), "gemini-3.8-flash", "Google : modèle retiré sauté, inchangé");
  eq(defaultModel(openaiProvider, []), "", "liste vide : aucun modèle");

  section("ai.free.bascule");
  eq(freeFallbackModel(openrouterProvider), "openrouter/free", "OpenRouter : bascule sur le routeur gratuit");
  eq(freeFallbackModel(getProvider("google")!), null, "Google : jamais en bascule (modèle gratuit non garanti)");
  eq(freeFallbackModel(getProvider("mistral")!), null, "Mistral : jamais en bascule");
  eq(freeFallbackModel(openaiProvider), null, "OpenAI : jamais en bascule");
  eq(freeFallbackModel(getProvider("groq")!), "openai/gpt-oss-120b", "Groq : 1er modèle de repli");
  const src = {
    enabled: true,
    configured: ["openai", "google", "openrouter", "ovhcloud", "kilo", "groq"],
    keys: { openai: "o", google: "g", openrouter: "r", ovhcloud: "paid" },
  };
  const fromLlm7 = freeFallbackTargets("llm7", src);
  eq(
    fromLlm7.map((x) => `${x.provider.id}|${x.model}|${x.apiKey}`),
    ["openrouter|openrouter/free|r", "kilo|kilo-auto/free|"],
    "cibles : gratuites, configurées, OVHcloud retiré, Groq sans clé écarté",
  );
  ok(!freeFallbackTargets("kilo", src).some((x) => x.provider.id === "kilo"), "jamais le fournisseur d'origine");
  eq(freeFallbackTargets("llm7", { ...src, enabled: false }).length, 0, "réglage coupé : aucune bascule");
  ok(isFreeLimitError("HTTP 429: x", kiloProvider, "m"), "429 gratuit = limite");
  ok(isFreeLimitError(tooLong, ovhcloudProvider, "m"), "OVHcloud retiré : demande trop longue → relais");
  ok(!isFreeLimitError(tooLong, kiloProvider, "m"), "demande trop longue ailleurs : pas de bascule");
  ok(isFreeLimitError("HTTP 402: x", openrouterProvider, "openrouter/free"), "402 sur modèle :free = limite");
  ok(!isFreeLimitError("HTTP 429: x", openrouterProvider, "anthropic/claude-x"), "OpenRouter, modèle payant : pas de bascule");
  ok(isFreeLimitError("HTTP 429: x", zai, "glm-4.7-flash"), "Z.ai, modèle Flash = limite");
  ok(!isFreeLimitError("HTTP 429: x", zai, "glm-5.3"), "Z.ai, modèle payant : pas de bascule");
  ok(!isFreeLimitError("HTTP 429: x", getProvider("google")!, "gemini-x"), "Google : jamais de bascule depuis lui");
  ok(!isFreeLimitError("HTTP 429: x", openaiProvider, "m"), "429 payant : pas de bascule");
  ok(!isFreeLimitError("HTTP 500: x", ovhcloudProvider, "m"), "500 : pas de bascule");

  // Réglage affiché seulement si un relais existe vraiment (section gratuite).
  const relay = (configured: string[], keys: Record<string, string> = {}) =>
    freeRelayPossible({ configured, keys });
  ok(!relay(["kilo"]), "un seul fournisseur gratuit : pas de relais");
  ok(!relay(["google", "mistral"], { google: "g", mistral: "m" }), "offres mixtes seules : pas de relais");
  ok(!relay(["huggingface", "ovhcloud"], { huggingface: "h" }), "Hugging Face (payant) → pas de départ de bascule");
  eq(freeFallbackTargets("kilo", { enabled: true, configured: ["llm7", "ovhcloud"], keys: { llm7: "paid" } }), [], "fournisseurs retirés : jamais appelés par la bascule");
  ok(relay(["zai", "kilo"], { zai: "z" }), "Z.ai (modèle gratuit) → Kilo : relais possible");
  eq(freeFallbackTargets("kilo", { enabled: true, configured: ["zai"], keys: { zai: "z" } }), [], "Z.ai : plus jamais pris en relais");
  ok(!relay(["zai", "kilo"]), "Z.ai sans clé : inutilisable, pas de relais");
  ok(!relay(["kilo", "groq"]), "Groq sans clé : pas de relais");
  ok(relay(["kilo", "groq"], { groq: "q" }), "Kilo ↔ Groq : relais possible");
  ok(!relay(["ovhcloud", "llm7"]), "fournisseurs retirés entre eux : pas de relais");
  ok(relay(["ovhcloud", "kilo"]), "OVHcloud déjà ajouté → Kilo : relais possible");

  section("ai.free.section");
  ok(isFreeListProvider("ovhcloud") && isFreeListProvider("cohere"), "liste gratuite : OVHcloud (retiré), Cohere…");
  ok(
    !isFreeListProvider("openrouter") && !isFreeListProvider("google") && !isFreeListProvider("zai"),
    "OpenRouter, Google, Z.ai : section classique",
  );
  ok(PROVIDERS.some((p) => p.id === "zai"), "Z.ai reste disponible (liste classique)");
  ok(!FREE_PROVIDERS.some((p) => p.id === "zai"), "Z.ai : plus dans le menu gratuit (D-128)");
  ok(!isFreeListProvider("openai"), "OpenAI : jamais dans la section gratuite");
  ok(FREE_LIST_URL.startsWith("https://github.com/"), "lien vers le projet GitHub");

  setFreeFallbackSource(() => ({ enabled: true, configured: ["ovhcloud", "kilo"], keys: {} }));
  const calls: string[] = [];
  const got = await withFreeFallback({ provider: ovhcloudProvider, model: "m", apiKey: "" }, async (tg) => {
    calls.push(tg.provider.id);
    if (tg.provider.id === "ovhcloud") throw new Error("HTTP 429: limit");
    return `ok:${tg.model}`;
  });
  eq(got, "ok:kilo-auto/free", "429 → réponse du fournisseur suivant");
  eq(calls, ["ovhcloud", "kilo"], "origine puis bascule");
  let thrown = "";
  try {
    await withFreeFallback({ provider: ovhcloudProvider, model: "m", apiKey: "" }, async () => {
      throw new Error("HTTP 401: bad key");
    });
  } catch (e) {
    thrown = (e as Error).message;
  }
  eq(thrown, "HTTP 401: bad key", "autre erreur : relancée telle quelle");
  setFreeFallbackSource(() => ({ enabled: false, configured: [], keys: {} }));

  section("ai.google.sature");
  const google3 = getProvider("google")!;
  const lite = "gemini-3.5-flash-lite";
  for (const m of ["gemini-3.8-flash", "gemini-3.6-flash", "models/gemini-3.8-flash", "gemini-flash-latest"]) eq(google3.busyModel?.(m), lite, `Google ${m} : secours Flash-Lite`);
  for (const m of [lite, "gemini-3.7-pro", "gemini-3.7-flash-image"]) eq(google3.busyModel?.(m), null, `Google ${m} : pas de secours`);
  ok(isBusyError("HTTP 503: high demand") && isBusyError("requête stream IA: error sending request (timeout)"), "503 et délai dépassé : saturé");
  ok(!isBusyError("HTTP 429: x") && !isBusyError("HTTP 500: x") && !isBusyError("error sending request"), "limite, 500, hors ligne : pas saturé");
  const tried: string[] = [];
  const saturated = async (tg: { model: string; apiKey: string }) => {
    tried.push(`${tg.model}|${tg.apiKey}`);
    if (tg.model !== lite) throw new Error("HTTP 503: high demand");
    return "ok";
  };
  const flash = { provider: google3, model: "gemini-3.8-flash", apiKey: "g" };
  eq(await withFreeFallback(flash, saturated), "ok", "Flash saturé : réponse de Flash-Lite");
  eq(await withFreeFallback(flash, saturated), "ok", "question suivante : réponse aussi");
  eq(tried, ["gemini-3.8-flash|g", `${lite}|g`, `${lite}|g`], "même clé ; Flash saturé mis de côté pour la suivante");
  const busyErr = async (m: string, err: string) => withBusyRelay({ ...flash, model: m }, async () => { throw new Error(err); }).catch((e: Error) => e.message);
  eq(await busyErr("gemini-3.6-flash", "HTTP 503: x"), "HTTP 503: x", "secours en échec aussi : première erreur rendue");
  tried.length = 0;
  await withBusyRelay({ ...flash, model: "gemini-3.1-flash" }, async (tg) => { tried.push(tg.model); throw new Error("HTTP 401: x"); }).catch(() => {});
  eq(tried, ["gemini-3.1-flash"], "clé refusée : pas de secours");

  // Voix en ligne : clé ElevenLabs à droits restreints (message réel du 2026-10-21).
  section("voix-en-ligne.permission");
  const raw =
    'Internal error: HTTP 401: {"detail":{"type":"authentication_error","code":"unauthorized",' +
    '"message":"The API key you used is missing the permission voices_read to execute this operation.",' +
    '"status":"missing_permissions","request_id":"81fdc4115b9106c210b5259f2317bcdf"}}';
  eq(missingPermission(raw), "voices_read", "permission manquante reconnue");
  eq(permissionLabel("voices_read"), "Voices → Read", "libellé de la page des clés ElevenLabs");
  eq(permissionLabel("speech_history_read"), "speech history read", "permission inconnue : lisible");
  eq(missingPermission('HTTP 401: {"detail":{"status":"missing_permissions"}}'), "", "refus sans nom de permission");
  eq(missingPermission('HTTP 401: {"detail":{"status":"invalid_api_key"}}'), null, "clé invalide : autre erreur");
  eq(missingPermission("error sending request"), null, "erreur réseau : autre erreur");
}
