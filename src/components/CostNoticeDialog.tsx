/**
 * Avertissement avant d'activer un service en ligne payant (Coach IA ou voix IA). Même
 * habillage que la proposition de voix locale et la visite guidée : bandeau coloré avec
 * icône, sur-titre et titre, une phrase, trois repères, puis Annuler / J'ai compris.
 * Ouverte par `confirmCoachCost` / `confirmVoiceCost` (`useCostNotice`).
 */
import { useTranslation } from "react-i18next";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, Coins, KeyRound, Laptop, Receipt, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCostNoticeStore } from "@/lib/useCostNotice";

export function CostNoticeDialog() {
  const { t } = useTranslation();
  const open = useCostNoticeStore((s) => s.open);
  const kind = useCostNoticeStore((s) => s.kind);
  const provider = useCostNoticeStore((s) => s.provider);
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
          <div className="animate-tour-pop-in pointer-events-auto w-full max-w-md overflow-hidden rounded-2xl bg-background shadow-2xl ring-2 ring-primary/80">
            {/* ── Bandeau : icône, sur-titre, titre, fermer ── */}
            <div className="relative overflow-hidden bg-gradient-to-br from-primary via-primary to-primary/70 px-5 pb-4 pt-5 text-primary-foreground">
              <div className="pointer-events-none absolute -right-4 -top-6 rotate-12 opacity-[0.12]">
                <Coins className="h-32 w-32" />
              </div>
              <div className="relative flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 shadow-inner ring-1 ring-white/30">
                  <Coins className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1 pt-0.5">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em]">{t(k("eyebrow"))}</p>
                  <DialogPrimitive.Title className="text-lg font-bold leading-snug sm:text-xl">
                    {t("config.costNotice.title")}
                  </DialogPrimitive.Title>
                </div>
                <button
                  type="button"
                  onClick={() => answer(false)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-primary-foreground/85 transition-colors hover:bg-white/15 hover:text-primary-foreground"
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
