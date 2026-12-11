/**
 * Voix de l'ingénieur préparée (paquet Cartesia de la langue, PLAN-VOIX-PREPAREE.md) :
 * télécharger, mettre à jour (version publiée plus récente), écouter, activer / couper, supprimer. Affichée dans Config › Audio /
 * Voix et dans l'assistant du premier lancement. Rien n'est rendu tant qu'aucun
 * paquet n'est publié pour la langue ni installé.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { HelpTip } from "@/components/ui/tooltip";
import { useTranslation } from "react-i18next";
import { Check, Download, Loader2, Play, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { assets, isTauri, type AssetInfo } from "@/lib/api";
import { announce } from "@/lib/voice";
import { usePostUpdateRuns } from "@/lib/postUpdate";
import { getMessageText } from "@/lib/voiceMessages";
import {
  loadVoicePacks,
  setVoicePackEnabled,
  subscribeVoicePack,
  voicePackEnabled,
  voicePackId,
  voicePackInfo,
} from "@/lib/voicePack";
import { confirmDialog, toastError, toastSuccess } from "@/stores/dialogs";

/** Instantané pour `useSyncExternalStore` : change à chaque chargement / bascule. */
let rev = 0;
const snapshot = () => rev;
const subscribe = (f: () => void) =>
  subscribeVoicePack(() => {
    rev++;
    f();
  });

/**
 * `hideSwitch` : sans interrupteur, quand la voix est choisie au-dessus (`VoiceChooser`).
 * `part` : sous la carte, la coche verte et « Tester » vont à côté du prénom (`inline`) ;
 * la ligne (`row`) ne reste que pour télécharger ou mettre à jour.
 */
export function VoicePackRow({ hideSwitch = false, part }: { hideSwitch?: boolean; part?: "inline" | "row" } = {}) {
  const { t, i18n } = useTranslation();
  const lang = voicePackId(i18n.language || "fr");
  useSyncExternalStore(subscribe, snapshot);
  const info = voicePackInfo(lang);
  const on = voicePackEnabled();
  const [row, setRow] = useState<AssetInfo | null>(null);
  const [clickBusy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  // Mise à jour lancée toute seule au démarrage (`autoRunUpdateTasks`) : même état « en cours ».
  const autoRun = usePostUpdateRuns((s) => (row ? s.runs[`voicepack:${row.id}`] : undefined));
  const autoBusy = !!autoRun && !autoRun.done && !autoRun.failed;
  const busy = clickBusy || autoBusy;

  const loadRow = () => {
    if (!isTauri()) return;
    assets
      .catalog()
      .then((c) => setRow(c.find((a) => a.kind === "voicepack" && a.lang === lang) ?? null))
      .catch(() => setRow(null));
  };
  useEffect(loadRow, [lang]);
  // Fin d'une mise à jour d'arrière-plan : la ligne repasse « à jour ».
  useEffect(() => {
    if (autoRun?.done) loadRow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun?.done]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let gone = false;
    void assets
      .onProgress((p) => {
        if (p.kind === "voicepack" && p.total > 0) setPct(Math.min(100, Math.round((p.downloaded / p.total) * 100)));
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

  if (!isTauri() || (!row && !info)) return null;

  const download = async () => {
    if (!row) return;
    setBusy(true);
    setPct(0);
    try {
      await assets.download("voicepack", row.id);
      await loadVoicePacks();
      toastSuccess(t(info ? "voicePack.updateDone" : "voicePack.dlDone"));
      loadRow();
    } catch (e) {
      toastError(t("config.assetDlError", { msg: String(e) }));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!row) return;
    const ok = await confirmDialog({
      title: t("config.assetDeleteTitle", { name: t("voicePack.title") }),
      message: t("config.assetDeleteMsg", { size: row.size_mb }),
      confirmLabel: t("config.assetDelete"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await assets.remove("voicepack", row.id);
      await loadVoicePacks();
      loadRow();
    } catch (e) {
      toastError(t("config.assetDeleteError", { error: String(e) }));
    }
  };

  // Une phrase que le paquet contient à coup sûr (gabarit fixe, première formulation).
  const test = () => announce(getMessageText(lang, "vFlagGreen").split("|")[0].trim(), i18n.language);
  const ready = !!info && !busy && !((row?.update_to ?? 0) > 0);
  if (part === "inline") {
    if (!ready) return null;
    return (
      <span className="flex items-center gap-1.5">
        <span title={t("voicePack.installed", { n: info.count })}>
          <Check className="h-3.5 w-3.5 text-success" aria-label={t("voicePack.installed", { n: info.count })} />
        </span>
        <Button variant="outline" size="sm" className="h-6 gap-1 px-2 text-xs" disabled={!on} onClick={test}>
          <Play className="h-3 w-3" />
          {t("config.voiceTest")}
        </Button>
      </span>
    );
  }
  if (part === "row" && ready) return null;

  return (
    <div
      className={
        hideSwitch
          ? "cfg-row flex items-center gap-3 rounded-md border border-border p-3"
          : "space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3"
      }
    >
      {!hideSwitch && (
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="text-sm font-medium leading-tight">
              <HelpTip content={t("config.voicePackTip")}>{t("voicePack.title")}</HelpTip>
              <span className="ml-1.5 text-mini text-muted-foreground">{t("voicePack.recommended")}</span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{t("voicePack.desc")}</p>
          </div>
        </div>
        {info && <Switch checked={on} onCheckedChange={(v) => void setVoicePackEnabled(v)} className="shrink-0" />}
      </div>
      )}
      <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
        {busy ? (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="relative h-1.5 w-32 overflow-hidden rounded-full bg-muted">
              <span className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
            </span>
            <span className="w-9 text-right tabular-nums">{pct}%</span>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          </span>
        ) : info ? (
          <>
            <span className="mr-auto flex items-center gap-1 text-xs text-success">
              <Check className="h-3.5 w-3.5" />
              {t("voicePack.installed", { n: info.count })}
              {(row?.update_to ?? 0) > 0 && <span className="text-warning">· {t("voicePack.updateAvail")}</span>}
            </span>
            {(row?.update_to ?? 0) > 0 && (
              <Button size="sm" className="h-7 gap-1.5" onClick={() => void download()}>
                <RefreshCw className="h-3.5 w-3.5" />
                {t("postUpdate.btn", { size: row?.size_mb })}
              </Button>
            )}
            <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={!on} onClick={test}>
              <Play className="h-3 w-3" />
              {t("config.voiceTest")}
            </Button>
            {row?.deletable && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                aria-label={t("config.assetDelete")}
                title={t("config.assetDelete")}
                onClick={() => void remove()}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </>
        ) : (
          row && (
            <>
            {hideSwitch && <span className="mr-auto text-sm font-medium">{t("voicePack.toInstall")}</span>}
            <Button size="sm" className="h-7 gap-1.5" onClick={() => void download()}>
              <Download className="h-3.5 w-3.5" />
              {t("config.assetDlBtn", { size: row.size_mb })}
            </Button>
            </>
          )
        )}
      </div>
    </div>
  );
}
