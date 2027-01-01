/**
 * Page de gestion des overlays in-game.
 *
 * Refonte du 2026-12-09 (D-46, retour testeur « trop brut ») : une barre courte
 * (profil, menu En jeu, Apparence, Placer à l'écran), des cartes compactes classées
 * par famille avec filtre « Actifs », des profils prêts à l'emploi quand rien n'est
 * actif, et les réglages d'un widget dans un panneau latéral avec aperçu en direct.
 * Les réglages se font aussi dans le jeu, sous le widget (`OverlayEditPanel`).
 * Toute la persistance/synchro est gérée par `useOverlaysStore`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Check,
  ChevronDown,
  LayoutGrid,
  Move,
  Power,
  Palette,
  Eye,
  EyeOff,
  Save,
  Plus,
  PowerOff,
  Trash2,
  Glasses,
  Flag,
  Radio,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Card } from "@/components/ui/card";
import { ColorPicker } from "@/components/ui/color-picker";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ObsSettings } from "@/components/ObsSettings";
import { OverlayLookDialog } from "@/components/OverlayLookSettings";
import { OverlayThumb } from "@/components/overlay/OverlayThumb";
import { TrackNotesEditor } from "@/components/overlay/TrackNotesEditor";
import { VrBanner, VrCopyButton } from "@/components/OverlayVr";
import { useVrBase } from "@/lib/widgetServer";
import { usePageState } from "@/lib/usePageState";
import { cn } from "@/lib/utils";
import { listenerBag } from "@/lib/listenerBag";
import { overlay as overlayApi, type OverlayScreen } from "@/lib/api";
import { promptDialog, toastError } from "@/stores/dialogs";
import { useAppStore } from "@/stores/app";
import {
  OVERLAY_DEFS,
  OVERLAY_BY_ID,
  OVERLAY_FAMILIES,
  OVERLAY_PRESETS,
  presetOf,
  presetPositions,
  OVERLAY_SESSION_KINDS,
  overlayPreviewMsg,
  type OverlayId,
} from "@/lib/overlays";
import {
  useOverlaysStore,
  OVERLAYS_SRC,
  type OverlaysConfig,
} from "@/stores/overlays";
import { TITLE_PANEL, TITLE_SECTION } from "@/lib/titles";
import { Segmented } from "@/components/ui/segmented";

/** Slider stylé (range + valeur). */
function Slider({
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 flex-1 cursor-pointer accent-primary"
      />
      <span className="w-12 text-right font-mono text-xs tabular-nums text-muted-foreground">
        {format(value)}
      </span>
    </div>
  );
}

/** Barre d'outils : groupes au style de `Segmented` (fond neutre, boutons sans bordure). */
const TOOL_GROUP = "inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5";
const TOOL_BTN =
  "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground hover:shadow-sm [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0";

export function Overlays() {
  const { t, i18n } = useTranslation();
  const cfg = useOverlaysStore((s) => s.cfg);
  const loaded = useOverlaysStore((s) => s.loaded);
  const editMode = useOverlaysStore((s) => s.editMode);
  const load = useOverlaysStore((s) => s.load);
  const toggleOverlay = useOverlaysStore((s) => s.toggleOverlay);
  const setHighFps = useOverlaysStore((s) => s.setHighFps);
  const setAutoHide = useOverlaysStore((s) => s.setAutoHide);
  const setAutoHideOptions = useOverlaysStore((s) => s.setAutoHideOptions);
  const setEditMode = useOverlaysStore((s) => s.setEditMode);
  const setAllEnabled = useOverlaysStore((s) => s.setAllEnabled);
  const setMasterEnabled = useOverlaysStore((s) => s.setMasterEnabled);
  const setGlobalOpacity = useOverlaysStore((s) => s.setGlobalOpacity);
  const applyRemote = useOverlaysStore((s) => s.applyRemote);
  const applyEditMode = useOverlaysStore((s) => s.applyEditMode);
  const saveProfile = useOverlaysStore((s) => s.saveProfile);
  const createEmptyProfile = useOverlaysStore((s) => s.createEmptyProfile);
  const loadProfile = useOverlaysStore((s) => s.loadProfile);
  const deleteProfile = useOverlaysStore((s) => s.deleteProfile);
  const flush = useOverlaysStore((s) => s.flush);

  const [selected, setSelected] = useState<OverlayId | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showLook, setShowLook] = useState(false);
  // Mode VR : adresses à copier dans OpenKneeboard à la place des interrupteurs.
  const [vrMode, setVrMode] = usePageState("overlays.vr", false);
  // Bouton « OBS » du haut : déplie la carte OBS et la fait venir à l'écran.
  const [obsOpen, setObsOpen] = useState(0);
  const [obsEnabled, setObsEnabled] = useState(false);
  // Filtre des cartes : toutes, ou seulement les actives.
  const [filter, setFilter] = usePageState<"all" | "active">("overlays.filter", "all");
  const vr = useVrBase(vrMode);
  // Mémorise qu'on a ouvert la config depuis le mode Édition (clic ⚙) afin d'y
  // revenir automatiquement au retour, sans avoir à recliquer « Mode Édition ».
  const returnToEditRef = useRef(false);


  // Page ouverte → la fenêtre overlay montre tous les overlays activés, même hors
  // piste (« Masquer hors piste » ne s'applique qu'en dehors de cette page).
  useEffect(() => {
    emit("overlay-preview", overlayPreviewMsg(true)).catch(() => {});
    let unlisten: (() => void) | undefined;
    let alive = true;
    listen("overlay-preview-request", () => {
      emit("overlay-preview", overlayPreviewMsg(true)).catch(() => {});
    }).then((fn) => {
      if (alive) unlisten = fn;
      else fn();
    });
    // Filet de sécurité : renvoi peu après l'ouverture de la page.
    const retry = setTimeout(() => {
      emit("overlay-preview", overlayPreviewMsg(true)).catch(() => {});
    }, 500);
    return () => {
      alive = false;
      clearTimeout(retry);
      unlisten?.();
      emit("overlay-preview", overlayPreviewMsg(false)).catch(() => {});
    };
  }, []);

  // Ouverture de la fenêtre overlay avec retour utilisateur en cas d'échec
  // (sinon : on active un overlay et rien n'apparaît, sans explication).
  const openOverlay = useCallback(
    () => overlayApi.open().catch(() => toastError(t("overlays.openError"))),
    [t],
  );

  useEffect(() => {
    // Charge la config puis ré-ouvre la fenêtre overlay si des overlays sont actifs
    // (ouverture faite ici, app déjà chargée — et non au démarrage où créer une
    // 2e webview pendant l'init du webview principal peut bloquer sur Windows).
    load().then(() => {
      const enabled = Object.values(
        useOverlaysStore.getState().cfg.overlays,
      ).some((o) => o.enabled);
      if (enabled) openOverlay();
    });
    const bag = listenerBag();
    listen<OverlayId>("overlay-open-config", (e) => {
      setSelected(e.payload);
      // Ouvert via le ⚙ → on était en édition : on y reviendra au retour.
      returnToEditRef.current = true;
      // Le panneau de config est rendu dans la fenêtre `main`, qui est DERRIÈRE la
      // fenêtre overlay (always-on-top). On sort donc du mode Édition (retire le
      // voile + rend l'overlay click-through) et on ramène la fenêtre principale
      // au premier plan — sinon la config reste cachée sous l'overlay, inaccessible.
      setEditMode(false);
      const w = getCurrentWindow();
      w.unminimize().catch(() => {});
      w.setFocus().catch(() => {});
    }).then(bag.add);
    // Synchro depuis la fenêtre overlay : quand on déplace un widget en mode
    // édition, la fenêtre overlay diffuse les nouvelles positions — la page doit
    // les appliquer, sinon « Mettre à jour » / activer un overlay ré-enregistrerait
    // d'anciennes positions et écraserait la disposition.
    listen<{ src: string; cfg: OverlaysConfig }>("overlays-config", (e) => {
      if (e.payload.src !== OVERLAYS_SRC) applyRemote(e.payload.cfg);
    }).then(bag.add);
    // Synchro du mode édition (ex. bouton « Terminer l'édition » sur l'overlay) →
    // le bouton « Mode Édition » de la page repasse en OFF.
    listen<boolean>("overlay-edit-mode", (e) => applyEditMode(e.payload)).then(bag.add);
    return bag.dispose;
  }, [load, applyRemote, applyEditMode, setEditMode, openOverlay]);

  const activeCount = Object.values(cfg.overlays).filter((o) => o.enabled).length;
  // Tri des cartes : actifs d'abord, puis ordre alphabétique du titre (langue courante).
  const byActiveThenTitle = (a: { id: OverlayId }, b: { id: OverlayId }): number => {
    const ea = cfg.overlays[a.id]?.enabled ? 0 : 1;
    const eb = cfg.overlays[b.id]?.enabled ? 0 : 1;
    if (ea !== eb) return ea - eb;
    return t(`overlays.items.${a.id}.title`).localeCompare(
      t(`overlays.items.${b.id}.title`),
      i18n.language,
      { sensitivity: "base" },
    );
  };

  // Écrans actifs, pour indiquer sur lequel se trouve chaque overlay. Relu quand
  // le nombre d'overlays actifs change : c'est là que la fenêtre s'ouvre ou se
  // ferme, et la liste peut aussi avoir bougé entre-temps (écran rebranché).
  const [screens, setScreens] = useState<OverlayScreen[]>([]);
  useEffect(() => {
    overlayApi.getScreens().then(setScreens).catch(() => setScreens([]));
  }, [activeCount]);

  /**
   * Numéro Windows de l'écran qui contient le coin haut-gauche d'un overlay.
   * `null` si on n'a pas la liste, si le point ne tombe sur aucun écran connu,
   * ou si le nom système n'a pas livré de numéro : on préfère ne rien afficher
   * qu'un numéro faux.
   */
  const screenNumberOf = (x: number, y: number): number | null =>
    screens.find(
      (sc) => x >= sc.x && x < sc.x + sc.w && y >= sc.y && y < sc.y + sc.h,
    )?.number ?? null;

  /**
   * « Actif » seul, ou « Actif · Écran 3 » quand l'écran est identifiable.
   *
   * Rien n'est affiché en mono-écran : le numéro n'apprendrait rien et alourdit
   * la carte. Les configurations varient d'un joueur à l'autre — le nombre
   * d'écrans comme leur numérotation sont donc toujours lus au système, jamais
   * supposés.
   */
  const activeLabel = (s: { enabled: boolean; x: number; y: number }): string => {
    if (!s.enabled) return t("overlays.inactive");
    if (screens.length < 2) return t("overlays.active");
    const n = screenNumberOf(s.x, s.y);
    return n == null
      ? t("overlays.active")
      : `${t("overlays.active")} · ${t("overlays.onScreen", { n })}`;
  };

  /** « Écran 3 » quand plusieurs écrans et l'écran est identifiable ; sinon rien. */
  const screenLabel = (s: { x: number; y: number }): string => {
    if (screens.length < 2) return "";
    const n = screenNumberOf(s.x, s.y);
    return n == null ? "" : t("overlays.onScreen", { n });
  };

  const handleToggle = async (id: OverlayId) => {
    const willEnable = !cfg.overlays[id].enabled;
    toggleOverlay(id, willEnable);
    const nextCount = activeCount + (willEnable ? 1 : -1);
    // Persiste AVANT d'ouvrir la fenêtre : elle lit la config en SQLite au boot,
    // donc l'écriture doit être faite avant (sinon elle démarre avec l'overlay off).
    await flush();
    if (willEnable) {
      // Ajouter un overlay → l'afficher et passer en mode édition pour le positionner.
      if (!cfg.masterEnabled) await setMasterEnabled(true);
      await openOverlay();
      await setEditMode(true);
    } else if (nextCount <= 0 && !editMode) {
      await overlayApi.close().catch(() => {});
    }
  };

  const handleEditMode = async () => {
    const next = !editMode;
    await flush();
    // Le mode édition implique d'afficher les overlays.
    if (next && !cfg.masterEnabled) await setMasterEnabled(true);
    if (next) await openOverlay();
    await setEditMode(next);
  };

  // Retour depuis le panneau de config vers la grille. Si on y était entré via le
  // ⚙ (donc depuis l'édition), on réactive le mode Édition pour continuer à
  // positionner sans avoir à recliquer « Mode Édition ».
  const handleBack = async () => {
    setSelected(null);
    if (!returnToEditRef.current) return;
    returnToEditRef.current = false;
    if (!cfg.masterEnabled) await setMasterEnabled(true);
    await openOverlay();
    await setEditMode(true);
  };

  // Création d'un profil depuis la modale : on crée le profil avec les overlays
  // cochés, puis — s'il y en a — on ouvre la fenêtre overlay et on bascule en
  // mode édition pour les positionner directement.
  const handleCreateProfile = async (name: string, enabledIds: OverlayId[]) => {
    // Profil tout fait : widgets rangés sur l'écran principal (celui qui contient 0,0),
    // sans chevauchement ; sinon positions par défaut.
    const preset = presetOf(enabledIds);
    const main = screens.find((sc) => sc.x <= 0 && sc.x + sc.w > 0 && sc.y <= 0 && sc.y + sc.h > 0);
    const positions = preset
      ? presetPositions(preset, main?.w ?? window.screen.width, main?.h ?? window.screen.height)
      : undefined;
    const hasActive = await createEmptyProfile(name, enabledIds, positions);
    setShowCreate(false);
    if (hasActive) {
      await openOverlay();
      await setEditMode(true);
    }
  };

  // Disquette : ré-enregistre le profil chargé ; sans profil, demande un nom.
  const handleSave = async () => {
    if (cfg.activeProfile) return saveProfile(cfg.activeProfile);
    const name = (
      await promptDialog({
        title: t("overlays.profileSaveAs"),
        message: t("overlays.createName"),
        placeholder: t("overlays.profilePlaceholder"),
        confirmLabel: t("overlays.profileSave"),
      })
    )?.trim();
    if (!name) return;
    if (cfg.profiles[name]) return toastError(t("overlays.createDuplicate"));
    saveProfile(name);
  };

  if (!loaded) return null;

  const visibleDefs = OVERLAY_DEFS.filter((d) => filter === "all" || cfg.overlays[d.id]?.enabled);

  return (
    <div>
      {/* Barre d'actions : profil, affichage, apparence, mode Édition (action principale). */}
      {/* Collée sous l'en-tête (h-14) au défilement, comme la barre de SessionDetail. */}
      <div className="sticky top-14 z-30 -mx-4 -mt-2 mb-2 flex flex-wrap items-center justify-between gap-3 bg-background/95 px-4 py-2 backdrop-blur">
        <div className="flex items-center gap-3">
          {/* Plus de titre ni de compteur ici : le nom de la page est déjà dans la
              barre de navigation et le compte vit dans l'onglet « Actifs (n) ». */}
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", icon: <LayoutGrid />, label: t("overlays.filterAll") },
              { value: "active", icon: <Power />, label: t("overlays.filterActive", { count: activeCount }) },
            ]}
          />
          {/* Tout couper d'un clic, à côté de « Actifs (n) » (aussi dans le menu En jeu) :
              le profil en cours est désactivé, le profil enregistré reste intact. */}
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => void loadProfile("")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-muted-foreground hover:border-destructive/60 hover:text-destructive"
            >
              <PowerOff className="h-3.5 w-3.5" /> {t("overlays.disableAll")}
            </button>
          )}
          {/* Pourquoi rien n'apparaît : sur la même ligne, jamais en dessous (pas d'espace ajouté). */}
          {!cfg.masterEnabled && (
            <span className="inline-flex h-7 items-center gap-1 rounded-full bg-amber-500/15 px-2 text-xs font-medium text-amber-600 dark:text-amber-400">
              <EyeOff className="h-3.5 w-3.5" /> {t("overlays.hidden")}
            </span>
          )}
          {cfg.autoHide && (
            <span
              className="inline-flex h-7 items-center gap-1 rounded-full bg-muted px-2 text-xs text-muted-foreground"
              title={`${t("overlays.autoHide")} — ${t("overlays.autoHideHint")}`}
            >
              <Flag className="h-3.5 w-3.5" />
              <span className="sr-only 2xl:not-sr-only">{t("overlays.autoHide")}</span>
            </span>
          )}
          {vrMode && (
            <span
              className="inline-flex h-7 items-center gap-1 rounded-full bg-muted px-2 text-xs text-muted-foreground"
              title={t("overlays.vr.title")}
            >
              <Glasses className="h-3.5 w-3.5" />
              <span className="sr-only 2xl:not-sr-only">{t("overlays.vr.title")}</span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* Deux groupes au style des onglets « Tous / Actifs » (fond neutre, boutons sans
              bordure) : le profil (ce qu'on enregistre et recharge), puis les réglages du moment. */}
          <div className={TOOL_GROUP}>
            <span className="pl-2 pr-1 text-xs text-muted-foreground">{t("overlays.profileLabel")}</span>
            <Select
              value={cfg.activeProfile}
              onValueChange={(name) => void loadProfile(name)}
              ariaLabel={t("overlays.profileLabel")}
              className="h-8 max-w-[180px] border-transparent bg-card shadow-sm ring-1 ring-border/70"
              options={[
                { value: "", label: t("overlays.profileNone") },
                ...Object.keys(cfg.profiles).map((name) => ({ value: name, label: name })),
              ]}
            />
            <button
              type="button"
              className={TOOL_BTN}
              onClick={() => void handleSave()}
              aria-label={t(cfg.activeProfile ? "overlays.profileSave" : "overlays.profileSaveAs")}
              title={t(cfg.activeProfile ? "overlays.profileSave" : "overlays.profileSaveAs")}
            >
              <Save />
              <span className="hidden xl:inline">{t("overlays.profileSave")}</span>
            </button>
            <button
              type="button"
              className={TOOL_BTN}
              onClick={() => setShowCreate(true)}
              aria-label={t("overlays.profileNew")}
              title={t("overlays.profileNew")}
            >
              <Plus />
              <span className="hidden xl:inline">{t("overlays.profileNewShort")}</span>
            </button>
            {cfg.activeProfile && (
              <button
                type="button"
                className={cn(TOOL_BTN, "px-2 hover:text-destructive")}
                onClick={() => deleteProfile(cfg.activeProfile)}
                aria-label={t("overlays.profileDelete")}
                title={t("overlays.profileDelete")}
              >
                <Trash2 />
              </button>
            )}
          </div>
          <div className={TOOL_GROUP}>
            <DisplayMenu
              cfg={cfg}
              vrMode={vrMode}
              activeCount={activeCount}
              onVrMode={setVrMode}
              onMaster={(v) => void setMasterEnabled(v)}
              onAutoHide={setAutoHide}
              onAutoHideOptions={setAutoHideOptions}
              onHighFps={setHighFps}
              onOpacity={setGlobalOpacity}
              onAll={(v) => void (v ? setAllEnabled(true) : loadProfile(""))}
            />
            {obsEnabled && (
              <button
                type="button"
                className={TOOL_BTN}
                onClick={() => setObsOpen((n) => n + 1)}
                title={t("overlays.obsGroup.desc")}
              >
                <Radio />
                {t("overlays.obsGroup.button")}
              </button>
            )}
            <button type="button" className={TOOL_BTN} onClick={() => setShowLook(true)}>
              <Palette />
              {t("overlays.look.button")}
            </button>
            {/* Placement : action principale, ressort en rouge (plein quand il est actif). */}
            <button
              type="button"
              className={cn(
                TOOL_BTN,
                editMode
                  ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground [&_svg]:text-primary-foreground"
                  : "text-primary hover:text-primary [&_svg]:text-primary",
              )}
              onClick={handleEditMode}
              title={t("overlays.editModeHint")}
            >
              <Move />
              {editMode ? t("overlays.editModeOn") : t("overlays.editMode")}
            </button>
          </div>
        </div>
      </div>

      {vrMode && <VrBanner base={vr.base} error={vr.error} />}

      {visibleDefs.length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">{t("overlays.noneActive")}</p>
      )}

      {/* Cartes regroupées par famille ; dans chaque famille, actifs d'abord. */}
      {OVERLAY_FAMILIES.map((fam) => {
        const defs = visibleDefs.filter((d) => d.family === fam).sort(byActiveThenTitle);
        if (!defs.length) return null;
        return (
          <section key={fam} className="mb-6">
            <h2 className={`mb-3 border-b border-border pb-2 ${TITLE_SECTION}`}>
              {t(`overlays.family.${fam}`)}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {defs.map((def) => {
                const s = cfg.overlays[def.id];
                const Icon = def.icon;
                const accent = s.accent ?? def.accent;
                return (
                  <Card
                    key={def.id}
                    onClick={() => {
                      // Ouverture via une carte (hors édition) → pas de retour auto en édition.
                      returnToEditRef.current = false;
                      setSelected(def.id);
                    }}
                    className="cursor-pointer p-3 transition-all hover:border-foreground/20 hover:shadow-md"
                    style={s.enabled ? { boxShadow: `0 0 0 1px ${accent}88` } : undefined}
                    title={t(`overlays.items.${def.id}.tip`)}
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <span
                        className="grid h-6 w-6 shrink-0 place-items-center rounded-md"
                        style={{ background: `${accent}22`, color: accent }}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className={`min-w-0 flex-1 truncate ${TITLE_PANEL}`}>
                        {t(`overlays.items.${def.id}.title`)}
                      </span>
                      {!vrMode && (
                        <span onClick={(e) => e.stopPropagation()}>
                          <Switch
                            checked={s.enabled}
                            onCheckedChange={() => handleToggle(def.id)}
                            aria-label={t(`overlays.items.${def.id}.title`)}
                          />
                        </span>
                      )}
                    </div>
                    {/* Aperçu du vrai widget (données d'exemple, apparence choisie). */}
                    <OverlayThumb id={def.id} content={s.content} rows={s.rows} accent={accent} height={112} />
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="truncate">{t(`overlays.items.${def.id}.desc`)}</span>
                      {s.enabled && screenLabel(s) && (
                        <span className="shrink-0 font-medium">{screenLabel(s)}</span>
                      )}
                    </div>
                    {vrMode && (
                      <div className="mt-2 border-t border-border pt-2" onClick={(e) => e.stopPropagation()}>
                        <VrCopyButton base={vr.base} id={def.id} />
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}

      <div className="mt-2">
        <ObsSettings openSignal={obsOpen} onEnabledChange={setObsEnabled} />
      </div>

      {selected && (
        <OverlaySettingsDrawer
          id={selected}
          screens={screens}
          activeLabel={activeLabel}
          onToggle={() => handleToggle(selected)}
          onClose={handleBack}
        />
      )}

      {showLook && <OverlayLookDialog onClose={() => setShowLook(false)} />}

      {showCreate && (
        <CreateProfileModal
          existing={Object.keys(cfg.profiles)}
          onCancel={() => setShowCreate(false)}
          onCreate={handleCreateProfile}
        />
      )}
    </div>
  );
}

/** Ligne du menu Affichage : libellé, aide, interrupteur. */
function MenuRow({
  label,
  hint,
  checked,
  onChange,
  indent,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  indent?: boolean;
}) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-accent/50", indent && "pl-6")}>
      <span className="min-w-0">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-[11px] leading-snug text-muted-foreground">{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} className="mt-0.5" />
    </label>
  );
}

/** Menu « Affichage » : tout ce qui règle l'affichage de l'ensemble des overlays. */
function DisplayMenu({
  cfg,
  vrMode,
  activeCount,
  onVrMode,
  onMaster,
  onAutoHide,
  onAutoHideOptions,
  onHighFps,
  onOpacity,
  onAll,
}: {
  cfg: OverlaysConfig;
  vrMode: boolean;
  activeCount: number;
  onVrMode: (v: boolean) => void;
  onMaster: (v: boolean) => void;
  onAutoHide: (v: boolean) => void;
  onAutoHideOptions: (p: { autoHideGarage?: boolean; autoHidePitLane?: boolean }) => void;
  onHighFps: (v: boolean) => void;
  onOpacity: (v: number) => void;
  onAll: (v: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={TOOL_BTN}>
          {cfg.masterEnabled ? <Eye /> : <EyeOff />}
          {t("overlays.display.button")}
          {!cfg.masterEnabled && <span className="text-muted-foreground">· {t("overlays.display.hiddenState")}</span>}
          <ChevronDown className="opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-2">
        <MenuRow label={t("overlays.display.shown")} hint={t("overlays.display.shownHint")} checked={cfg.masterEnabled} onChange={onMaster} />
        <MenuRow label={t("overlays.autoHide")} hint={t("overlays.display.autoHideHint")} checked={cfg.autoHide} onChange={onAutoHide} />
        {cfg.autoHide && (
          <>
            <MenuRow indent label={t("overlays.autoHideGarage")} checked={cfg.autoHideGarage} onChange={(v) => onAutoHideOptions({ autoHideGarage: v })} />
            <MenuRow indent label={t("overlays.autoHidePitLane")} checked={cfg.autoHidePitLane} onChange={(v) => onAutoHideOptions({ autoHidePitLane: v })} />
          </>
        )}
        <MenuRow label={t("overlays.display.highFps")} hint={t("overlays.display.highFpsHint")} checked={cfg.highFps} onChange={onHighFps} />
        <MenuRow label={t("overlays.vr.title")} hint={t("overlays.vr.buttonHint")} checked={vrMode} onChange={onVrMode} />
        <div className="px-2 pb-1 pt-2">
          <div className="mb-1 text-sm">{t("overlays.globalOpacity")}</div>
          <Slider
            value={cfg.globalOpacity}
            min={0.2}
            max={1}
            step={0.05}
            onChange={onOpacity}
            format={(v) => `${Math.round(v * 100)}%`}
          />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onAll(activeCount === 0)}>
          {activeCount > 0 ? t("overlays.disableAll") : t("overlays.enableAll")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Coins d'ancrage (colonne, ligne) : 0 = gauche / haut, 1 = centre, 2 = droite / bas. */
const ANCHORS: [number, number][] = [
  [0, 0], [1, 0], [2, 0],
  [0, 1], [1, 1], [2, 1],
  [0, 2], [1, 2], [2, 2],
];
const ANCHOR_MARGIN = 24;

/**
 * Réglages d'un overlay dans un panneau latéral (au lieu d'une page qui remplaçait
 * la grille) : aperçu en direct en tête, puis tout sur un seul écran — contenu,
 * quand l'afficher, apparence, position (écran + coin, ou valeurs exactes).
 */
function OverlaySettingsDrawer({
  id,
  screens,
  activeLabel,
  onToggle,
  onClose,
}: {
  id: OverlayId;
  screens: OverlayScreen[];
  activeLabel: (s: { enabled: boolean; x: number; y: number }) => string;
  onToggle: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const def = OVERLAY_BY_ID[id];
  const s = useOverlaysStore((st) => st.cfg.overlays[id]);
  const updateSettings = useOverlaysStore((st) => st.updateSettings);
  const updateContent = useOverlaysStore((st) => st.updateContent);
  const overlayTargetTier = useAppStore((st) => st.overlayTargetTier);
  const size = useRef({ w: def.width, h: 200 });
  const Icon = def.icon;
  const accent = s.accent ?? def.accent;

  // Écran du widget (celui qui contient son coin haut-gauche), sinon le premier.
  const scr = screens.length
    ? (screens.find((sc) => s.x >= sc.x && s.x < sc.x + sc.w && s.y >= sc.y && s.y < sc.y + sc.h) ?? screens[0])
    : { x: 0, y: 0, w: window.screen.width, h: window.screen.height, number: null };

  const placeAt = (target: { x: number; y: number; w: number; h: number }, col: number, row: number) => {
    const w = size.current.w * s.scale;
    const h = size.current.h * s.scale;
    const pick = (start: number, len: number, item: number, k: number) =>
      Math.round(k === 0 ? start + ANCHOR_MARGIN : k === 1 ? start + (len - item) / 2 : start + len - item - ANCHOR_MARGIN);
    updateSettings(id, { x: pick(target.x, target.w, w, col), y: pick(target.y, target.h, h, row) });
  };

  return (
    // `pt-8` : sous les boutons de la fenêtre (`WindowControls`, 32 px), qui couvraient la croix du volet.
    <Modal label={t(`overlays.items.${id}.title`)} onClose={onClose} speech={false} className="items-stretch justify-end bg-black/40 p-0 pt-8 [:fullscreen_&]:pt-0">
      <div className="flex h-full w-full max-w-md flex-col border-l-2 border-primary/80 bg-card shadow-2xl">
        <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-sm" style={{ background: accent }}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-garage text-2xl font-semibold uppercase leading-none tracking-wide">{t(`overlays.items.${id}.title`)}</h2>
            <div className="truncate text-xs text-muted-foreground">{t(`overlays.items.${id}.desc`)}</div>
          </div>
          <span className="text-xs text-muted-foreground">{activeLabel(s)}</span>
          <Switch checked={s.enabled} onCheckedChange={onToggle} aria-label={t("overlays.active")} />
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label={t("overlays.back")}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {/* Aperçu en direct : suit chaque réglage. */}
          <OverlayThumb
            id={id}
            content={s.content}
            rows={s.rows}
            accent={accent}
            height={190}
            onMeasure={(w, h) => {
              size.current = { w, h };
            }}
          />
          <p className="-mt-3 text-[11px] text-muted-foreground">{t(`overlays.items.${id}.tip`)}</p>

          {(def.elements.length > 0 || def.rows) && (
            <DrawerSection title={t("overlays.tabs.content")}>
              {def.elements.map((el) => (
                <label key={el.key} className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-2 hover:bg-accent/50">
                  <span className="text-sm">{t(`overlays.elements.${el.key}`)}</span>
                  <Switch checked={s.content[el.key] !== false} onCheckedChange={(v) => updateContent(id, el.key, v)} />
                </label>
              ))}
              {id === "cornerdelta" && s.content.target !== false && (
                <div className="mt-1 space-y-1.5 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
                  <div className="text-xs font-medium">{t("overlays.targetLevel")}</div>
                  <p className="text-[11px] leading-snug text-muted-foreground">{t("overlays.targetLevelHint")}</p>
                  <Select
                    value={overlayTargetTier}
                    onValueChange={(v) => useAppStore.getState().setOverlayTargetTier(v)}
                    ariaLabel={t("overlays.targetLevel")}
                    className="h-8 w-full px-2.5"
                    options={[
                      { value: "alien", label: t("config.targetAlien") },
                      { value: "competitive", label: t("config.targetCompetitive") },
                      { value: "good", label: t("config.targetGood") },
                      { value: "midpack", label: t("config.targetMidpack") },
                    ]}
                  />
                </div>
              )}
              {id === "tracknotes" && <TrackNotesEditor />}
              {def.rows && (
                <div className="space-y-1.5 px-2 pt-2">
                  <div className="text-sm">{t(`overlays.rows.${id}`)}</div>
                  <Slider
                    value={s.rows ?? def.rows.default}
                    min={def.rows.min}
                    max={def.rows.max}
                    step={def.rows.step}
                    onChange={(v) => updateSettings(id, { rows: Math.round(v) })}
                    format={(v) => String(Math.round(v))}
                  />
                </div>
              )}
            </DrawerSection>
          )}

          <DrawerSection title={t("overlays.when.title")}>
            <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-2 hover:bg-accent/50">
              <span className="text-sm">{t("overlays.when.hideInPits")}</span>
              <Switch checked={s.hideInPits} onCheckedChange={(v) => updateSettings(id, { hideInPits: v })} />
            </label>
            <div className="flex gap-1.5 px-2 pt-1">
              {OVERLAY_SESSION_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={s.sessions[k]}
                  onClick={() => updateSettings(id, { sessions: { ...s.sessions, [k]: !s.sessions[k] } })}
                  className={cn(
                    "flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                    s.sessions[k] ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground",
                  )}
                >
                  {t(`overlays.when.${k}`)}
                </button>
              ))}
            </div>
          </DrawerSection>

          <DrawerSection title={t("overlays.tabs.appearance")}>
            <div className="space-y-3 px-2">
              <div className="space-y-1">
                <div className="text-sm">{t("overlays.opacity")}</div>
                <Slider value={s.opacity} min={0.2} max={1} step={0.05} onChange={(v) => updateSettings(id, { opacity: v })} format={(v) => `${Math.round(v * 100)}%`} />
              </div>
              <div className="space-y-1">
                <div className="text-sm">{t("overlays.scale")}</div>
                <Slider value={s.scale} min={0.5} max={2} step={0.05} onChange={(v) => updateSettings(id, { scale: v })} format={(v) => `${Math.round(v * 100)}%`} />
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm">{t("overlays.color")}</span>
                <ColorPicker value={accent} onChange={(hex) => updateSettings(id, { accent: hex })} ariaLabel={t("overlays.color")} />
                {accent.toLowerCase() !== def.accent.toLowerCase() && (
                  <button
                    type="button"
                    onClick={() => updateSettings(id, { accent: def.accent })}
                    className="ml-auto text-xs text-muted-foreground underline-offset-2 hover:underline"
                  >
                    {t("overlays.colorReset")}
                  </button>
                )}
              </div>
            </div>
          </DrawerSection>

          <DrawerSection title={t("overlays.tabs.position")}>
            <div className="space-y-3 px-2">
              {screens.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {screens.map((sc, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => placeAt(sc, 0, 0)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs font-medium",
                        sc === scr ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t("overlays.onScreen", { n: sc.number ?? i + 1 })}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-start gap-4">
                <div
                  className="grid shrink-0 grid-cols-3 gap-1 rounded-md border border-border p-1.5"
                  role="group"
                  aria-label={t("overlays.position.anchor")}
                >
                  {ANCHORS.map(([c, r]) => (
                    <button
                      key={`${c}-${r}`}
                      type="button"
                      onClick={() => placeAt(scr, c, r)}
                      className="h-5 w-7 rounded-sm bg-muted hover:bg-primary/60"
                      aria-label={t(`overlays.position.a${r}${c}`)}
                      title={t(`overlays.position.a${r}${c}`)}
                    />
                  ))}
                </div>
                <p className="text-[11px] leading-snug text-muted-foreground">{t("overlays.position.anchorHint")}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(["x", "y"] as const).map((axis) => (
                  <label key={axis} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="w-3 font-medium uppercase">{axis}</span>
                    <input
                      type="number"
                      value={Math.round(s[axis])}
                      onChange={(e) => updateSettings(id, { [axis]: Number(e.target.value) })}
                      className="w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-sm text-foreground"
                    />
                    px
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">{t("overlays.positionHint")}</p>
            </div>
          </DrawerSection>
        </div>
      </div>
    </Modal>
  );
}

function DrawerSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className={`mb-1 px-2 ${TITLE_PANEL}`}>{title}</h3>
      {children}
    </section>
  );
}

/**
 * Modale « Nouveau profil » aux couleurs du site : champ nom + liste des
 * overlays à activer (cases à cocher). À la validation, le profil est créé
 * et on bascule en mode édition pour placer les overlays choisis.
 */
function CreateProfileModal({
  existing,
  onCancel,
  onCreate,
}: {
  existing: string[];
  onCancel: () => void;
  onCreate: (name: string, enabledIds: OverlayId[]) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<OverlayId>>(new Set());

  const togglePick = (id: OverlayId) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const trimmed = name.trim();
  const duplicate = existing.includes(trimmed);
  const canCreate = trimmed.length > 0 && !duplicate;

  return (
    <Modal label={t("overlays.createTitle")} onClose={onCancel} speech={false} className="p-4">
      <ModalCard size="sm" className="max-w-lg">
        <ModalHeader
          icon={LayoutGrid}
          title={t("overlays.createTitle")}
          subtitle={t("overlays.createDesc")}
          onClose={onCancel}
          closeLabel={t("overlays.createCancel")}
        />

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Départ tout fait : remplit la sélection (et le nom s'il est vide). */}
          <div className="flex flex-wrap gap-1.5">
            {OVERLAY_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPicked(new Set(p.ids));
                  if (!name.trim()) setName(t(`overlays.presets.${p.id}`));
                }}
                className="rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:border-primary/60 hover:bg-accent/50"
              >
                {t(`overlays.presets.${p.id}`)}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="overlay-profile-name" className="text-sm font-medium">{t("overlays.createName")}</label>
            <input
              id="overlay-profile-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("overlays.profilePlaceholder")}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canCreate)
                  onCreate(trimmed, [...picked]);
              }}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
            {duplicate && (
              <p className="text-xs text-destructive">
                {t("overlays.createDuplicate")}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                {t("overlays.createPick")}
              </span>
              <span className="text-xs text-muted-foreground">
                {t("overlays.activeCount", { count: picked.size })}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {OVERLAY_DEFS.map((def) => {
                const Icon = def.icon;
                const on = picked.has(def.id);
                return (
                  <button
                    key={def.id}
                    type="button"
                    onClick={() => togglePick(def.id)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      on
                        ? "border-transparent bg-accent"
                        : "border-border hover:bg-accent/50",
                    )}
                    style={on ? { boxShadow: `0 0 0 1px ${def.accent}88` } : undefined}
                  >
                    <div
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-md"
                      style={{ background: `${def.accent}22`, color: def.accent }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {t(`overlays.items.${def.id}.title`)}
                    </span>
                    {on && <Check className="h-4 w-4 shrink-0 text-emerald-500" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <ModalFooter>
          <Button variant="outline" size="sm" onClick={onCancel}>
            {t("overlays.createCancel")}
          </Button>
          <Button
            size="sm"
            disabled={!canCreate}
            className="gap-1.5 bg-emerald-600 text-white shadow hover:bg-emerald-500"
            onClick={() => onCreate(trimmed, [...picked])}
          >
            <Check className="h-4 w-4" />
            {picked.size > 0
              ? t("overlays.createAndEdit")
              : t("overlays.createConfirm")}
          </Button>
        </ModalFooter>
      </ModalCard>
    </Modal>
  );
}
