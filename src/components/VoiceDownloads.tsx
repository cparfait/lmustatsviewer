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
import { useVoicePersona } from "@/lib/voicePersona";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { create } from "zustand";
import { AlertTriangle, Check, Download, Loader2, Trash2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { assets, isTauri, type AssetInfo, type AssetKind } from "@/lib/api";
import { confirmDialog, toastError, toastSuccess } from "@/stores/dialogs";
import { langLabel } from "@/i18n/dicts";
import { takeActivationConsent } from "@/lib/voiceAsk";
import { updateDownload } from "@/lib/postUpdate";
import { useAppStore } from "@/stores/app";
import { useTourStore } from "@/stores/tour";
import { piperTarget, resetPiperAvailability } from "@/lib/voice";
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
  /** Voix téléchargée d'office : la fenêtre de progression la montre (`null` : finie ou masquée). */
  auto: AssetInfo | null;
}>(() => ({ busy: {}, pct: {}, rev: 0, auto: null }));

const setBusy = (kind: AssetKind, id: string | null) =>
  useDownloads.setState((s) => ({
    busy: { ...s.busy, [kind]: id ?? undefined },
    pct: { ...s.pct, [kind]: 0 },
  }));
const bumpCatalog = () => useDownloads.setState((s) => ({ rev: s.rev + 1 }));

/** Change à chaque installation ou suppression (recharge la liste des voix installées). */
export const useVoicesRev = () => useDownloads((s) => s.rev);
/** Vrai pendant le téléchargement d'une voix. */
export const useVoiceBusy = () => useDownloads((s) => !!s.busy.tts);

/** Télécharge un modèle et, pour une voix, ses phrases préparées (D-50). Lève si le modèle échoue. */
async function install(kind: AssetKind, a: AssetInfo, catalog: AssetInfo[]): Promise<void> {
  setBusy(kind, a.id);
  try {
    await assets.download(kind, a.id);
    // Best-effort : sans elles, chaque phrase est générée la première fois qu'elle est dite.
    if (kind === "tts" && catalog.some((r) => r.kind === "piperpack" && r.id === a.id && !r.installed)) {
      await assets.download("piperpack", a.id).catch(() => {});
    }
    // Une annonce ratée avant le téléchargement ne doit pas bloquer Piper.
    if (kind === "tts") resetPiperAvailability();
    bumpCatalog();
  } finally {
    setBusy(kind, null);
  }
}

/** Ligne du catalogue de la voix qui parlera dans cette langue (Derek ou Nina). */
function voiceRow(catalog: AssetInfo[], lang: string): AssetInfo | undefined {
  const tts = catalog.filter((a) => a.kind === "tts" && a.lang === lang.slice(0, 2).toLowerCase());
  const id = piperTarget(lang).voiceId;
  return tts.find((a) => a.id === id) ?? tts.find((a) => a.is_default);
}

/** Taille (Mo) de la voix choisie si elle reste à télécharger, sinon `null`. */
export function useMissingVoiceMb(lang: string): number | null {
  const rev = useVoicesRev();
  // Relu quand le joueur passe de Derek à Nina.
  useVoicePersona();
  const [catalog, setCatalog] = useState<AssetInfo[]>([]);
  useEffect(() => {
    if (!isTauri()) return;
    let gone = false;
    assets.catalog().then((c) => !gone && setCatalog(c)).catch(() => {});
    return () => {
      gone = true;
    };
  }, [rev]);
  const row = voiceRow(catalog, lang);
  return row && !row.installed ? row.size_mb : null;
}

/**
 * Voix qui parlera dans cette langue, téléchargée si elle manque (écoute demandée avant la fin
 * de l'installation). La fenêtre de progression s'ouvre : il faut une `VoiceDownloads`
 * `automatic` à l'écran. Vrai si la voix est prête.
 */
export async function ensureVoice(lang: string): Promise<boolean> {
  if (!isTauri() || useDownloads.getState().busy.tts) return false;
  const catalog = await assets.catalog();
  const row = voiceRow(catalog, lang);
  if (!row) return false;
  if (row.installed) return true;
  useDownloads.setState({ auto: row });
  try {
    await install("tts", row, catalog);
    return true;
  } finally {
    useDownloads.setState({ auto: null });
  }
}

/** Choix de la voix Piper dans la liste (voix installées, une ligne par locuteur). */
export interface PiperPick {
  options: { voiceId: string; value: string; label: string }[];
  /** Valeur choisie (`""` = aucune choisie : la voix par défaut de la langue). */
  value: string;
  onSelect: (value: string) => void;
  /** Sélectionne la voix puis joue une phrase d'essai. */
  onTest: (value: string) => void;
}

/** Nom de langue dans une phrase : minuscule en français, espagnol, italien, portugais. */
const lowerLangName = (name: string, ui: string) => (/^(fr|es|it|pt)/.test(ui) ? name.toLocaleLowerCase(ui) : name);

export function VoiceDownloads({
  kind,
  variant = "list",
  onInstalled,
  pick,
  noName = false,
  inline = false,
  inlinePart,
  windowOnly = false,
  onSettled,
}: {
  kind: "tts" | "stt";
  /**
   * `single` propose la voix par défaut ; `automatic` l'installe sans rien demander et montre
   * seulement une fenêtre de progression (D-83 : ingénieur allumé, voix manquante).
   */
  variant?: "banner" | "list" | "single" | "automatic";
  /** Appelé après une installation réussie (pour rafraîchir tts/stt_available). */
  onInstalled?: () => void;
  /** Voix TTS : choisir et écouter directement dans la liste. */
  pick?: PiperPick;
  /** `single` sous la carte de la voix (`VoiceChooser`) : le prénom y est déjà. */
  noName?: boolean;
  /** `single` dans la carte : seulement la coche verte et « Tester » (voix installée). */
  inline?: boolean;
  /** Avec `inline` : la coche seule (à côté du prénom) ou « Tester » seul (sous le rôle). */
  inlinePart?: "check" | "test";
  /** `automatic` : montre la fenêtre de progression, sans lancer de téléchargement. */
  windowOnly?: boolean;
  /** `automatic` : plus de fenêtre à attendre (voix là, téléchargée, en échec, ou fenêtre masquée). */
  onSettled?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [catalog, setCatalog] = useState<AssetInfo[]>([]);
  const [loaded, setLoaded] = useState(!isTauri());
  const busyId = useDownloads((s) => s.busy[kind] ?? null);
  const pct = useDownloads((s) => s.pct[kind] ?? 0);
  const rev = useDownloads((s) => s.rev);
  const auto = useDownloads((s) => s.auto);
  const tourOpen = useTourStore((s) => s.open);
  const mounted = useRef(true);
  const attempted = useRef(new Set<string>());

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
      .catch(() => {})
      .finally(() => mounted.current && setLoaded(true));
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Au montage, puis après chaque installation ou suppression (quel que soit le rendu).
  useEffect(refresh, [rev]);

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
  // Une voix par langue (D-58) : Derek, Felipe au Brésil, Tiago au Portugal ; Nina si elle
  // est choisie (D-60). Relu quand le joueur change de voix.
  const persona = useVoicePersona();
  const target = kind === "tts" ? piperTarget(i18n.language || "en").voiceId : undefined;
  const langRows = catalog.filter((a) => a.kind === kind && a.lang === lang);
  const wanted = target ?? langRows.find((a) => a.is_default)?.id;
  const rows = wanted && langRows.some((a) => a.id === wanted)
    ? langRows.filter((a) => a.id === wanted).map((a) => ({ ...a, is_default: true }))
    : langRows;
  const defaultVoice = rows.find((a) => a.is_default);

  const download = useCallback(async (a: AssetInfo, automatic = false) => {
    if (useDownloads.getState().busy[kind]) return;
    const hadVoice = catalog.some((r) => r.kind === kind && r.lang === lang && r.installed);
    let installed = false;
    try {
      await install(kind, a, catalog);
      if (!automatic) toastSuccess(t("config.assetDlDone"));
      onInstalled?.();
      installed = true;
    } catch (e) {
      toastError(t("config.assetDlError", { msg: String(e) }));
    }
  }, [catalog, kind, lang, onInstalled, t]);

  useEffect(() => {
    if (variant !== "automatic" || windowOnly || !defaultVoice || busyId) return;
    if (attempted.current.has(defaultVoice.id)) return;
    // Voix déjà là : ses phrases préparées (D-58), publiées après coup, arrivent seules.
    const pack = catalog.find((r) => r.kind === "piperpack" && r.id === defaultVoice.id);
    // Ingénieur allumé à l'instant sur une voix d'une version précédente (D-81) : elle est remise
    // à jour tout de suite (au lancement, la mise à jour automatique s'en charge, `postUpdate.ts`).
    if (defaultVoice.installed && (defaultVoice.update_to ?? 0) > 0 && takeActivationConsent()) {
      attempted.current.add(defaultVoice.id);
      setBusy(kind, defaultVoice.id);
      useDownloads.setState({ auto: defaultVoice });
      void updateDownload("tts", defaultVoice.id, () => {})
        .then(() => {
          resetPiperAvailability();
          bumpCatalog();
          onInstalled?.();
        }, (e) => toastError(t("config.assetDlError", { msg: String(e) })))
        .finally(() => {
          setBusy(kind, null);
          useDownloads.setState({ auto: null });
        });
      return;
    }
    if (defaultVoice.installed && (!pack || pack.installed)) return;
    attempted.current.add(defaultVoice.id);
    if (defaultVoice.installed) void assets.download("piperpack", defaultVoice.id).then(bumpCatalog, () => {});
    else {
      // L'ingénieur allumé vaut accord (D-83) : sans cette voix, il se tairait.
      useDownloads.setState({ auto: defaultVoice });
      void download(defaultVoice, true).finally(() => useDownloads.setState({ auto: null }));
    }
  }, [variant, windowOnly, kind, defaultVoice, busyId, download, catalog, onInstalled, t]);

  // Après l'effet ci-dessus : un téléchargement qu'il vient de lancer est déjà dans l'état partagé.
  useEffect(() => {
    if (onSettled && loaded && !useDownloads.getState().auto) onSettled();
  }, [onSettled, loaded, auto, catalog]);

  if (!isTauri() || rows.length === 0) return null;

  if (variant === "automatic") {
    // Pas deux fenêtres l'une sur l'autre : la visite guidée d'abord.
    if (!auto || tourOpen) return null;
    const ui = i18n.language || "en";
    const hide = () => useDownloads.setState({ auto: null });
    return (
      <Modal label={t("config.voiceDlWinTitle")} onClose={hide} backdropClose={false} speech={false} className="p-4">
        <ModalCard size="sm">
          <ModalHeader icon={Download} title={t("config.voiceDlWinTitle")} />
          <ModalBody className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {/* « parlera français » : nom de langue en minuscule sauf en anglais et en allemand. */}
              {t("config.voiceDlWinMsg", { name: auto.label, lang: lowerLangName(langLabel(ui, ui), ui), size: auto.size_mb })}
            </p>
            <div className="flex items-center gap-3">
              <div
                role="progressbar"
                aria-label={t("config.voiceDlWinTitle")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{pct}%</span>
            </div>
          </ModalBody>
          <ModalFooter>
            {/* Le téléchargement continue en arrière-plan. */}
            <Button variant="outline" size="sm" onClick={hide}>
              {t("config.voiceDlWinHide")}
            </Button>
          </ModalFooter>
        </ModalCard>
      </Modal>
    );
  }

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
    const main = defaultVoice ?? rows[0];
    // Attendre le locuteur choisi quand sa voix par défaut est en cours d’installation.
    const waitsForDefault = pick?.value === main.id || pick?.value.startsWith(`${main.id}::`);
    const installedVoice = pick?.options.find((o) => o.value === pick.value)
      ?? (waitsForDefault ? undefined : pick?.options.find((o) => o.voiceId === main.id) ?? pick?.options[0]);
    // Prénom d'affichage commun à toutes les langues (`voiceNames.ts`).
    const name = persona === "nina" && target ? VOICE_NAMES.nina : VOICE_NAMES.pc;
    if (inline) {
      if (!installedVoice || !pick) return null;
      const check = (
        <span title={t("config.assetInstalled")}>
          <Check className="h-4 w-4 text-success" aria-label={t("config.assetInstalled")} />
        </span>
      );
      if (inlinePart === "check") return check;
      if (inlinePart === "test") return <TestButton onClick={() => pick.onTest(installedVoice.value)} />;
      return (
        <span className="flex items-center gap-1.5">
          {/* Le prénom est déjà le titre de la carte : la coche seule. */}
          <span title={t("config.assetInstalled")}>
            <Check className="h-3.5 w-3.5 text-success" aria-label={t("config.assetInstalled")} />
          </span>
          <TestButton onClick={() => pick.onTest(installedVoice.value)} />
        </span>
      );
    }
    // Sous la carte : la ligne ne sert plus qu'à télécharger (installée → dans la carte).
    if (noName && (main.installed || installedVoice) && busyId !== main.id) return null;
    // Installée : la coche et « Tester » juste à droite du prénom (comme dans les cartes).
    if (!noName && main.installed) {
      return (
        <div className="cfg-row flex items-center gap-2 rounded-md border border-border p-3">
          <span className="text-sm font-medium">{t("config.voiceSingle", { name })}</span>
          <span title={t("config.assetInstalled")}>
            <Check className="h-3.5 w-3.5 text-success" aria-label={t("config.assetInstalled")} />
          </span>
          {installedVoice && pick && <TestButton onClick={() => pick.onTest(installedVoice.value)} />}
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
              {installedVoice && pick && <TestButton onClick={() => pick.onTest(installedVoice.value)} />}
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
    // Une voix de la langue déjà là (Derek, Nina choisie mais pas encore téléchargée) : c'est
    // elle qui parle (`pick_voice`, D-60), pas la voix Windows : pas de bandeau.
    const main = langRows.some((a) => a.installed) ? null : missingVoiceRow(rows);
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
        // Voix installée : un choix par locuteur (nos voix Derek n'en ont qu'un).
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
/** Fait parler la voix installée. Même libellé et icône que l'extrait « Écouter » des cartes. */
function TestButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onClick}>
      <Volume2 className="h-3 w-3" />
      {t("config.voiceSample")}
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
