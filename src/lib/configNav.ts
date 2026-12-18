/**
 * Navigation de la Config (refonte du 2026-12-03, « tout changer pour la lisibilité ») :
 * une vue d'ensemble et 9 menus rangés par ce que le joueur veut faire, au lieu de 10
 * (la régie tablette a son menu depuis le 2026-12-03).
 * Les anciens liens (`/config?cat=voice`, `?cat=regie`…) restent valables : ils ouvrent le
 * nouveau menu et descendent à la bonne section.
 */
export type CatId = "home" | "me" | "radio" | "coach" | "display" | "setups" | "share" | "regie" | "advanced" | "credits";

export const CAT_IDS: readonly CatId[] = ["home", "me", "display", "radio", "coach", "setups", "regie", "share", "advanced", "credits"];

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
