import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { CalendarDays, Car, MapPin, Rocket, Route, ShieldCheck, Sparkles, Target } from "lucide-react";
import { Card } from "@/components/ui/card";
import { isTauri } from "@/lib/api";
import type { OnlineFilter } from "@/lib/career";
import { factParams, getCareerFacts, sortFacts, type CareerFact, type CareerFactKind } from "@/lib/careerFacts";

const ICON: Record<CareerFactKind, typeof Sparkles> = {
  mostRegular: Target,
  cleanStreak: ShieldCheck,
  bestComeback: Rocket,
  favoriteTrack: MapPin,
  favoriteCar: Car,
  distance: Route,
  busiestDay: CalendarDays,
};

/**
 * Carte « Anecdotes » de la section Saison : petits chiffres de la base locale,
 * sur la période et les filtres choisis. Une anecdote liée à une séance ouvre
 * cette séance au clic. Rien n'est affiché sans anecdote.
 */
export function CareerFactsCard(props: { online: OnlineFilter; cls: string; from: number | null; to: number | null }) {
  const { online, cls, from, to } = props;
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [facts, setFacts] = useState<CareerFact[]>([]);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    getCareerFacts({ online, cls, from, to })
      .then((f) => {
        if (!cancelled) setFacts(sortFacts(f));
      })
      .catch(() => {
        if (!cancelled) setFacts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [online, cls, from, to]);

  if (facts.length === 0) return null;
  const lang = i18n.language;

  return (
    <Card className="mt-2.5 p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-garage text-xl font-semibold uppercase leading-tight tracking-wide">{t("career.facts.title")}</h3>
        <Sparkles className="h-4 w-4 text-primary shrink-0" />
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
        {facts.map((f) => {
          const Icon = ICON[f.kind] ?? Sparkles;
          const text = t(`career.facts.${f.kind}`, factParams(f, lang));
          return (
            <li key={f.kind} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <Icon className="h-3.5 w-3.5" />
              </span>
              {f.session_id != null ? (
                <button
                  type="button"
                  onClick={() => navigate(`/sessions/${f.session_id}`)}
                  className="text-left text-sm leading-6 hover:underline underline-offset-2"
                >
                  {text}
                </button>
              ) : (
                <span className="text-sm leading-6">{text}</span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
