import type { LiveData } from "@/lib/api";
import type { Tr } from "@/i18n";

/** Props communes à tous les widgets d'overlay. */
export interface WidgetProps {
  data: LiveData;
  /** Éléments de contenu activés (clé → bool). */
  content: Record<string, boolean>;
  accent: string;
  t: Tr;
  /** Nombre de lignes réglé (classement, relatif) ; absent = défaut du widget. */
  rows?: number;
  /** Vignette de la page Overlays : le widget montre un exemple au lieu de rester vide. */
  sample?: boolean;
}
