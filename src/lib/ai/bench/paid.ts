/**
 * Contrôle des IA payantes avant chaque sortie de l'app (`npm run ai:bench -- paid`, RELEASE.md
 * §A.6). Sans clé et gratuit : lit le catalogue public d'OpenRouter, qui reprend les modèles et les
 * prix de chaque éditeur (un éditeur peut être plus cher chez lui). Il signale, il ne corrige rien : un modèle ou un coût affiché se
 * change après vérification sur la page de l'éditeur.
 */

import { measuredModel } from "../costEstimate";
import { getProvider } from "../providers";

const CATALOGUE_URL = "https://openrouter.ai/api/v1/models";
/** Fournisseur de l'app → éditeur dans le catalogue. */
const VENDORS: Record<string, string> = {
  anthropic: "anthropic",
  openai: "openai",
  google: "google",
  mistral: "mistralai",
  deepseek: "deepseek",
};
/** Nom chez l'éditeur, différent de celui du catalogue. */
const NATIVE: Record<string, string> = { "deepseek-flash": "deepseek-v4.1-flash-1214" };
const RECENT_DAYS = 90;

/** Date du dernier contrôle : les nouveautés sont comptées depuis elle. */
export const PAID_CHECKED = "2026-12-30";
/**
 * Prix au dernier contrôle, en dollars par million de tokens (entrée, sortie), des modèles dont
 * l'app affiche le coût (`costEstimate.ts`). À remettre à jour avec les coûts mesurés.
 */
export const PAID_PRICES: Record<string, readonly [number, number]> = {
  "openai/gpt-6-luna": [0.1, 0.5],
  "google/gemma-4-31b-it": [0.087, 0.146],
  "google/gemma-4-26b-a4b-it": [0.0455, 0.221],
  "mistralai/mistral-5-flash": [0.084, 0.24],
  "mistralai/mistral-5-nano": [0.042, 0.12],
  "deepseek/deepseek-v4.1-flash-1214": [0.15, 0.6],
  "moonshotai/kimi-k3.2-flash": [0.3, 1.2],
  "anthropic/claude-haiku-5.5": [0.1, 0.5],
  "google/gemini-3.5-flash-lite": [0.3, 2.5],
  "openai/gpt-6.1-terra": [1, 5],
  "anthropic/claude-sonnet-5.6": [2, 10],
};

export interface CatalogueModel {
  id: string;
  created: number;
  pricing: { prompt: string; completion: string };
  expiration_date?: string | null;
  architecture?: { output_modalities?: string[] };
}

const norm = (id: string) => id.toLowerCase().replace(/[._]/g, "-").replace(/-20\d{2}-?\d{2}-?\d{2}$/, "");
/** Dollars par million de tokens, sans les restes de calcul binaire. */
const perMillion = (price: string) => Number((Number(price) * 1e6).toPrecision(6));
const show = (m: CatalogueModel) => `${perMillion(m.pricing.prompt)} $ / ${perMillion(m.pricing.completion)} $`;

/** Points à revoir et nouveautés, d'après le catalogue. */
export function reviewPaid(catalogue: readonly CatalogueModel[], now = Date.now()): { review: string[]; news: string[] } {
  const review: string[] = [];
  const news: string[] = [];
  // « :batch », « :free »… : variantes d'un même modèle.
  const plain = catalogue.filter((m) => !m.id.includes(":"));
  for (const [id, [input, output]] of Object.entries(PAID_PRICES)) {
    const m = plain.find((x) => x.id === id);
    if (!m) review.push(`${id} : plus au catalogue, mais son coût est affiché dans l'app`);
    else if (perMillion(m.pricing.prompt) !== input || perMillion(m.pricing.completion) !== output)
      review.push(`${id} : prix changé, ${input} $ / ${output} $ → ${show(m)} ; refaire son coût`);
  }
  for (const [providerId, vendor] of Object.entries(VENDORS)) {
    const p = getProvider(providerId);
    if (!p) continue;
    const own = plain.filter((m) => m.id.startsWith(`${vendor}/`));
    for (const { id } of p.fallbackModels) {
      if (id.endsWith("-latest")) continue; // alias tenu à jour par l'éditeur
      const m = own.find((x) => norm(x.id.slice(vendor.length + 1)) === norm(NATIVE[id] ?? id));
      if (!m) review.push(`${p.name} : « ${id} » introuvable au catalogue, à vérifier sur ${p.docsUrl}`);
      else if (m.expiration_date) review.push(`${p.name} : « ${id} » : fin le ${m.expiration_date} chez OpenRouter, à confirmer sur ${p.docsUrl}`);
    }
    const since = Math.min(Date.parse(PAID_CHECKED), now - RECENT_DAYS * 86_400_000) / 1000;
    const recent = own
      .filter((m) => m.created >= since && (m.architecture?.output_modalities ?? ["text"]).join() === "text")
      .sort((a, b) => b.created - a.created);
    for (const m of recent) {
      const day = new Date(m.created * 1000).toISOString().slice(0, 10);
      news.push(`${p.name} : ${m.id}, ${day}, ${show(m)}${measuredModel(m.id) ? ", coût mesuré" : ""}`);
    }
  }
  return { review, news };
}

export async function benchPaid(): Promise<number> {
  const r = await fetch(CATALOGUE_URL, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`catalogue : HTTP ${r.status}`);
  const { data } = (await r.json()) as { data: CatalogueModel[] };
  const { review, news } = reviewPaid(data);
  console.log(`IA payantes, ${data.length} modèles au catalogue. Dernier contrôle : ${PAID_CHECKED}.`);
  console.log(`\nÀ revoir (${review.length}) :`);
  for (const l of review) console.log(`  ! ${l}`);
  console.log(`\nModèles récents (prix en entrée / sortie, par million de tokens) :`);
  for (const l of news) console.log(`  · ${l}`);
  return 0;
}
