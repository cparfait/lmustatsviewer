/**
 * Profil › Succès (Atelier, opt-in) : paliers bronze / argent / or calculés
 * depuis la base locale (`lib/achievements.ts`).
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Award } from "lucide-react";
import type { RaceActivityRow, RecordOverviewRow } from "@/lib/api";
import { evaluateAchievements, type AchievementGroup, type AchievementInput } from "@/lib/achievements";
import { FLAG_ACHIEVEMENTS, useConfigFlag } from "@/lib/configFlag";
import { SectionHead } from "@/components/ProfileOverview";
import { cn } from "@/lib/utils";
import { toUnit } from "@/lib/units";

const GROUPS: AchievementGroup[] = ["explore", "drive", "results", "records", "habits"];
const TIER_COLOR = ["text-muted-foreground/40", "text-amber-700", "text-slate-400", "text-yellow-500"];

export function AchievementsSection(props: Omit<AchievementInput, "records" | "activity"> & { records: RecordOverviewRow[]; activity: RaceActivityRow[] }) {
  const { t } = useTranslation();
  const on = useConfigFlag(FLAG_ACHIEVEMENTS);
  const states = useMemo(() => evaluateAchievements(props), [props]);
  if (!on) return null;
  const earned = states.filter((s) => s.tier > 0).length;

  return (
    <section>
      <SectionHead
        title={t("lab.ach.title")}
        action={<span className="text-xs text-muted-foreground tabular-nums">{t("lab.ach.count", { n: earned, total: states.length })}</span>}
      />
      <div className="flex flex-col gap-4">
        {GROUPS.map((g) => (
          <div key={g}>
            <p className="font-garage text-base font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">{t(`lab.ach.group.${g}`)}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {states
                .filter((s) => s.def.group === g)
                .map((s) => (
                  <div key={s.def.id} className={cn("flex items-start gap-3 rounded-lg border border-border bg-card p-3", s.tier === 0 && "opacity-70")}>
                    <Award className={cn("h-6 w-6 shrink-0", TIER_COLOR[s.tier])} aria-label={t(`lab.ach.tier.${s.tier}`)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-garage text-lg font-semibold uppercase leading-tight tracking-wide">{t(`lab.ach.a.${s.def.id}.name`)}</span>
                        <span className="text-micro text-muted-foreground">{t(`lab.ach.tier.${s.tier}`)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t(`lab.ach.a.${s.def.id}.desc`, { n: s.next ?? s.def.tiers[2] })}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-foreground/85" style={{ width: `${Math.round(s.progress * 100)}%` }} />
                        </div>
                        <span className="text-micro tabular-nums text-muted-foreground">
                          {/* Compteur de distance dans l'unité du palier, converti par la phrase (U-6). */}
                          {s.def.id === "distance" ? Math.round(toUnit("km", s.value)) : s.value}
                          {s.next != null ? ` / ${s.def.id === "distance" ? Math.round(toUnit("km", s.next)) : s.next}` : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">{t("lab.ach.hint")}</p>
      </div>
    </section>
  );
}
