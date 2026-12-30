/**
 * Coût approximatif du Coach IA (`src/lib/ai/costEstimate.ts`), montré à l'activation : les
 * montants viennent des mesures, un modèle inconnu n'en reçoit aucun, un service gratuit
 * n'est jamais annoncé payant.
 */

import { eq, ok, section } from "../assert";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import { COST_HOURS, COST_TIERS, coachBilling, formatCost, measuredModel, peakHoursText, sessionCost } from "@/lib/ai/costEstimate";
import { localModelAdvice, ollamaPullCommand } from "@/lib/ai/localModel";
import { FREE_PROVIDERS } from "@/lib/ai/providers/free";
import { setCustomProviders } from "@/lib/ai/providers/custom";
import { coachProviderIsPaid } from "@/lib/useCostNotice";

export function run(): void {
  section("coût du Coach IA");

  // Totaux de l'étude, remarques comprises (cents : 1,3 / 4,7 / 17 et 39 / 145 / 526).
  const cents = (tier: number, remarks: boolean) => COST_HOURS.map((h) => Math.round(sessionCost(COST_TIERS[tier].model, h, remarks) * 1000) / 10);
  eq(cents(0, true).join(), "1.3,4.7,17.1", "GPT-6 Luna : mêmes montants que l'étude");
  // À un cent près : l'étude part des mesures non arrondies.
  cents(2, true).forEach((c, i) => ok(Math.abs(c - [38.7, 144.7, 525.6][i]) < 1, `Claude Sonnet 5.6, ${COST_HOURS[i]} h : même montant que l'étude`));
  ok(cents(0, false)[1] < cents(0, true)[1], "sans remarques spontanées, c'est moins cher");
  // Textes du guide : « quelques centimes » et « plus d'un dollar » pour 6 h, remarques coupées ou non.
  for (const r of [false, true]) {
    ok(cents(0, r)[1] >= 2 && cents(0, r)[1] < 10, "6 h, économique : quelques centimes");
    ok(cents(2, r)[1] > 100 && cents(2, r)[1] < 200, "6 h, haut de gamme : plus d'un dollar");
  }

  eq(measuredModel("anthropic/claude-sonnet-5.6")?.label, "Claude Sonnet 5.6", "id OpenRouter reconnu");
  eq(measuredModel("claude-sonnet-5-6")?.label, "Claude Sonnet 5.6", "id du fournisseur reconnu");
  eq(measuredModel("deepseek/deepseek-v4.1-flash-1214")?.label, "DeepSeek V4.1 Flash", "DeepSeek reconnu");
  eq(measuredModel("gpt-6-luna-2026-09-22")?.label, "GPT-6 Luna", "id daté reconnu");
  for (const id of ["", "gpt-6-luna-pro", "anthropic/claude-sonnet-5.6:batch", "claude-opus-5-6", "constructor"]) {
    eq(measuredModel(id), undefined, `« ${id} » : pas mesuré, aucun montant`);
  }

  // Chez l'éditeur en direct : Mistral est 2,5 fois plus cher que chez OpenRouter.
  const six = (id: string, provider?: string) => sessionCost(measuredModel(id, provider)!, 6, true);
  for (const id of ["mistral-5-flash", "mistral-5-nano"]) ok(Math.abs(six(id, "mistral") / six(`mistralai/${id}`, "openrouter") - 2.5) < 1e-9, `${id} : 2,5 fois plus cher chez Mistral`);
  eq(six("mistral-5-0-flash", "mistral"), six("mistral-5-flash", "mistral"), "autre nom chez Mistral : même prix");
  eq(measuredModel("deepseek-flash", "deepseek")?.label, "DeepSeek V4.1 Flash", "DeepSeek en direct : nom de l'éditeur reconnu");
  eq(measuredModel("deepseek-flash", "openrouter"), undefined, "nom propre à DeepSeek : inconnu ailleurs");
  eq(measuredModel("gpt-6-luna", "openai"), COST_TIERS[0].model, "OpenAI : même prix des deux côtés");
  const ds = measuredModel("deepseek-flash", "deepseek")!;
  eq(peakHoursText(ds, "fr", new Date("2026-12-30T12:00:00Z")).split(", ").length, 2, "DeepSeek : deux plages d'heures pleines");
  eq(COST_TIERS.filter((c) => c.model.peakUtc).length, 0, "autres modèles : pas d'heures pleines");
  for (const dict of [fr, en]) ok(dict.aiCost.dated.includes("{{date}}"), "date des prix affichée en tête du tableau");

  eq(coachBilling("ollama", "gemma4:e4b", false), "free", "Ollama : gratuit");
  eq(coachBilling("ollama", "gpt-oss:120b-cloud", false), "unknown", "Ollama, modèle hébergé en ligne : pas dit gratuit");
  const custom = (baseUrl: string) => {
    setCustomProviders([{ id: "custom-test", name: "Test", baseUrl }]);
    const r = coachBilling("custom-test", "m", false);
    setCustomProviders([]);
    return r;
  };
  for (const u of ["http://localhost:1234/v1", "http://127.0.0.1:8000/v1", "http://192.168.1.20:1234/v1"]) eq(custom(u), "free", `${u} : serveur du pilote, gratuit`);
  for (const u of ["https://api.x.ai/v1", "https://10.example.com/v1", ""]) eq(custom(u), "unknown", `« ${u} » : service en ligne, pas dit gratuit`);
  eq(coachBilling("groq", "openai/gpt-oss-120b", true), "free", "Groq : gratuit, même avec une clé");
  eq(coachBilling("openrouter", "openrouter/free", true), "free", "OpenRouter : modèle gratuit");
  eq(coachBilling("openrouter", "openai/gpt-6-luna", true), "paid", "OpenRouter : modèle payant");
  eq(coachBilling("google", "gemini-3.5-flash-lite", true), "unknown", "Google : quota gratuit, on ne sait pas");
  eq(coachBilling("anthropic", "claude-sonnet-5-6", true), "paid", "Anthropic : payant");

  for (const id of ["groq", "nvidia", "ollama"]) ok(!coachProviderIsPaid(id), `${id} : pas d'avertissement « payant »`);
  for (const id of ["openai", "anthropic", "google", "openrouter", "mistral"]) ok(coachProviderIsPaid(id), `${id} : avertissement avant d'activer`);

  // Le guide cite chaque fournisseur de la section gratuite : à corriger si la liste change.
  for (const dict of [fr, en]) for (const p of FREE_PROVIDERS) ok(dict.coachGuide.s2P2.includes(p.name.split(" ")[0]), `guide : ${p.name} cité parmi les gratuits`);

  // Modèle local selon la carte : seuils de l'étude, tailles telles que Windows les annonce (un peu moins).
  const card = (gb: number) => { const a = localModelAdvice(gb * 1024 ** 3); return a.kind + " " + a.model + " " + a.gb; };
  eq(card(23.6), "fits gemma4:12b 24", "24 Go : gemma4:12b");
  eq(card(31.5), "fits gemma4:12b 32", "32 Go : gemma4:12b");
  eq(card(15.6), "fits gemma4:e4b 16", "16 Go : gemma4:e4b");
  eq(card(19.9), "fits gemma4:e4b 20", "20 Go : gemma4:e4b");
  eq(card(11.7), "untested gemma4:e4b 12", "12 Go : pas vérifié, pas conseillé");
  eq(ollamaPullCommand(localModelAdvice(23.6 * 1024 ** 3).model), "ollama pull gemma4:12b", "commande : le modèle de la carte");
  for (const gb of [0.1, 3.9, 7.8, 9.8]) eq(localModelAdvice(gb * 1024 ** 3).kind, "online", `${gb} Go : en ligne`);

  ok(/0,04/.test(formatCost(0.041, "fr")), "montant au centime");
  ok(formatCost(0.001, "en").startsWith("<"), "moins d'un centime : dit comme tel, jamais 0");
}
