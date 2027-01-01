/**
 * Moteur de rendu de la fenêtre overlay.
 *
 * Charge la config, s'abonne aux events de synchro (`overlays-config`) et de mode
 * Édition (`overlay-edit-mode`), branche le flux live-data et rend chaque overlay
 * activé dans son cadre déplaçable.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { useTranslation } from "react-i18next";
import { Check, Plus } from "lucide-react";
import { useOverlaysStore, OVERLAYS_SRC, autoHideOf, type OverlaysConfig } from "@/stores/overlays";
import { pitMoment } from "@/lib/overlayPit";
import {
  OVERLAY_DEFS,
  OVERLAY_FAMILIES,
  overlayHidden,
  overlaySituation,
  type OverlayId,
  type OverlayPreviewMsg,
} from "@/lib/overlays";
import { snapRect, type Rect } from "@/lib/overlayCalc";
import { isOnScreen, widgetArea } from "@/lib/uiLogic";
import { OverlayEditPanel } from "./OverlayEditPanel";
import { overlay as overlayApi } from "@/lib/api";
import { listenerBag } from "@/lib/listenerBag";
import { EMPTY_LIVE_DATA, useOverlayData } from "./useOverlayData";
import { OverlayFrame } from "./OverlayFrame";
import { WIDGETS } from "./widgets";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { lookClasses, OverlayLookContext } from "./look";
import { useServedUnits } from "@/lib/useUnitsSync";

export function OverlayRoot() {
  const { t } = useTranslation();
  const cfg = useOverlaysStore((s) => s.cfg);
  const loaded = useOverlaysStore((s) => s.loaded);
  const load = useOverlaysStore((s) => s.load);
  const applyRemote = useOverlaysStore((s) => s.applyRemote);
  useServedUnits();
  const [editMode, setEditMode] = useState(false);
  // Mode Édition : widget sélectionné (flèches), panneau de réglages ouvert, menu « Ajouter ».
  const [selected, setSelected] = useState<OverlayId | null>(null);
  const [panelId, setPanelId] = useState<OverlayId | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const frames = useRef(new Map<OverlayId, HTMLDivElement>());
  // Page Overlays de l'app ouverte : on montre tous les overlays activés pour
  // pouvoir les régler, même hors piste (comme en Mode Édition, sans la poignée).
  const [preview, setPreview] = useState(false);
  // La fenêtre couvre un ou plusieurs écrans ; son origine est leur coin haut-gauche
  // commun, pas toujours celui de l'écran principal. Les positions des widgets
  // restant relatives à l'écran principal, on décale tout le calque d'autant.
  const [origin, setOrigin] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
    screens: { x: number; y: number; w: number; h: number }[];
  }>({ x: 0, y: 0, w: 0, h: 0, screens: [] });

  // Fenêtre limitée aux écrans qui portent un widget (D-134) : couvrir tout le bureau
  // réservait de la mémoire vidéo pour des écrans vides.
  const seenSizes = useRef(new Map<OverlayId, { w: number; h: number; scale: number }>());
  const coverSig = useRef("");
  /** Fenêtre en train de bouger : widgets cachés le temps de relire son origine. */
  const [moving, setMoving] = useState(false);
  const readOrigin = useCallback(async () => {
    try {
      setOrigin(await overlayApi.getOrigin());
    } catch {
      /* ancien backend, écrans non énumérables : origine inchangée */
    }
  }, []);
  const fitWindow = useCallback(async () => {
    const st = useOverlaysStore.getState();
    if (!st.loaded) return;
    const areas: Rect[] = [];
    for (const def of st.cfg.masterEnabled ? OVERLAY_DEFS : []) {
      const s = st.cfg.overlays[def.id];
      if (!s?.enabled) continue;
      // Plus grande taille vue à cette échelle : un widget qui se vide ne fait pas bouger la fenêtre.
      const box = frames.current.get(def.id)?.getBoundingClientRect();
      const old = seenSizes.current.get(def.id);
      const seen = old?.scale === s.scale ? old : undefined;
      const size = { w: Math.max(box?.width ?? 0, seen?.w ?? 0), h: Math.max(box?.height ?? 0, seen?.h ?? 0), scale: s.scale };
      if (size.w > 0 && size.h > 0) seenSizes.current.set(def.id, size);
      areas.push(widgetArea(s, def.width, size));
    }
    const sig = JSON.stringify(areas);
    if (sig === coverSig.current) return;
    coverSig.current = sig;
    try {
      if (await overlayApi.setCover(areas)) {
        setMoving(true);
        await readOrigin();
      }
    } catch {
      coverSig.current = ""; // fenêtre en cours de fermeture : on retentera
    } finally {
      setMoving(false);
    }
  }, [readOrigin]);

  // Overlays masqués : la fenêtre reste ouverte mais ne reçoit ni ne dessine plus rien.
  const data = useOverlayData(cfg.highFps, cfg.masterEnabled);

  // Chargement initial + abonnements de synchro.
  useEffect(() => {
    load();
    // Rattrapage : si le mode Édition a été activé AVANT que ce webview ne soit
    // abonné (cas du 1er overlay activé : open() puis setEditMode(true) pendant
    // le boot de la fenêtre), l'event est perdu → on relit l'état au backend.
    overlayApi.getEditMode().then(setEditMode).catch(() => {});
    // Échec (ancien backend, moniteurs non énumérables) → (0,0), soit exactement
    // l'ancien comportement « tout sur l'écran principal ».
    overlayApi.getOrigin().then(setOrigin).catch(() => {});
    const bag = listenerBag();
    listen<{ src: string; cfg: OverlaysConfig }>("overlays-config", (e) => {
      if (e.payload.src !== OVERLAYS_SRC) applyRemote(e.payload.cfg);
    }).then(bag.add);
    listen<boolean>("overlay-edit-mode", (e) => setEditMode(e.payload)).then(bag.add);
    let lastPreviewSeq = 0;
    listen<OverlayPreviewMsg>("overlay-preview", (e) => {
      // Ignore les messages arrivés en retard (ordre d'envoi ≠ ordre de réception).
      if (e.payload.seq <= lastPreviewSeq) return;
      lastPreviewSeq = e.payload.seq;
      setPreview(e.payload.open);
    }).then((fn) => {
      bag.add(fn);
      // La fenêtre peut s'ouvrir après la page : on demande l'état actuel.
      emit("overlay-preview-request").catch(() => {});
    });
    return bag.dispose;
  }, [load, applyRemote]);

  // Échap sort du mode Édition, quoi qu'il arrive. Filet de sécurité : en
  // édition la fenêtre capture toute la souris sur tous les écrans — si le
  // bouton « Terminer » se retrouve hors champ (disposition changée juste
  // après), la souris ne permettrait plus d'en sortir.
  // Échap ferme d'abord le panneau de réglages ou le menu « Ajouter », puis sort.
  // Flèches : déplacent le widget sélectionné de 1 px (Maj : 10 px).
  useEffect(() => {
    if (!editMode) {
      setPanelId(null);
      setSelected(null);
      setShowAdd(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (panelId || showAdd) {
          setPanelId(null);
          setShowAdd(false);
          return;
        }
        setEditMode(false);
        overlayApi.setEditMode(false).catch(() => {});
        return;
      }
      const dir: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const d = dir[e.key];
      // Pas pendant un réglage au clavier (curseur d'opacité, de lignes…).
      if (!d || !selected || (e.target as HTMLElement)?.tagName === "INPUT") return;
      e.preventDefault();
      const st = useOverlaysStore.getState();
      const cur = st.cfg.overlays[selected];
      if (!cur) return;
      const k = e.shiftKey ? 10 : 1;
      st.updateSettings(selected, { x: cur.x + d[0] * k, y: cur.y + d[1] * k });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editMode, panelId, showAdd, selected]);

  // Mode Édition : la fenêtre vient de reprendre tous les écrans, son origine a changé. En
  // sortie, les widgets ont pu bouger : `fitWindow` redonne leurs emplacements.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editMode === wasEditing.current) return;
    wasEditing.current = editMode;
    seenSizes.current.clear(); // mesures prises avec la barre d'édition
    coverSig.current = "";
    void readOrigin();
  }, [editMode, readOrigin]);

  // Hors édition : au chargement, à chaque réglage, puis toutes les 4 s (un widget affiché
  // pour la première fois ou qui a grandi).
  useEffect(() => {
    if (editMode || !loaded) return;
    const first = setTimeout(() => void fitWindow(), 300);
    const id = setInterval(() => void fitWindow(), 4000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [editMode, loaded, cfg, fitWindow]);

  // Surveillance de la disposition des écrans. Rien dans Tauri ne prévient
  // qu'un écran a été déplacé, débranché ou rallumé : on compare donc la liste
  // périodiquement. Au moindre changement, la fenêtre est recalée sur le
  // nouveau bureau virtuel et le sauvetage des widgets hors écran rejoué.
  useEffect(() => {
    let prev = "";
    let stop = false;
    const tick = async () => {
      try {
        // Signature basée sur la géométrie ABSOLUE des écrans (repère de
        // l'écran principal) : elle ne bouge pas quand on redimensionne la
        // fenêtre, sinon le recalage se déclencherait en boucle.
        const sig = JSON.stringify(await overlayApi.getScreens());
        if (stop || sig === prev) return;
        const first = prev === "";
        prev = sig;
        if (first) return; // premier passage : on ne fait qu'enregistrer l'état
        await overlayApi.refreshBounds();
        const next = await overlayApi.getOrigin();
        if (stop) return;
        rescuedRef.current = false;
        setOrigin(next);
      } catch {
        /* fenêtre en cours de fermeture, backend occupé : on retentera */
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 4000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  // Rattrapage : un widget dont rien (ou presque) ne tombe sur un écran actif est
  // invisible — écran débranché, éteint, ou disposition réarrangée dans Windows.
  // Il n'est alors plus récupérable à la souris puisqu'on ne peut pas l'attraper.
  // On le ramène donc à sa position par défaut, sur l'écran principal. Ne touche
  // que ceux qu'on ne peut plus attraper : un léger dépassement est gardé.
  const rescuedRef = useRef(false);
  useEffect(() => {
    if (!loaded || rescuedRef.current || origin.screens.length === 0) return;
    rescuedRef.current = true;
    const { cfg: c, updateSettings, flush } = useOverlaysStore.getState();
    let moved = false;
    for (const def of OVERLAY_DEFS) {
      const s = c.overlays[def.id];
      if (!s?.enabled) continue;
      // Position du widget dans le repère de la fenêtre (les coordonnées
      // enregistrées sont relatives à l'écran principal).
      // Widget masqué en ce moment (pas de cadre à mesurer) : largeur de référence.
      const box = frames.current.get(def.id)?.getBoundingClientRect();
      const rect: Rect = {
        x: s.x + origin.x,
        y: s.y + origin.y,
        w: box?.width || def.width * s.scale,
        h: box?.height || 40 * s.scale,
      };
      if (isOnScreen(rect, origin.screens)) continue;
      updateSettings(def.id, { x: def.defaultX, y: def.defaultY });
      moved = true;
    }
    if (moved) flush().catch(() => {});
  }, [loaded, origin]);

  /** Écrans dans le repère de la fenêtre (repli : la fenêtre entière). */
  const screensWin = useCallback(
    (): Rect[] =>
      origin.screens.length
        ? origin.screens
        : [{ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }],
    [origin.screens],
  );

  /** Aimantation d'un widget glissé (positions dans le repère du calque des widgets). */
  const snap = useCallback(
    (id: OverlayId, x: number, y: number) => {
      const el = frames.current.get(id);
      if (!el) return { x, y };
      const r = el.getBoundingClientRect();
      const others: Rect[] = [];
      frames.current.forEach((o, oid) => {
        if (oid === id) return;
        const b = o.getBoundingClientRect();
        others.push({ x: b.left, y: b.top, w: b.width, h: b.height });
      });
      const res = snapRect({ x: x + origin.x, y: y + origin.y, w: r.width, h: r.height }, others, screensWin());
      return { x: res.x - origin.x, y: res.y - origin.y };
    },
    [origin.x, origin.y, screensWin],
  );

  const registerEl = useCallback((id: OverlayId, el: HTMLDivElement | null) => {
    if (el) frames.current.set(id, el);
    else frames.current.delete(id);
  }, []);

  const removeWidget = useCallback((id: OverlayId) => {
    const st = useOverlaysStore.getState();
    st.toggleOverlay(id, false);
    void st.flush().catch(() => {});
    setPanelId((p) => (p === id ? null : p));
    setSelected((p) => (p === id ? null : p));
  }, []);

  const addWidget = useCallback((id: OverlayId) => {
    const st = useOverlaysStore.getState();
    st.toggleOverlay(id, true);
    void st.flush().catch(() => {});
    setShowAdd(false);
    setSelected(id);
  }, []);

  if (!loaded) return null;
  // Interrupteur global OFF → on ne rend rien (la fenêtre reste click-through).
  if (!cfg.masterEnabled) return null;

  const live = data ?? EMPTY_LIVE_DATA;
  const situation = overlaySituation(live);
  const pitNow = pitMoment(live);

  return (
    <OverlayLookContext.Provider value={cfg.look}>
    <div
      className={`fixed inset-0 overflow-hidden ${lookClasses(cfg.look)}`}
      onPointerDown={(e) => {
        // Clic dans le vide (mode Édition) : ferme le panneau et désélectionne.
        if (e.target === e.currentTarget) {
          setPanelId(null);
          setSelected(null);
          setShowAdd(false);
        }
      }}
    >
      {/* Mode édition : voile sombre légèrement flouté sur tout l'écran pour
          faire ressortir les overlays au premier plan + explication centrale.
          `pointer-events: none` → ne gêne ni le drag ni le bouton Valider. */}
      {editMode && (
        <>
          {/* Un voile PAR ÉCRAN, et non un seul plein cadre : au-delà d'environ
              8192 px de large, le compositeur ne peint plus la surface en entier
              (bureau de 10240 px → le voile s'arrêtait au premier écran). Repli
              plein cadre si la liste des écrans n'est pas disponible. */}
          {origin.screens.length > 0 ? (
            origin.screens.map((s, i) => (
              <div
                key={i}
                className="pointer-events-none fixed bg-black/45"
                style={{ left: s.x, top: s.y, width: s.w, height: s.h }}
              />
            ))
          ) : (
            <div className="pointer-events-none fixed inset-0 bg-black/45" />
          )}
          {/* Bloc central : explication + bouton Terminer en dessous.
              La fenêtre plein écran capture toute la souris → le bouton,
              rendu ici sur l'overlay, garantit qu'on peut quitter l'édition. */}
          {/* Centré sur l'ÉCRAN PRINCIPAL, pas sur la fenêtre : celle-ci couvre
              tous les écrans, son milieu tomberait donc entre deux moniteurs.
              Repli sur le centre de la fenêtre si l'écran n'est pas mesurable. */}
          <div
            style={{
              left: origin.w > 0 ? origin.x + origin.w / 2 : "50%",
              top: origin.h > 0 ? origin.y + origin.h / 2 : "50%",
            }}
            className="fixed z-[99999] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-4 rounded-xl border border-white/15 bg-black/70 px-8 py-6 text-center shadow-2xl backdrop-blur"
          >
            <span className="pointer-events-none text-sm font-bold uppercase tracking-[0.25em] text-emerald-400">
              {t("overlays.editHintTitle")}
            </span>
            <span className="pointer-events-none max-w-md text-sm leading-relaxed text-white/85">
              {t("overlays.editHintText")}
            </span>
            <button
              type="button"
              onClick={() => {
                setEditMode(false);
                overlayApi.setEditMode(false).catch(() => {});
              }}
              className="mt-1 inline-flex items-center gap-2 rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-black shadow-lg hover:bg-emerald-400"
            >
              <Check className="h-4 w-4" />
              {t("overlays.exitEdit")}
            </button>
            {/* Ajouter un widget sans repasser par l'app, classé par famille. */}
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold text-white/85 hover:bg-white/10"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("overlays.edit.add")}
            </button>
            {showAdd && (
              <div className="max-h-[50vh] w-[420px] overflow-y-auto text-left">
                {OVERLAY_FAMILIES.map((fam) => {
                  const items = OVERLAY_DEFS.filter((d) => d.family === fam && !cfg.overlays[d.id]?.enabled);
                  if (!items.length) return null;
                  return (
                    <div key={fam} className="mb-2">
                      <div className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/40">
                        {t(`overlays.family.${fam}`)}
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {items.map((d) => {
                          const Icon = d.icon;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => addWidget(d.id)}
                              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-white/85 hover:bg-white/10"
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: d.accent }} />
                              <span className="truncate">{t(`overlays.items.${d.id}.title`)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
      {/* Calque des widgets, ancré sur l'écran principal : leurs coordonnées
          (0,0 = coin haut-gauche de l'écran principal) restent inchangées, et un
          widget glissé sur un écran à gauche prend simplement un x négatif. */}
      <div className="absolute" style={{ left: origin.x, top: origin.y, visibility: moving ? "hidden" : undefined }}>
      {OVERLAY_DEFS.map((def) => {
        const settings = cfg.overlays[def.id];
        if (!settings?.enabled) return null;
        // Hors piste (global) / stand / type de séance : masqué en jeu, toujours visible en édition
        // et tant que la page Overlays de l'app est ouverte.
        if (!editMode && !preview && overlayHidden(settings, situation, autoHideOf(cfg))) return null;
        // Widgets d'arrêt : seulement au moment de s'arrêter (sauf « toujours affiché »).
        if (!editMode && !preview && def.pitOnly && settings.content?.always !== true && !pitNow) return null;
        const Widget = WIDGETS[def.id];
        return (
          <OverlayFrame
            key={def.id}
            id={def.id}
            settings={settings}
            editMode={editMode}
            globalOpacity={cfg.globalOpacity}
            selected={selected === def.id}
            onSelect={setSelected}
            onConfigure={(id) => {
              setSelected(id);
              setShowAdd(false);
              setPanelId((p) => (p === id ? null : id));
            }}
            onRemove={removeWidget}
            registerEl={registerEl}
            snap={snap}
          >
            {/* Isolation par widget : un widget qui plante disparaît (repli
                `null`) sans emporter les autres overlays ni geler la fenêtre. */}
            <ErrorBoundary fallback={null}>
              <Widget
                data={live}
                content={settings.content}
                rows={settings.rows}
                accent={settings.accent ?? def.accent}
                t={t}
              />
            </ErrorBoundary>
          </OverlayFrame>
        );
      })}
      </div>
      {editMode && panelId && cfg.overlays[panelId]?.enabled && (
        <OverlayEditPanel
          key={panelId}
          id={panelId}
          anchor={() => frames.current.get(panelId)?.getBoundingClientRect() ?? null}
          screens={screensWin()}
          onClose={() => setPanelId(null)}
        />
      )}
    </div>
    </OverlayLookContext.Provider>
  );
}
