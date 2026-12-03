/**
 * Téléchargement à la demande des modèles vocaux — voix TTS Piper (`kind="tts"`)
 * ou modèle STT Vosk (`kind="stt"`) de la langue active.
 *
 * Les modèles ne sont plus bundlés dans l'installeur (~550 Mo économisés) ;
 * deux rendus (Config → Audio / Voix) :
 * - `variant="banner"` : bandeau d'alerte bien visible avec le bouton de
 *   téléchargement du modèle par défaut — affiché directement dans la page
 *   (rien à déplier), disparaît une fois le modèle installé ;
 * - `variant="list"` (défaut) : liste complète des modèles de la langue
 *   (voix alternatives incluses) dans les réglages dépliés.
 *
 * Progression via l'événement `asset-progress` du backend. Rend `null` hors
 * Tauri ou si le catalogue est vide.
 *
 * Téléchargement en cours, progression et rechargement du catalogue sont
 * partagés entre tous les rendus (`useDownloads`) : une voix lancée depuis la
 * liste se voit dans le bandeau, et le bandeau disparaît dès qu'elle est installée.
 */

import { VOICE_NAMES } from "@/lib/voiceNames";
import { Fragment, useEffect, useRef, useState } from "react";
import { HelpTip } from "@/components/ui/tooltip";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { create } from "zustand";
import { AlertTriangle, Check, Download, Loader2, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { assets, isTauri, type AssetInfo, type AssetKind } from "@/lib/api";
import { confirmDialog, toastError, toastSuccess } from "@/stores/dialogs";
import { useAppStore } from "@/stores/app";
import { resetPiperAvailability } from "@/lib/voice";
import { missingVoiceRow } from "@/lib/voicePolicy";
import { piperPhrases, planPiperPrep, preparePiperPhrases } from "@/lib/piperPrep";

/** État commun à tous les rendus (bandeau, liste, fenêtre d'accueil de la voix). */
const useDownloads = create<{
  /** Modèle en cours de téléchargement, par type. */
  busy: Partial<Record<AssetKind, string>>;
  /** Progression (0-100) du téléchargement en cours, par type. */
  pct: Partial<Record<AssetKind, number>>;
  /** Incrémenté après une installation ou une suppression : recharge les catalogues. */
  rev: number;
}>(() => ({ busy: {}, pct: {}, rev: 0 }));

const setBusy = (kind: AssetKind, id: string | null) =>
  useDownloads.setState((s) => ({
    busy: { ...s.busy, [kind]: id ?? undefined },
    pct: { ...s.pct, [kind]: 0 },
  }));
const bumpCatalog = () => useDownloads.setState((s) => ({ rev: s.rev + 1 }));

/** Choix de la voix Piper dans la liste (voix installées, une ligne par locuteur). */
export interface PiperPick {
  options: { voiceId: string; value: string; label: string }[];
  /** Valeur choisie (`""` = aucune choisie : la voix par défaut de la langue). */
  value: string;
  onSelect: (value: string) => void;
  /** Sélectionne la voix puis joue une phrase d'essai. */
  onTest: (value: string) => void;
}

export function VoiceDownloads({
  kind,
  variant = "list",
  onInstalled,
  pick,
  noName = false,
  inline = false,
}: {
  kind: "tts" | "stt";
  /** `single` : une seule voix, celle de la langue (FR : Pierre), sans choix. */
  variant?: "banner" | "list" | "single";
  /** Appelé après une installation réussie (pour rafraîchir tts/stt_available). */
  onInstalled?: () => void;
  /** Voix TTS : choisir et écouter directement dans la liste. */
  pick?: PiperPick;
  /** `single` sous la carte de la voix (`VoiceChooser`) : le prénom y est déjà. */
  noName?: boolean;
  /** `single` dans la carte : seulement la coche verte et « Tester » (voix installée). */
  inline?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [catalog, setCatalog] = useState<AssetInfo[]>([]);
  const busyId = useDownloads((s) => s.busy[kind] ?? null);
  const pct = useDownloads((s) => s.pct[kind] ?? 0);
  const rev = useDownloads((s) => s.rev);
  const mounted = useRef(true);

  /** Supprime un modèle téléchargé, après confirmation (place disque récupérée). */
  const remove = async (a: AssetInfo) => {
    const name = kind === "tts" ? a.label : t("config.assetSttModel");
    const ok = await confirmDialog({
      title: t("config.assetDeleteTitle", { name }),
      message: t("config.assetDeleteMsg", { size: a.size_mb }),
      confirmLabel: t("config.assetDelete"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await assets.remove(kind, a.id);
      if (kind === "tts") resetPiperAvailability();
      toastSuccess(t("config.assetDeleted", { name }));
      bumpCatalog();
      onInstalled?.();
    } catch (e) {
      const code = String(e);
      toastError(
        code.includes("in_use")
          ? t("config.assetDeleteInUse")
          : code.includes("not_downloaded")
            ? t("config.assetDeleteBundled")
            : t("config.assetDeleteError", { error: code }),
      );
    }
  };

  const refresh = () => {
    if (!isTauri()) return;
    assets
      .catalog()
      .then((c) => mounted.current && setCatalog(c))
      .catch(() => {});
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Au montage, puis après chaque installation ou suppression (quel que soit le rendu).
  useEffect(refresh, [rev]);

  // Voix imposée (`single`) : la voix par défaut de la langue, et son locuteur imposé
  // (UPMC → Pierre en français), choisis d'office dès qu'elle est installée.
  const langCode = (i18n.language || "en").slice(0, 2).toLowerCase();
  const mainVoice = catalog.find((a) => a.kind === "tts" && a.lang === langCode && a.is_default);
  const forced = variant === "single" && mainVoice?.installed && pick
    ? pick.options.find((o) => o.voiceId === mainVoice.id && o.label.toLowerCase() === (DEFAULT_SPEAKER[langCode] ?? o.label.toLowerCase()))
    : undefined;
  useEffect(() => {
    if (forced && pick && pick.value !== forced.value) pick.onSelect(forced.value);
  }, [forced, pick]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let gone = false;
    void assets.onProgress((p) => {
      if (p.kind !== kind || p.total <= 0) return;
      const v = Math.min(100, Math.round((p.downloaded / p.total) * 100));
      useDownloads.setState((s) => ({ pct: { ...s.pct, [kind]: v } }));
    }).then((u) => {
      if (gone) u();
      else unlisten = u;
    });
    return () => {
      gone = true;
      unlisten?.();
    };
  }, [kind]);

  const lang = (i18n.language || "en").slice(0, 2).toLowerCase();
  const rows = catalog.filter((a) => a.kind === kind && a.lang === lang);
  if (!isTauri() || rows.length === 0) return null;

  /**
   * Voix qui parlera désormais : propose de générer ses phrases. Une autre voix installée
   * sans être choisie attend qu'on la choisisse (`PiperPrepare`).
   */
  const offerPrep = async (a: AssetInfo, hadVoice: boolean) => {
    const chosen = useAppStore.getState().piperVoiceByLang[lang];
    if (chosen ? chosen !== a.id : hadVoice && !a.is_default) return;
    const texts = piperPhrases(
      i18n.language,
      (k, o) => t(k, o),
      i18n.getResourceBundle(lang, "translation")?.live,
    );
    const plan = await planPiperPrep(texts, i18n.language);
    if (plan.missing.length === 0) return;
    const ok = await confirmDialog({
      title: t("config.piperPrepOfferTitle"),
      message: t("config.piperPrepOfferMsg", { voice: a.label, n: plan.missing.length }),
      confirmLabel: t("config.piperPrepBtn"),
      cancelLabel: t("config.piperPrepLater"),
    });
    if (ok) void preparePiperPhrases(plan, (k, o) => t(k, o));
  };

  const download = async (a: AssetInfo) => {
    const hadVoice = rows.some((r) => r.installed);
    setBusy(kind, a.id);
    let installed = false;
    try {
      await assets.download(kind, a.id);
      // Une annonce ratée avant le téléchargement ne doit pas bloquer Piper.
      if (kind === "tts") resetPiperAvailability();
      toastSuccess(t("config.assetDlDone"));
      bumpCatalog();
      onInstalled?.();
      installed = true;
    } catch (e) {
      toastError(t("config.assetDlError", { msg: String(e) }));
    } finally {
      setBusy(kind, null);
    }
    if (installed && kind === "tts") void offerPrep(a, hadVoice).catch(() => {});
  };

  const progressBar = (
    <span className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
      <span className="relative h-1.5 w-28 overflow-hidden rounded-full bg-muted">
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="tabular-nums w-9 text-right">{pct}%</span>
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
    </span>
  );

  const downloadButton = (a: AssetInfo) => (
    <Button
      variant="outline"
      size="sm"
      className="h-7 gap-1.5 shrink-0"
      disabled={busyId !== null}
      onClick={() => void download(a)}
    >
      <Download className="h-3.5 w-3.5" />
      {t("config.assetDlBtn", { size: a.size_mb })}
    </Button>
  );

  if (variant === "single") {
    const main = rows.find((a) => a.is_default) ?? rows[0];
    // Prénom d'affichage commun à toutes les langues (`voiceNames.ts`).
    const name = VOICE_NAMES.pc;
    if (inline) {
      if (!main.installed || !forced || !pick) return null;
      return (
        <span className="flex items-center gap-1.5">
          <span title={t("config.assetInstalled")}>
            <Check className="h-3.5 w-3.5 text-success" aria-label={t("config.assetInstalled")} />
          </span>
          <TestButton onClick={() => pick.onTest(forced.value)} />
        </span>
      );
    }
    // Sous la carte : la ligne ne sert plus qu'à télécharger (installée → dans la carte).
    if (noName && main.installed && busyId !== main.id) return null;
    // Installée : la coche et « Tester » juste à droite du prénom (comme dans les cartes).
    if (!noName && main.installed) {
      return (
        <div className="cfg-row flex items-center gap-2 rounded-md border border-border p-3">
          <span className="text-sm font-medium">{t("config.voiceSingle", { name })}</span>
          <span title={t("config.assetInstalled")}>
            <Check className="h-3.5 w-3.5 text-success" aria-label={t("config.assetInstalled")} />
          </span>
          {forced && pick && <TestButton onClick={() => pick.onTest(forced.value)} />}
        </div>
      );
    }
    return (
      <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
        {!noName && <span className="text-sm font-medium">{t("config.voiceSingle", { name })}</span>}
        <span className={cn("flex flex-wrap items-center gap-2", noName && "w-full justify-between")}>
          {main.installed ? (
            <>
              <span className="flex items-center gap-1 text-xs text-success">
                <Check className="h-3.5 w-3.5" />
                {t("config.assetInstalled")}
              </span>
              {forced && pick && <TestButton onClick={() => pick.onTest(forced.value)} />}
            </>
          ) : busyId === main.id ? (
            progressBar
          ) : (
            downloadButton(main)
          )}
        </span>
      </div>
    );
  }

  if (variant === "banner") {
    // Modèle proposé : la voix par défaut (TTS) / le modèle unique (STT). Le bandeau
    // disparaît dès qu'une voix de la langue est installée (la liste complète reste
    // accessible dans les réglages dépliés).
    const main = missingVoiceRow(rows);
    if (!main) return null;
    return (
      <div className="mt-2 flex items-center justify-between gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          <span className="text-xs leading-snug">
            {t(
              kind === "tts"
                ? "config.assetVoiceMissing"
                : "config.assetSttMissing",
            )}
          </span>
        </div>
        {busyId === main.id ? progressBar : downloadButton(main)}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium leading-tight">
        {t(kind === "tts" ? "config.assetVoicesTitle" : "config.assetSttTitle")}
      </div>
      <p className="text-xs text-muted-foreground/80">
        {t(kind === "tts" ? "config.assetVoicesHint" : "config.assetSttHint")}
      </p>
      {/* Grille à trois colonnes (nom | Tester | état) : tous les boutons « Tester »
          sont alignés, y compris ceux des locuteurs d'une voix à plusieurs voix. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3">
      {rows.map((a) => {
        // Voix installée : un choix par locuteur (UPMC = Jessica et Pierre).
        const speakers = pick && a.installed ? pick.options.filter((o) => o.voiceId === a.id) : [];
        const single = speakers.length === 1 ? speakers[0] : null;
        return (
        <Fragment key={a.id}>
          <div className="flex min-w-0 items-center gap-2 py-1 text-sm">
            {single && pick && <Radio checked={pick.value === single.value} onClick={() => pick.onSelect(single.value)} />}
            {kind === "tts" ? a.label : t("config.assetSttModel")}
            {a.is_default && kind === "tts" && (
              <span className="ml-1.5 text-mini text-muted-foreground">
                {t("config.assetDefaultTag")}
              </span>
            )}
          </div>
          <div className="flex justify-end">
            {single && pick && <TestButton onClick={() => pick.onTest(single.value)} />}
          </div>
          <div className="flex items-center justify-end gap-2">
            {a.installed ? (
              <>
                <span className="flex items-center gap-1 text-xs text-success">
                  <Check className="h-3.5 w-3.5" />
                  {t("config.assetInstalled")}
                </span>
                {a.deletable && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                  aria-label={t("config.assetDelete")}
                  title={t("config.assetDelete")}
                  onClick={() => void remove(a)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
                )}
              </>
            ) : busyId === a.id ? (
              progressBar
            ) : (
              downloadButton(a)
            )}
          </div>
          {speakers.length > 1 && pick &&
            speakers.map((o) => (
              <PickRow
                key={o.value}
                label={o.label}
                selected={pick.value === o.value}
                onSelect={() => pick.onSelect(o.value)}
                onTest={() => pick.onTest(o.value)}
              />
            ))}
        </Fragment>
        );
      })}
      </div>
    </div>
  );
}

/** Bouton radio de choix de voix. */
function Radio({ checked, onClick }: { checked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      className="grid h-4 w-4 shrink-0 place-items-center rounded-full border border-primary"
    >
      {checked && <span className="h-2 w-2 rounded-full bg-primary" />}
    </button>
  );
}

/** Locuteur imposé d'une voix à plusieurs locuteurs, par langue. */
const DEFAULT_SPEAKER: Record<string, string> = { fr: "pierre" };

function TestButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onClick}>
      <Play className="h-3 w-3" />
      {t("config.voiceTest")}
    </Button>
  );
}

/** Locuteur d'une voix à plusieurs voix : trois cellules de la grille (nom en retrait
 *  avec le filet, bouton « Tester » dans la colonne commune, état vide). */
function PickRow({
  label,
  hint,
  selected,
  onSelect,
  onTest,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onSelect: () => void;
  onTest: () => void;
}) {
  return (
    <>
      <div className="ml-4 flex min-w-0 items-center gap-2 border-l border-border py-1 pl-3 text-sm">
        <Radio checked={selected} onClick={onSelect} />
        <span>{label}</span>
        {hint && <span className="text-mini text-muted-foreground">{hint}</span>}
      </div>
      <div className="flex justify-end">
        <TestButton onClick={onTest} />
      </div>
      <div />
    </>
  );
}

/**
 * Moteur de la **dictée libre** (questions posées à l'ingénieur) : Parakeet
 * (recommandé : plus juste et ~5 fois plus rapide que Vosk, toutes langues, modèle de
 * ~640 Mo à télécharger) ou Vosk (léger, comme avant). Tant que Parakeet n'est pas
 * téléchargé, c'est Vosk qui répond. La liste fermée des commandes reste lue par Vosk.
 * Banc de mesure : `stt-eval/README.md`.
 */
export function DictationEngine() {
  const { t } = useTranslation();
  const engine = useAppStore((s) => s.sttEngine);
  const [row, setRow] = useState<AssetInfo | null>(null);
  const busy = useDownloads((s) => s.busy.asr ?? null);
  const pct = useDownloads((s) => s.pct.asr ?? 0);
  const rev = useDownloads((s) => s.rev);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    assets
      .catalog()
      .then((c) => alive && setRow(c.find((a) => a.kind === "asr") ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [rev]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let gone = false;
    void assets
      .onProgress((p) => {
        if (p.kind !== "asr" || p.total <= 0) return;
        const v = Math.min(100, Math.round((p.downloaded / p.total) * 100));
        useDownloads.setState((s) => ({ pct: { ...s.pct, asr: v } }));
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

  if (!isTauri() || !row) return null;

  const choose = (v: "parakeet" | "vosk") => void useAppStore.getState().setSttEngine(v);

  const download = async () => {
    setBusy("asr", row.id);
    try {
      await assets.download("asr", row.id);
      toastSuccess(t("config.dictDlDone"));
      bumpCatalog();
      // Choisi par défaut : le préchargement part dès que le modèle est là.
      if (useAppStore.getState().sttEngine === "parakeet") choose("parakeet");
    } catch (e) {
      toastError(t("config.assetDlError", { msg: String(e) }));
    } finally {
      setBusy("asr", null);
    }
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: t("config.assetDeleteTitle", { name: row.label }),
      message: t("config.assetDeleteMsg", { size: row.size_mb }),
      confirmLabel: t("config.assetDelete"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await assets.remove("asr", row.id);
      toastSuccess(t("config.assetDeleted", { name: row.label }));
      bumpCatalog();
    } catch (e) {
      const code = String(e);
      toastError(code.includes("in_use") ? t("config.assetDeleteInUse") : t("config.assetDeleteError", { error: code }));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium leading-tight"><HelpTip content={t("config.dictTitleTip")}>{t("config.dictTitle")}</HelpTip></div>
      <p className="text-xs text-muted-foreground/80">{t("config.dictHint")}</p>

      <div className="flex items-center justify-between gap-3 py-0.5">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <Radio checked={engine === "parakeet"} onClick={() => choose("parakeet")} />
          <span>{t("config.dictParakeet")}</span>
          <span className="text-mini text-muted-foreground">{t("config.dictRecommended")}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {row.installed ? (
            <>
              <span className="flex items-center gap-1 text-xs text-success">
                <Check className="h-3.5 w-3.5" />
                {t("config.assetInstalled")}
              </span>
              {row.deletable && (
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
          ) : busy ? (
            <span className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
              <span className="relative h-1.5 w-28 overflow-hidden rounded-full bg-muted">
                <span className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
              </span>
              <span className="tabular-nums w-9 text-right">{pct}%</span>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </span>
          ) : (
            <Button variant="outline" size="sm" className="h-7 gap-1.5 shrink-0" onClick={() => void download()}>
              <Download className="h-3.5 w-3.5" />
              {t("config.assetDlBtn", { size: row.size_mb })}
            </Button>
          )}
        </div>
      </div>
      <p className="ml-6 text-mini text-muted-foreground">{t("config.dictParakeetDesc")}</p>

      <div className="flex items-center gap-2 py-0.5 text-sm">
        <Radio checked={engine === "vosk"} onClick={() => choose("vosk")} />
        <span>{t("config.dictVosk")}</span>
      </div>
      <p className="ml-6 text-mini text-muted-foreground">{t("config.dictVoskDesc")}</p>

      {engine === "parakeet" && !row.installed && (
        <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {t("config.dictNotYet")}
        </p>
      )}
    </div>
  );
}
