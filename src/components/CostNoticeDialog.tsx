/**
 * Avertissement avant d'activer un service en ligne payant (Coach IA ou voix IA). Même
 * habillage que la proposition de voix locale et la visite guidée : bandeau coloré avec
 * icône, sur-titre et titre, une phrase, trois repères (et, pour le coach, le coût approximatif
 * par durée de séance), puis Annuler / J'ai compris.
 * Ouverte par `confirmCoachCost` / `confirmVoiceCost` (`useCostNotice`).
 */
import { useTranslation } from "react-i18next";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, Coins, KeyRound, Laptop, Receipt, X, Zap } from "lucide-react";
import { AiCostTable } from "@/components/AiCostTable";
import { Button } from "@/components/ui/button";
import { useCostNoticeStore } from "@/lib/useCostNotice";
import { cn } from "@/lib/utils";

export function CostNoticeDialog() {
  const { t } = useTranslation();
  const open = useCostNoticeStore((s) => s.open);
  const kind = useCostNoticeStore((s) => s.kind);
  const provider = useCostNoticeStore((s) => s.provider);
  const providerId = useCostNoticeStore((s) => s.providerId);
  const answer = useCostNoticeStore((s) => s.answer);
  const k = (key: string) => `config.costNotice.${kind}.${key}`;

  const facts = [
    { icon: Receipt, value: t(k("perValue")), label: t(k("perLabel")) },
    { icon: KeyRound, value: t("config.costNotice.billValue"), label: t("config.costNotice.billLabel", { provider }) },
    { icon: Laptop, value: t("config.costNotice.freeValue"), label: t(k("freeLabel")) },
  ];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && answer(false)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm" />
        {/* Centrage par le conteneur : l'animation d'apparition remplace `transform`. */}
        <DialogPrimitive.Content className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center p-4 outline-none">
          <div className={cn("animate-tour-pop-in pointer-events-auto w-full overflow-hidden rounded-2xl bg-card shadow-[0_30px_70px_-10px_rgba(0,0,0,0.85)] ring-2 ring-primary", kind === "coach" ? "max-w-xl" : "max-w-md")}>
            {/* ── Bandeau : icône, sur-titre, titre, fermer ── */}
            <div className="relative overflow-hidden border-b border-border bg-muted px-5 pb-3.5 pt-4 text-foreground">
              <div className="relative flex items-start gap-3">
                <div className="flex h-8 shrink-0 items-center text-primary">
                  <Coins className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1 pt-0">
                  <p className="text-xs text-muted-foreground">{t(k("eyebrow"))}</p>
                  <DialogPrimitive.Title className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide">
                    {/* Le coach nomme le fournisseur : « ce service » laissait croire que le coach local est payant aussi. */}
                    {kind === "coach" ? t("config.costNotice.coach.title", { provider }) : t("config.costNotice.title")}
                  </DialogPrimitive.Title>
                </div>
                <button
                  type="button"
                  onClick={() => answer(false)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  aria-label={t("config.costNotice.cancel")}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* ── Corps : une phrase, trois repères, actions ── */}
            <div className="space-y-4 px-5 py-5">
              <DialogPrimitive.Description className="text-sm leading-relaxed text-foreground">
                {t(k("lead"), { provider })}
              </DialogPrimitive.Description>
              <ul className="grid grid-cols-3 gap-2">
                {facts.map(({ icon: Icon, value, label }) => (
                  <li key={value} className="flex flex-col items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-3 text-center">
                    <Icon className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold leading-tight">{value}</span>
                    <span className="text-[11px] leading-tight text-muted-foreground">{label}</span>
                  </li>
                ))}
              </ul>
              {kind === "coach" && <AiCostTable providerId={providerId} />}
              {kind === "voice" && (
                <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs leading-relaxed">
                  <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{t("config.costNotice.voice.prep")}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => answer(false)}>
                  {t("config.costNotice.cancel")}
                </Button>
                <Button size="sm" className="gap-1.5" onClick={() => answer(true)}>
                  <Check className="h-3.5 w-3.5" />
                  {t("config.costNotice.ok")}
                </Button>
              </div>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
