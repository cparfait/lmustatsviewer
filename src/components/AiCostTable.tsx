/**
 * Coût approximatif du Coach IA par durée de séance : trois gammes de prix, et le modèle du
 * pilote s'il a été mesuré. Dans le guide du Coach IA et dans l'avertissement avant
 * d'activer un fournisseur payant. Chiffres : `lib/ai/costEstimate.ts`.
 */
import { useTranslation } from "react-i18next";
import { COST_DATE, COST_HOURS, COST_SESSION, COST_TIERS, coachBilling, formatCost, measuredModel, peakHoursText, sessionCost, type MeasuredModel } from "@/lib/ai/costEstimate";
import { getProvider } from "@/lib/ai/providers";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app";

/** `providerId` : fournisseur sur le point d'être choisi (son modèle n'est pas encore connu). */
export function AiCostTable({ providerId }: { providerId?: string }) {
  const { t, i18n } = useTranslation();
  const current = useAppStore((s) => s.aiProvider);
  const storedModel = useAppStore((s) => s.aiModel);
  const keys = useAppStore((s) => s.aiProviderKeys);
  const listed = useAppStore((s) => s.aiProviderList);
  const customs = useAppStore((s) => s.aiCustomProviders);
  const remarks = useAppStore((s) => s.aiRemarks);

  const id = providerId ?? current;
  const model = id === current ? storedModel : "";
  const provider = getProvider(id);
  // Fournisseur par défaut jamais ajouté : rien à dire de « ton modèle ».
  const configured = !!provider && (!!providerId || listed.includes(id) || customs.some((d) => d.id === id));
  const billing = configured ? coachBilling(id, model, !!keys[id]) : "unknown";
  const mine = configured && billing !== "free" && model ? measuredModel(model, id) : undefined;

  const rows: { name: string; detail: string; model: MeasuredModel; own: boolean }[] = COST_TIERS.map(({ tier, model: m }) => ({
    name: t(`aiCost.${tier}`),
    detail: m.label,
    model: m,
    own: m === mine,
  }));
  if (mine && !rows.some((r) => r.own)) rows.unshift({ name: t("aiCost.yours"), detail: mine.label, model: mine, own: true });

  return (
    <div className="space-y-2">
      <table className="w-full text-[13px] tabular-nums">
        <caption className="pb-1 text-left text-xs text-muted-foreground">
          {t("aiCost.title")}
          <span className="block font-medium text-foreground">
            {t("aiCost.dated", { date: new Date(`${COST_DATE}T12:00:00`).toLocaleDateString(i18n.language) })}
          </span>
        </caption>
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th scope="col" className="py-1 pl-1.5 pr-2 text-left font-normal">{t("aiCost.model")}</th>
            {COST_HOURS.map((h) => (
              <th key={h} scope="col" className="w-[4.5rem] py-1 pr-1.5 text-right font-normal">{t("aiCost.hours", { n: h })}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.detail} className={cn("border-b border-border/50", r.own && "bg-primary/10")}>
              <th scope="row" className="py-1.5 pl-1.5 pr-2 text-left font-medium leading-tight">
                <span className="inline-block first-letter:uppercase">{r.name}</span>
                <span className={cn("block text-xs font-normal", r.own ? "text-primary" : "text-muted-foreground")}>
                  {r.detail}
                  {r.own && r.name !== t("aiCost.yours") ? ` · ${t("aiCost.yours")}` : ""}
                </span>
              </th>
              {COST_HOURS.map((h) => (
                <td key={h} className="whitespace-nowrap py-1.5 pr-1.5 text-right font-medium">
                  {formatCost(sessionCost(r.model, h, remarks), i18n.language)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {configured && billing !== "free" && model && !mine && (
        <p className="text-xs">{t("aiCost.unknown", { model, provider: provider?.name })}</p>
      )}
      {mine?.peakUtc && <p className="text-xs">{t("aiCost.peak", { model: mine.label, hours: peakHoursText(mine, i18n.language) })}</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t("aiCost.note", {
          q: COST_SESSION.questionsPerHour,
          f: COST_SESSION.followUps,
        })}{" "}
        {t(remarks ? "aiCost.remarksOn" : "aiCost.remarksOff", { n: COST_SESSION.remarksPerHour })}
      </p>
    </div>
  );
}
