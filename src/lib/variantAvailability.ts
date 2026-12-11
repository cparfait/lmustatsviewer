/**
 * Variantes dites selon la voix (docs/specs/PAQUET-PIPER-2026-12.md § 6.4).
 *
 * Les formulations « A | B | C » sont communes à toutes les voix. Quand le paquet de voix
 * (Derek) parle, une formulation qu'il n'a pas partirait sur Piper : deux voix dans la même
 * course. On ne tourne alors que parmi les formulations que le paquet peut dire (phrase
 * entière, ou parties fixes d'une annonce chiffrée recollée). Sans paquet en service (Piper,
 * voix en ligne du joueur, voix Windows), toutes les formulations restent permises.
 *
 * Calculé une fois par langue et par paquet (empreintes demandées en un seul lot au disque),
 * puis consulté sans attente par `VariantPicker.pick`.
 */

import i18n from "@/i18n";
import { isSegmentTemplateKey, stripEdges } from "@/lib/cloudVoiceSegments";
import { setVariantFilter, splitVariants } from "@/lib/engineer/variants";
import { normalizeForTts, voicePackInService } from "@/lib/voice";
import { subscribeVoicePack, voicePackActive, voicePackMissing } from "@/lib/voicePack";

const PLACEHOLDER_RE = /\{\{\s*\w+\s*\}\}/g;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

interface Blocked {
  lang: string;
  /** Formulations fixes absentes du paquet (texte brut, sans blancs de bord). */
  fixed: Set<string>;
  /** Formulations chiffrées dont une partie fixe manque au paquet. */
  patterns: RegExp[];
}

let blocked: Blocked | null = null;
let generation = 0;

const code = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();
/** Fin de phrase ignorée à la comparaison (comme `compileVariant`). */
const trimEnd = (s: string) => s.trim().replace(/[\s,.;:!?]+$/, "");

/** Gabarit d'une formulation chiffrée → expression qui reconnaît le texte une fois rempli. */
function patternOf(variant: string): RegExp {
  const parts = trimEnd(variant).split(PLACEHOLDER_RE);
  return new RegExp(`^${parts.map(escapeRe).join("(.+?)")}$`, "u");
}

/** Textes à variantes du dictionnaire (annonces `live`, réponses `coach`), avec leur chemin. */
function variantTexts(lang: string): { path: string; text: string }[] {
  const bundle = i18n.getResourceBundle(lang, "translation") as Record<string, unknown> | undefined;
  const out: { path: string; text: string }[] = [];
  const walk = (node: unknown, path: string) => {
    if (typeof node === "string") {
      if (node.includes("|")) out.push({ path, text: node });
    } else if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k);
    }
  };
  walk(bundle?.live, "live");
  walk(bundle?.coach, "coach");
  return out;
}

/**
 * Formulations absentes du paquet de la langue. Pure (hors `missing`) : testée sans disque.
 * `missing` reçoit des textes normalisés et rend ceux que le paquet n'a pas.
 */
export async function computeBlocked(
  lang: string,
  texts: { path: string; text: string }[],
  normalize: (s: string) => string,
  missing: (texts: string[]) => Promise<string[]>,
): Promise<Blocked> {
  const fixedOf = new Map<string, string>(); // variante brute → texte normalisé
  const partsOf = new Map<string, string[]>(); // variante chiffrée → parties fixes normalisées
  for (const { path, text } of texts) {
    const top = path.startsWith("live.") && path.split(".").length === 2 ? path.slice(5) : null;
    for (const v of splitVariants(text)) {
      if (!v.includes("{{")) {
        const n = normalize(v);
        if (n) fixedOf.set(v, n);
      } else if (top && isSegmentTemplateKey(top)) {
        // Seules les annonces recollables passent par le paquet ; les autres sont toujours Piper.
        const parts = trimEnd(v)
          .split(PLACEHOLDER_RE)
          .map((p) => stripEdges(normalize(p)))
          .filter(Boolean);
        partsOf.set(v, parts);
      }
    }
  }
  const all = [...new Set([...fixedOf.values(), ...[...partsOf.values()].flat()])];
  const absent = new Set(all.length ? await missing(all) : []);
  const fixed = new Set([...fixedOf].filter(([, n]) => absent.has(n)).map(([v]) => trimEnd(v)));
  const patterns = [...partsOf].filter(([, parts]) => parts.some((p) => absent.has(p))).map(([v]) => patternOf(v));
  return { lang, fixed, patterns };
}

/** La formulation (déjà remplie) peut-elle être dite par la voix en service ? */
export function variantSayable(variant: string, lang: string = i18n.language): boolean {
  const b = blocked;
  if (!b || b.lang !== code(lang) || !voicePackInService(lang)) return true;
  const v = trimEnd(variant);
  if (b.fixed.has(v)) return false;
  return !b.patterns.some((re) => re.test(v));
}

/** Recalcule pour la langue de l'app (paquet installé, changé, ou langue changée). */
export async function refreshVariantAvailability(lang: string = i18n.language): Promise<void> {
  const c = code(lang);
  const gen = ++generation;
  if (!voicePackActive(c)) {
    blocked = null;
    return;
  }
  const next = await computeBlocked(
    c,
    variantTexts(c),
    (s) => normalizeForTts(s, c),
    (texts) => voicePackMissing(texts, c),
  ).catch(() => null);
  if (gen === generation) blocked = next;
}

let started = false;

/** Branche le filtre (une fois, au démarrage après `loadVoicePacks`). */
export function initVariantAvailability(): void {
  if (started) return;
  started = true;
  setVariantFilter((v) => variantSayable(v));
  subscribeVoicePack(() => void refreshVariantAvailability());
  i18n.on("languageChanged", (l) => void refreshVariantAvailability(l));
  void refreshVariantAvailability();
}
