/**
 * Reconnaissance vocale, version simplifiée pour l'assistant du premier lancement.
 *
 * La Config expose deux modèles (Vosk : commandes, Parakeet : dictée des questions)
 * et le choix du moteur ; trop technique pour un premier contact (retour testeur
 * « on comprend plus rien »). Ici, un seul choix :
 * - **Complète** (recommandée) : Vosk + Parakeet, moteur de dictée Parakeet ;
 * - **Légère** : Vosk seul, moteur de dictée Vosk.
 * Puis un bouton qui télécharge ce qui manque, l'un après l'autre.
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/app";
import { assets, isTauri, type AssetInfo, type AssetKind } from "@/lib/api";
import { toastError } from "@/stores/dialogs";
import { cn } from "@/lib/utils";
import { ChoiceCards, type ChoiceCard } from "@/components/ui/choice-cards";

/** `cards` : rendu de la Config (cartes comme le choix de la voix, coche dans la carte choisie). */
export function SpeechModels({ onInstalled, cards = false }: { onInstalled?: () => void; cards?: boolean } = {}) {
  const { t, i18n } = useTranslation();
  const engine = useAppStore((s) => s.sttEngine);
  const [catalog, setCatalog] = useState<AssetInfo[] | null>(null);
  const [busy, setBusy] = useState<AssetKind | null>(null);
  const [pct, setPct] = useState(0);

  const load = () => {
    if (!isTauri()) return;
    assets
      .catalog()
      .then(setCatalog)
      .catch(() => setCatalog([]));
  };
  useEffect(load, []);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let gone = false;
    void assets
      .onProgress((p) => {
        if (p.total > 0) setPct(Math.min(100, Math.round((p.downloaded / p.total) * 100)));
      })
      .then((u) => {
        if (gone) u();
        else unlisten = u;
      });
    return () => {
      gone = true;
      unlisten?.();
    };
  }, []);

  if (!isTauri() || !catalog) return null;
  const lang = (i18n.language || "en").slice(0, 2).toLowerCase();
  const stt = catalog.find((a) => a.kind === "stt" && a.lang === lang);
  const asr = catalog.find((a) => a.kind === "asr");
  if (!stt) return null;

  const full = engine === "parakeet" && !!asr;
  const needed = [stt, ...(full && asr ? [asr] : [])];
  const missing = needed.filter((a) => !a.installed);
  const missingMb = missing.reduce((n, a) => n + a.size_mb, 0);

  const choose = (v: "parakeet" | "vosk") => void useAppStore.getState().setSttEngine(v);

  const download = async () => {
    for (const a of missing) {
      setBusy(a.kind);
      setPct(0);
      try {
        await assets.download(a.kind, a.id);
      } catch (e) {
        toastError(t("config.assetDlError", { msg: String(e) }));
        break;
      }
    }
    setBusy(null);
    // Recharge l'état ; le moteur choisi est réappliqué (préchargement de la dictée).
    load();
    onInstalled?.();
    choose(useAppStore.getState().sttEngine);
  };

  const option = (value: "parakeet" | "vosk", title: string, desc: string, mb: number) => {
    const on = value === "parakeet" ? full : !full;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        disabled={busy !== null}
        onClick={() => choose(value)}
        className={cn(
          "flex w-full items-start gap-2.5 rounded-md border p-3 text-left transition-colors",
          on ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
        )}
      >
        <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-primary">
          {on && <span className="h-2 w-2 rounded-full bg-primary" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium">{title}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("onboarding.speechSize", { n: mb })}</span>
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{desc}</span>
        </span>
      </button>
    );
  };

  if (cards) {
    const progress = busy ? (
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="relative h-1.5 w-32 overflow-hidden rounded-full bg-muted">
          <span className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
        </span>
        <span className="w-9 text-right tabular-nums">{pct}%</span>
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      </span>
    ) : null;
    const list: ChoiceCard<"parakeet" | "vosk">[] = [
      ...(asr
        ? [{
            value: "parakeet" as const,
            title: t("onboarding.speechFull"),
            desc: t("onboarding.speechFullDesc"),
            tag: t("onboarding.speechSize", { n: stt.size_mb + asr.size_mb }),
            disabled: busy !== null,
          }]
        : []),
      {
        value: "vosk",
        title: t("onboarding.speechLight"),
        desc: t("onboarding.speechLightDesc"),
        tag: t("onboarding.speechSize", { n: stt.size_mb }),
        disabled: busy !== null,
      },
    ];
    const chosen = full ? "parakeet" : "vosk";
    const ready = missing.length === 0 ? (
      <span title={t("onboarding.speechReady")}>
        <Check className="h-3.5 w-3.5 text-success" aria-label={t("onboarding.speechReady")} />
      </span>
    ) : undefined;
    return (
      <ChoiceCards
        title={t("onboarding.speechTitle")}
        hideTitle
        value={chosen}
        onChange={choose}
        columns={2}
        cards={list.map((c) => (c.value === chosen && ready ? { ...c, extra: ready } : c))}
        below={
          missing.length === 0 ? undefined : (
            <div className="flex justify-end">
              {progress ?? (
                <Button size="sm" className="gap-1.5" onClick={() => void download()}>
                  <Download className="h-3.5 w-3.5" />
                  {t("onboarding.speechDl", { size: missingMb })}
                </Button>
              )}
            </div>
          )
        }
      />
    );
  }

  return (
    <div className="space-y-2">
      <div className="text-sm font-medium">{t("onboarding.speechTitle")}</div>
      <p className="text-xs text-muted-foreground">{t("onboarding.speechDesc")}</p>
      <div className="space-y-1.5" role="radiogroup" aria-label={t("onboarding.speechTitle")}>
        {asr &&
          option(
            "parakeet",
            t("onboarding.speechFull"),
            t("onboarding.speechFullDesc"),
            stt.size_mb + asr.size_mb,
          )}
        {option("vosk", t("onboarding.speechLight"), t("onboarding.speechLightDesc"), stt.size_mb)}
      </div>
      <div className="flex justify-end pt-1">
        {missing.length === 0 ? (
          <span className="flex items-center gap-1 text-xs text-success">
            <Check className="h-3.5 w-3.5" />
            {t("onboarding.speechReady")}
          </span>
        ) : busy ? (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="relative h-1.5 w-32 overflow-hidden rounded-full bg-muted">
              <span className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
            </span>
            <span className="w-9 text-right tabular-nums">{pct}%</span>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          </span>
        ) : (
          <Button size="sm" className="gap-1.5" onClick={() => void download()}>
            <Download className="h-3.5 w-3.5" />
            {t("onboarding.speechDl", { size: missingMb })}
          </Button>
        )}
      </div>
    </div>
  );
}
