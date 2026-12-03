import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Award, CalendarRange, Medal, Timer, TrendingUp, Trophy } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { isTauri, queries, type CareerRace } from "@/lib/api";
import { usePageState, useDropStaleChoice } from "@/lib/usePageState";
import { filterRaces, highlights, recurring, summarize, type OnlineFilter } from "@/lib/career";

/** Icône de chaque temps fort. */
const HL_ICON = { win: Trophy, bestFinish: Medal, mostGained: TrendingUp, longest: Timer } as const;

const fmtDate = (ts: number, lang: string) => new Date(ts * 1000).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });

/**
 * Section « Saison » de la page Profil (ex-page Carrière) : ce que le bilan du
 * Profil ne montre pas — temps forts, défaut récurrent, progression (5 premières
 * courses contre 5 dernières). Les filtres année / en ligne / classe cadrent la
 * période. (Carte récap et championnats retirés du Profil le 2026-10-16, à la
 * demande du mainteneur ; leur logique reste dans `lib/career.ts` et `lib/wrappedCard.ts`.)
 */
export function ProfileCareer() {
  const { t, i18n } = useTranslation();
  const [races, setRaces] = useState<CareerRace[] | null>(null);
  const [online, setOnline] = usePageState<OnlineFilter>("career.online", "all", {
    persist: true,
    allowed: ["all", "online", "offline"],
  });
  const [cls, setCls] = usePageState("career.cls", "", { persist: true });
  const [year, setYear] = usePageState("career.year", String(new Date().getFullYear()));

  useEffect(() => {
    if (!isTauri()) {
      setRaces([]);
      return;
    }
    void queries.getCareerRaces().then(setRaces).catch(() => setRaces([]));
  }, []);

  const years = useMemo(() => [...new Set((races ?? []).map((r) => new Date(r.timestamp * 1000).getFullYear()))].sort((a, b) => b - a), [races]);
  const classes = useMemo(() => [...new Set((races ?? []).map((r) => r.car_class))].sort(), [races]);
  // Classe relue d'un lancement précédent et absente des courses → « toutes ».
  useDropStaleChoice(cls, setCls, classes, "");
  const period = useMemo(() => {
    if (year === "all") return { from: null, to: null };
    const y = Number(year);
    return { from: Date.UTC(y, 0, 1) / 1000, to: Date.UTC(y + 1, 0, 1) / 1000 - 1 };
  }, [year]);
  const list = useMemo(() => filterRaces(races ?? [], { online, cls, ...period }), [races, online, cls, period]);
  const sum = useMemo(() => summarize(list), [list]);
  const hl = useMemo(() => highlights(list), [list]);
  const rec = useMemo(() => recurring(list), [list]);

  const lang = i18n.language;
  const pct = (x: number) => `${Math.round(x * 100)} %`;

  if (races == null) return null;

  const prog = sum.progress;
  const trend = prog ? (prog.after < prog.before ? "up" : prog.after > prog.before ? "down" : "flat") : null;

  return (
    <section>
      {/* Bandeau et cartes au gabarit des autres sections du Profil (Activité, Top par classe). */}
      <div className="bg-primary text-primary-foreground rounded-md mb-1.5 px-4 py-1 flex items-center gap-2">
        <CalendarRange className="h-4 w-4 opacity-90" />
        <h2 className="text-sm font-bold tracking-tight">{t("career.title")}</h2>
        <span className="rounded-full bg-primary-foreground/20 px-2 py-0.5 text-mini font-bold tabular-nums">{list.length}</span>
        <span className="text-mini opacity-80 truncate hidden sm:inline">{t("career.subtitle")}</span>
      </div>
      {/* Largeur au contenu, comme les filtres des autres pages (rien de tronqué). */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select
          value={year}
          onValueChange={setYear}
          ariaLabel={t("career.year")}
          options={[{ value: "all", label: t("career.allTime") }, ...years.map((y) => ({ value: String(y), label: String(y) }))]}
        />
        <Select
          value={online}
          onValueChange={(v) => setOnline(v as OnlineFilter)}
          ariaLabel={t("career.all")}
          options={[
            { value: "all", label: t("career.all") },
            { value: "online", label: t("career.online") },
            { value: "offline", label: t("career.offline") },
          ]}
        />
        <Select value={cls} onValueChange={setCls} ariaLabel={t("career.allClasses")} options={[{ value: "", label: t("career.allClasses") }, ...classes.map((c) => ({ value: c, label: c }))]} />
      </div>

      {list.length === 0 ? (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">{t("career.empty")}</CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* ── Temps forts ── */}
          <Card className="lg:col-span-3 p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-mini font-bold uppercase tracking-[0.15em] text-muted-foreground">{t("career.highlights")}</h3>
              <Award className="h-4 w-4 text-amber-500 shrink-0" />
            </div>
            {hl.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t("career.noHighlights")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-border/40">
                {hl.map((h) => {
                  const Icon = HL_ICON[h.kind];
                  return (
                    <li key={`${h.kind}-${h.race.session_id}`} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-sm leading-6">
                        {t(`career.hl.${h.kind}`, {
                          track: h.race.track,
                          pos: h.race.class_position,
                          cls: h.race.car_class,
                          date: fmtDate(h.race.timestamp, lang),
                          laps: h.race.laps,
                          places: h.kind === "mostGained" ? h.places : 0,
                        })}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* ── Progression et défaut récurrent ── */}
          <Card className="lg:col-span-2 p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-mini font-bold uppercase tracking-[0.15em] text-muted-foreground">{t("career.progress")}</h3>
              <TrendingUp className="h-4 w-4 text-emerald-500 shrink-0" />
            </div>
            {prog ? (
              <div className="mt-3">
                <p
                  className={cn(
                    "text-2xl font-black tabular-nums leading-none",
                    trend === "up" ? "text-emerald-500" : trend === "down" ? "text-destructive" : "text-foreground",
                  )}
                >
                  {trend === "up" ? "↗" : trend === "down" ? "↘" : "→"} {pct(1 - prog.after)}
                </p>
                <p className="mt-1 text-micro text-muted-foreground leading-tight">
                  {t("career.progressSub", { before: pct(1 - prog.before), after: pct(1 - prog.after) })}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">{t("career.progressNeed")}</p>
            )}
            {rec && (
              <div className="mt-4 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{t(`career.rec.${rec.kind}`, { pct: pct(rec.share) })}</span>
              </div>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
