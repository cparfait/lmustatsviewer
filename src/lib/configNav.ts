/**
 * Navigation de la Config (refonte du 2026-12-03, « tout changer pour la lisibilité ») :
 * une vue d'ensemble et 9 menus rangés par ce que le joueur veut faire, au lieu de 10
 * (la régie tablette a son menu depuis le 2026-12-03).
 * Les anciens liens (`/config?cat=voice`, `?cat=regie`…) restent valables : ils ouvrent le
 * nouveau menu et descendent à la bonne section.
 */
export type CatId = "home" | "me" | "radio" | "coach" | "display" | "setups" | "share" | "regie" | "advanced" | "credits";

export const CAT_IDS: readonly CatId[] = ["home", "me", "display", "radio", "coach", "setups", "regie", "share", "advanced", "credits"];

/** Menus qui ont des réglages fins repliés sous « Plus de réglages ». Aucun depuis le
 *  2026-12-03 (demande de Cris) : chaque page montre tout. */
export const CATS_WITH_MORE: readonly CatId[] = [];

/** Ancien identifiant de menu → nouveau menu (+ section où descendre). */
const LEGACY: Record<string, { cat: CatId; anchor?: string }> = {
  profile: { cat: "me" },
  voice: { cat: "radio" },
  coach: { cat: "coach" },
  /** Coach IA (liens des pages Analyse, Aide, visite guidée). */
  ai: { cat: "coach", anchor: "cfg-ai" },
  display: { cat: "display" },
  lab: { cat: "setups" },
  community: { cat: "share", anchor: "cfg-community" },
  /** Ancien menu Outils & diagnostic, fusionné dans Maintenance. */
  tools: { cat: "advanced", anchor: "cfg-tools" },
  maintenance: { cat: "advanced", anchor: "cfg-maintenance" },
  credits: { cat: "credits" },
};

/** Menu (et section) demandés par l'adresse `?cat=…`, anciens noms compris ; null sinon. */
export function resolveCat(search: string): { cat: CatId; anchor?: string; label?: string } | null {
  const params = new URLSearchParams(search);
  const wanted = params.get("cat");
  if (!wanted) return null;
  // `&label=…` : titre d'un réglage où descendre (liens « Régler » de la fenêtre Aide).
  const label = params.get("label") ?? undefined;
  if ((CAT_IDS as readonly string[]).includes(wanted)) return { cat: wanted as CatId, label };
  const legacy = LEGACY[wanted];
  return legacy ? { ...legacy, label } : null;
}

const MORE_KEY = "lmu-config-more";

/** « Plus de réglages » ouvert, par menu (retenu sur ce PC). */
export function readMoreOpen(expertFallback: boolean): Partial<Record<CatId, boolean>> {
  try {
    const raw = localStorage.getItem(MORE_KEY);
    if (raw) {
      const v: unknown = JSON.parse(raw);
      if (v && typeof v === "object") return v as Partial<Record<CatId, boolean>>;
    }
  } catch {
    /* stockage indisponible */
  }
  // Ancien « mode expert » activé : tout reste visible après la mise à jour.
  return expertFallback ? Object.fromEntries(CATS_WITH_MORE.map((c) => [c, true])) : {};
}

export function writeMoreOpen(v: Partial<Record<CatId, boolean>>): void {
  try {
    localStorage.setItem(MORE_KEY, JSON.stringify(v));
  } catch {
    /* stockage indisponible : l'état vaut pour cette visite */
  }
}
