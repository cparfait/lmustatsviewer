/**
 * Rubrique du garage présentée comme dans le jeu : une ligne par réglage
 * (« Compression de ressort »), une colonne par position (à gauche, 3e ressort,
 * à droite). Les colonnes n'existent que si la voiture a ces réglages : pas de
 * colonne 3e ressort sur une voiture qui n'en a pas, pas de colonnes du tout
 * pour une rubrique de lignes simples (Moteur, Électronique…).
 *
 * Le contenu d'une case est fourni par l'appelant (valeur seule, ou valeur et
 * boutons de cran en édition). Une ligne dont toutes les cases sont sans effet
 * sur la voiture est grisée et passe en bas de la rubrique.
 */

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { garageLines, garagePosLabel, type GaragePos, type GarageRow } from "@/lib/setupParams";
import { cn } from "@/lib/utils";

export function GarageTable<T>({
  title,
  rows,
  cell,
  inert = () => false,
  changed = () => false,
  compact = false,
}: {
  title?: string;
  rows: readonly GarageRow<T>[];
  /** Contenu d'une case (valeur, et boutons en édition). */
  cell: (row: GarageRow<T>) => ReactNode;
  /** Réglage sans effet sur cette voiture : grisé. */
  inert?: (row: GarageRow<T>) => boolean;
  /** Réglage modifié : mis en avant. */
  changed?: (row: GarageRow<T>) => boolean;
  compact?: boolean;
}) {
  const { i18n } = useTranslation();
  const { cols, lines } = garageLines(rows, inert);
  // Une ligne simple (sans colonne) se range dans la première colonne, comme au jeu.
  const slots: (GaragePos | null)[] = cols.length ? cols : [null];
  const grid = { gridTemplateColumns: `minmax(7rem, 1.3fr) repeat(${slots.length}, minmax(0, 1fr))` };
  const pad = compact ? "py-1" : "py-2";
  return (
    <div>
      {(title || cols.length > 0) && (
        <div className="grid items-end gap-x-3 border-b border-border/60 pb-1.5 mb-0.5" style={grid}>
          <h3 className={cn("font-garage uppercase text-primary truncate leading-none", compact ? "text-sm" : "text-2xl")}>{title}</h3>
          {cols.map((c) => (
            <span key={c} className={cn("font-garage uppercase text-muted-foreground text-right truncate leading-none", compact ? "text-xs" : "text-base")}>
              {garagePosLabel(c, i18n.language)}
            </span>
          ))}
        </div>
      )}
      {lines.map((line, i) => (
        <div
          key={`${line.base}|${i}`}
          className={cn("grid items-center gap-x-3 border-b border-border/40 px-1", pad, line.inert && "text-muted-foreground/60")}
          style={grid}
        >
          <span className={cn("truncate font-semibold", compact ? "text-xs" : "text-sm")} title={line.base}>
            {line.base}
          </span>
          {slots.map((slot, j) => {
            const r = line.cells.get(slot) ?? (j === 0 && cols.length ? line.cells.get(null) : undefined);
            return (
              <div
                key={slot ?? "_"}
                className={cn(
                  "flex justify-end min-w-0 rounded",
                  r && !line.inert && inert(r) && "opacity-60",
                  r && changed(r) && "bg-primary/10 text-primary font-semibold",
                )}
              >
                {r ? cell(r) : null}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
