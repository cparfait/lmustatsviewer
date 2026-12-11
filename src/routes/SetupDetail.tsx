import { useParams, useNavigate, useSearchParams } from "react-router";
import { useState, useEffect, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { SourceBadge } from "@/components/SourceBadge";
import { CarImage } from "@/components/CarImage";
import {
  live,
  queries,
  type RestSettingBound,
  setups as setupsApi,
  type SetupEntry,
  type SetupSessionMatch,
  type SvmFile,
  type SvmSection,
} from "@/lib/api";
import {
  Check,
  Edit3,
  Copy,
  GitCompareArrows,
  Download,
  Trash2,
  Loader2,
  Save,
  Search,
  Trophy,
  Wrench,
  X,
  Cog,
  CircleDot,
  ArrowUpDown,
  SlidersHorizontal,
  Ruler,
  StickyNote,
  FlaskConical,
  Sparkles,
  Wand2,
  Map as MapIcon,
  Share2,
  Eye,
  EyeOff,
  Gauge,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn, formatTime, formatDateTime } from "@/lib/utils";
import { usePageState } from "@/lib/usePageState";
import { basicGarage, classifyParam, garageCarOf, groupByGarage, type GarageRow } from "@/lib/setupParams";
import { GarageTable } from "@/components/GarageTable";
import { GarageCarTop } from "@/components/GarageCarTop";
import { inertParams } from "@/lib/setupAudit";
import { fresh } from "@/lib/lmuRest";
import { SetupAssistantPanel } from "@/components/SetupAssistantPanel";
import { SetupAuditPanel } from "@/components/SetupAuditPanel";
import { SetupProfilesPanel } from "@/components/SetupProfilesPanel";
import { SetupPlatesPanel } from "@/components/SetupPlatesPanel";
import { SetupSharePanel } from "@/components/SetupSharePanel";
import { SetupSessionsUsed } from "@/components/SetupSessionsUsed";
import { LoadSetupInGameButton } from "@/components/LoadSetupInGameButton";
import { SessionSetupSlots } from "@/components/SessionSetupSlots";
import { displayOf, indexOf, isFixedParam } from "@/lib/setupView";
import { editedPatches } from "@/lib/setupAssistant";
import { baseName, freeName } from "@/lib/setupVersion";
import { learnableEntries, learnForCar, paramId, resolveIndex, svmOfEntry, type NotchTable } from "@/lib/setupNotches";
import { FLAG_SETUP_AUDIT, FLAG_SETUP_PLATES, FLAG_SETUP_PROFILES, FLAG_SETUP_SHARING, useConfigFlag } from "@/lib/configFlag";
import { confirmDialog, toastError, toastSuccess } from "@/stores/dialogs";
import { Modal } from "@/components/ui/modal";

// ── Onglets de l'éditeur (regroupement logique des sections SVM) ─────────────

type TabId =
  | "basic"
  | "drivetrain"
  | "wheels"
  | "suspension"
  | "dampers"
  | "chassis"
  | "assistant"
  | "audit"
  | "profiles"
  | "plates"
  | "share"
  | "meta";

const TABS: { id: TabId; icon: typeof Cog; labelKey: string }[] = [
  { id: "basic", icon: Gauge, labelKey: "setupDetail.tabBasic" },
  { id: "drivetrain", icon: Cog, labelKey: "setupDetail.tabDrivetrain" },
  { id: "wheels", icon: CircleDot, labelKey: "setupDetail.tabWheels" },
  { id: "suspension", icon: ArrowUpDown, labelKey: "setupDetail.tabSuspension" },
  { id: "dampers", icon: SlidersHorizontal, labelKey: "setupDetail.tabDampers" },
  { id: "chassis", icon: Ruler, labelKey: "setupDetail.tabChassis" },
  { id: "assistant", icon: FlaskConical, labelKey: "setupDetail.tabAssistant" },
  { id: "audit", icon: Sparkles, labelKey: "lab.audit.tab" },
  { id: "profiles", icon: Wand2, labelKey: "lab.profiles.tab" },
  { id: "plates", icon: MapIcon, labelKey: "lab.plates.tab" },
  { id: "share", icon: Share2, labelKey: "lab.share.tab" },
  { id: "meta", icon: StickyNote, labelKey: "setupDetail.tabMeta" },
];

/** Onglets qui ne listent pas des paramètres du fichier. */
const PANEL_TABS: TabId[] = ["meta", "assistant", "audit", "profiles", "plates", "share"];

/**
 * Index suivant d'un réglage (jamais sous 0). Un réglage resté « par défaut »
 * n'a pas d'index dans le fichier : on part de celui que retrouve la table des
 * crans (`start`) ; sans lui, `null` — partir de 0 aurait écrit une autre
 * valeur que celle affichée (un aileron à 7° posé au premier cran).
 */
function bump(value: string, delta: number, start: number | null): string | null {
  const v = value.trim();
  const num = v === "" ? start : Number(v);
  if (num == null || Number.isNaN(num)) return null;
  return String(Math.max(0, Math.round(num) + delta));
}

/** Retire les guillemets entourant une valeur de note. */
const unquote = (v: string) => v.replace(/^"(.*)"$/s, "$1");

type SvmParam = SvmSection["params"][number];
/** Rubrique affichée : clé, titre et lignes rangées comme au garage. */
type GarageBlock = { key: string; label: string; rows: GarageRow<SvmParam>[] };

/**
 * Onglet « Basique » comme l'écran du jeu : la voiture vue de dessus avec la
 * gomme et la pression de chaque pneu à sa roue ; carburant, électronique et
 * aileron à côté.
 */
function BasicScreen({
  groups,
  table,
  cell,
}: {
  groups: GarageBlock[];
  table: (g: GarageBlock) => ReactNode;
  cell: (r: GarageRow<SvmParam>) => ReactNode;
}) {
  const tyres = groups.filter((g) => g.key === "tyresFront" || g.key === "tyresRear");
  const others = groups.filter((g) => !tyres.includes(g));
  const at = (axle: "tyresFront" | "tyresRear", pos: "left" | "right") => {
    const rows = groups.find((g) => g.key === axle)?.rows.filter((r) => r.info.pos === pos) ?? [];
    if (!rows.length) return undefined;
    return rows.map((r) => (
      <div key={r.key} className="flex flex-col leading-tight">
        <span className="text-micro uppercase tracking-wider text-muted-foreground">{r.info.base}</span>
        {cell(r)}
      </div>
    ));
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2 content-start">
      {tyres.length > 0 ? (
        <GarageCarTop fl={at("tyresFront", "left")} fr={at("tyresFront", "right")} rl={at("tyresRear", "left")} rr={at("tyresRear", "right")} />
      ) : null}
      <div className="flex flex-col gap-6">{others.map(table)}</div>
    </div>
  );
}

export function SetupDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  // `?edit=1` après une création → on entre directement en mode édition
  // (UX V1 : la modale « Nouveau setup » servait déjà d'éditeur). Le param
  // est consommé une fois puis retiré de l'URL pour qu'un F5 ne ré-entre pas
  // en édition après que l'utilisateur ait cliqué sur Annuler.
  const [searchParams, setSearchParams] = useSearchParams();
  const autoEditRequested = searchParams.get("edit") === "1";

  const [entry, setEntry] = useState<SetupEntry | null>(null);
  const [svm, setSvm] = useState<SvmFile | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<TabId>("basic");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SvmSection[]>([]);
  const [saving, setSaving] = useState(false);
  // Confirmation visuelle transitoire après une sauvegarde réussie.
  const [savedFlash, setSavedFlash] = useState(false);
  // Réglages figés sur la voiture (« N/A », « Fixed »…) : repliés par défaut.
  const [showFixed, setShowFixed] = usePageState("setupDetail.showFixed", false);
  // Table des crans de la voiture (index des réglages restés « par défaut »).
  const [table, setTable] = useState<NotchTable | undefined>(undefined);
  // Bornes du garage du jeu : même lecture que l'audit et les profils, pour que
  // « réglage sans effet » et les crans soient calculés partout pareil.
  const [bounds, setBounds] = useState<RestSettingBound[] | null>(null);
  const auditOn = useConfigFlag(FLAG_SETUP_AUDIT);
  const profilesOn = useConfigFlag(FLAG_SETUP_PROFILES);
  const platesOn = useConfigFlag(FLAG_SETUP_PLATES);
  const shareOn = useConfigFlag(FLAG_SETUP_SHARING);
  const visibleTabs = TABS.filter(
    (tab) =>
      (tab.id !== "audit" || auditOn) &&
      (tab.id !== "profiles" || profilesOn) &&
      (tab.id !== "plates" || platesOn) &&
      (tab.id !== "share" || shareOn),
  );

  useEffect(() => {
    if (!svm || !entry) return;
    let alive = true;
    void (async () => {
      const others = await setupsApi.entries(entry.car).catch(() => []);
      const b = await live.garageBounds().then(fresh).catch(() => null);
      const tb = await learnForCar(svm, learnableEntries(others).map(svmOfEntry), b, entry.source !== "app").catch(() => undefined);
      if (!alive) return;
      setBounds(b);
      setTable(tb);
    })();
    return () => {
      alive = false;
    };
  }, [svm, entry]);

  // Un onglet optionnel coupé dans la Configuration : retour au premier onglet.
  useEffect(() => {
    if (!visibleTabs.some((x) => x.id === activeTab)) setActiveTab("basic");
  }, [visibleTabs, activeTab]);

  useEffect(() => {
    if (!id) return;
    loadSetup(Number(id));
  }, [id]);

  // Une fois le svm chargé : si la création a demandé `?edit=1`, on passe
  // automatiquement en édition et on nettoie le param de l'URL.
  // Exception : les setups venant du jeu sont en lecture seule — on ignore
  // alors le param `edit=1`, le bouton « Éditer » est de toute façon désactivé.
  useEffect(() => {
    if (!svm || !autoEditRequested) return;
    if (entry?.source === "game") {
      const next = new URLSearchParams(searchParams);
      next.delete("edit");
      setSearchParams(next, { replace: true });
      return;
    }
    setDraft(structuredClone(svm.sections));
    setEditing(true);
    const next = new URLSearchParams(searchParams);
    next.delete("edit");
    setSearchParams(next, { replace: true });
  }, [svm, autoEditRequested, entry, searchParams, setSearchParams]);

  async function loadSetup(setupId: number) {
    setLoading(true);
    setEditing(false);
    try {
      const e = await setupsApi.get(setupId);
      setEntry(e);
      setSvm(await setupsApi.getContent(setupId));
    } catch {
      setEntry(null);
      setSvm(null);
    } finally {
      setLoading(false);
    }
  }

  function startEdit() {
    if (!svm) return;
    setDraft(structuredClone(svm.sections));
    setEditing(true);
  }

  function setParamValue(section: string, key: string, value: string) {
    setDraft((prev) =>
      prev.map((s) =>
        s.name !== section
          ? s
          : {
              ...s,
              params: s.params.map((p) =>
                p.key === key ? { ...p, value } : p
              ),
            }
      )
    );
  }

  async function handleSave() {
    if (!entry) return;
    setSaving(true);
    try {
      // Les notes passent par `set_setup_notes`, jamais par les réglages : une note
      // sur plusieurs lignes serait refusée par l'écriture des sections (caractère
      // de contrôle) et ferait échouer TOUTE la sauvegarde.
      const notesDraft = notesParam
        ? draft.find((s) => s.name === generalSection?.name)?.params.find((p) => p.key === notesParam.key)?.value
        : undefined;
      const patches = editedPatches(svm?.sections ?? [], draft)
        .map((s) =>
          s.name === generalSection?.name
            ? { ...s, params: s.params.filter((p) => p.key !== notesParam?.key) }
            : s,
        )
        .filter((s) => s.params.length > 0);
      if (patches.length) await setupsApi.update({ id: entry.id, sections: patches });
      if (notesDraft !== undefined) await setupsApi.setNotes(entry.id, unquote(notesDraft));
      await loadSetup(entry.id);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2500);
    } catch (e) {
      toastError(`${t("setupDetail.errSave")} : ${e}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleTypeChange(newType: string) {
    if (!entry) return;
    try {
      await setupsApi.setType(entry.id, newType);
      setEntry({ ...entry, setup_type: newType });
    } catch (e) {
      toastError(`${t("setupDetail.errGeneric")} : ${e}`);
    }
  }

  async function handleDuplicate() {
    if (!entry) return;
    try {
      // Nom libre (« … copie », puis « … copie V2 ») : un nom fixe faisait échouer
      // le deuxième clic (« existe déjà »), contrairement aux autres écrans.
      const taken = (await setupsApi.entries(entry.car).catch(() => [])).map((s) => s.name);
      const dup = await setupsApi.duplicate(entry.id, freeName(`${baseName(entry)} copie`, taken));
      navigate(`/setups/${dup.id}`);
    } catch (e) {
      toastError(`${t("setupDetail.errDuplicate")} : ${e}`);
    }
  }

  async function handleDelete() {
    if (!entry) return;
    const ok = await confirmDialog({
      message: t("setups.confirmDelete"),
      destructive: true,
      confirmLabel: t("setups.delete"),
    });
    if (!ok) return;
    try {
      await setupsApi.remove(entry.id, true);
      navigate("/setups");
    } catch (e) {
      toastError(`${t("setupDetail.errDelete")} : ${e}`);
    }
  }

  async function handleExport() {
    if (!entry) return;
    try {
      // Destination choisie par l'utilisateur : sans cela le nom du setup était
      // pris pour un chemin et le fichier finissait dans le dossier courant du
      // processus (invisible pour l'utilisateur, voire refusé en écriture).
      const dest = await queries.pickSavePath(entry.name, "Setup LMU", ["svm"]);
      if (!dest) return; // export annulé
      await setupsApi.export(entry.id, dest);
      toastSuccess(t("setupDetail.exported"));
    } catch (e) {
      toastError(`${t("setupDetail.errExport")} : ${e}`);
    }
  }

  // Mémoïsé pour une référence stable (dépendance des useMemo ci-dessous).
  const sections = useMemo(
    () => (editing ? draft : (svm?.sections ?? [])),
    [editing, draft, svm]
  );

  // Voiture du setup : NASCAR (Ackermann) ou hybride (recharge) changent l'écran du garage.
  const garageCar = useMemo(() => garageCarOf(svm?.header, entry?.car), [svm, entry]);

  // Réglages de l'onglet actif, rangés par rubrique comme au garage ; les
  // réglages figés sont repliés sauf demande (compteur `hiddenFixed`).
  const { tabGroups, hiddenFixed } = useMemo(() => {
    if (PANEL_TABS.includes(activeTab)) return { tabGroups: [], hiddenFixed: 0 };
    let hidden = 0;
    const visible = sections.map((s) => ({
      name: s.name,
      params: s.params.filter((p) => {
        if (activeTab !== "basic" && classifyParam(s.name, p.key) !== activeTab) return false;
        if (!showFixed && isFixedParam(p)) {
          hidden++;
          return false;
        }
        return true;
      }),
    }));
    const blocks = groupByGarage(visible, (p) => p.key, undefined, garageCar);
    // « Basique » : le résumé du jeu (carburant, pneus, électronique, aileron).
    const groups: GarageBlock[] =
      activeTab === "basic"
        ? basicGarage(blocks, garageCar).map((b) => ({ key: b.id, label: t(`setupDetail.basic.${b.id}`), rows: b.rows }))
        : (blocks.find((b) => b.tab === activeTab)?.groups ?? []).map((g) => ({ key: g.group, label: g.label, rows: g.rows }));
    return { tabGroups: groups, hiddenFixed: hidden };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- i18n.language : libellés du garage à recalculer au changement de langue
  }, [sections, activeTab, showFixed, i18n.language, garageCar]);

  // Réglages réglables par onglet (pastille du menu de gauche).
  const tabCounts = useMemo(() => {
    const c: Partial<Record<TabId, number>> = {};
    for (const s of sections)
      for (const p of s.params) {
        if (isFixedParam(p)) continue;
        const tab = classifyParam(s.name, p.key);
        c[tab] = (c[tab] ?? 0) + 1;
      }
    return c;
  }, [sections]);

  // Lignes du fichier sans effet sur cette voiture (pièce absente, cran unique…) : grisées.
  const inert = useMemo(() => (svm ? inertParams(svm, bounds, table) : new Set<string>()), [svm, bounds, table]);

  /** Index courant d'un réglage ; pour un réglage « par défaut », celui de la table des crans. */
  const currentIndex = (section: string, p: SvmSection["params"][number]): number | null =>
    indexOf(p) ?? resolveIndex(table?.[paramId(section, p.key)], displayOf(p));

  /** Ce que le garage affichera pour cet index, s'il est connu. */
  const displayAt = (section: string, key: string, index: number | null): string | null =>
    index == null ? null : (table?.[paramId(section, key)]?.displays[String(index)] ?? null);

  /** Valeur d'origine (fichier chargé) d'un paramètre, pour signaler les modifications. */
  const original = (section: string, key: string) =>
    svm?.sections.find((x) => x.name === section)?.params.find((x) => x.key === key) ?? null;

  // Paramètre « Notes » de la section [GENERAL].
  const generalSection = sections.find(
    (s) => s.name.toUpperCase() === "GENERAL"
  );
  const notesParam = generalSection?.params.find(
    (p) => p.key.toLowerCase() === "notes"
  );

  /** Case d'une valeur du garage : valeur, cran au survol, flèches ‹ › en édition. */
  const garageCell = ({ section: sectionName, item: p, info }: GarageRow<SvmSection["params"][number]>) => {
    const fixed = isFixedParam(p);
    const idx = currentIndex(sectionName, p);
    const orig = original(sectionName, p.key);
    const changed = editing && orig != null && orig.value !== p.value;
    // En édition, un index changé n'a plus le texte d'origine : on
    // montre celui que la table des crans connaît pour le nouvel index.
    const shown = changed ? displayAt(sectionName, p.key, indexOf(p)) : displayOf(p);
    // Cran écrit dans le fichier : au survol, comme une info de second plan.
    const notch = fixed
      ? undefined
      : indexOf(p) != null
        ? t("setupDetail.notch", { n: indexOf(p) })
        : idx != null
          ? t("setupDetail.defaultNotch", { n: idx })
          : t("setupDetail.defaultValue");
    const arrow = (delta: number) => (
      <button
        type="button"
        className="h-6 w-5 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent/60 disabled:opacity-30 disabled:hover:bg-transparent"
        title={idx == null ? t("setupDetail.unknownIndex") : undefined}
        aria-label={`${info.fullLabel} ${delta < 0 ? "−" : "+"}`}
        disabled={idx == null}
        onClick={() => {
          const v = bump(p.value, delta, idx);
          if (v != null) setParamValue(sectionName, p.key, v);
        }}
      >
        {delta < 0 ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>
    );
    const canEdit = editing && !fixed;
    return (
      <div
        className={cn("flex items-center gap-1 px-1", fixed && "opacity-60")}
        title={[notch, `[${sectionName}] ${p.key}`].filter(Boolean).join(" · ")}
      >
        <span className="text-sm font-semibold tabular-nums whitespace-nowrap">
          {shown ?? (changed ? t("setupDetail.newValueUnknown") : "—")}
        </span>
        {canEdit && idx == null && (
          // Cran inconnu : seule la saisie directe reste possible.
          <input
            value={p.value}
            onChange={(e) => setParamValue(sectionName, p.key, e.target.value)}
            aria-label={info.fullLabel}
            className="w-12 rounded border border-input bg-background px-1 py-0.5 font-mono text-xs text-right focus:outline-none focus:ring-1 focus:ring-ring"
          />
        )}
        {canEdit && (
          <span className="flex items-center">
            {arrow(-1)}
            {arrow(1)}
          </span>
        )}
      </div>
    );
  };

  /** Rubrique du garage (tableau gauche / 3e ressort / droite). */
  const garageTable = (group: GarageBlock) => (
    <GarageTable
      key={group.key}
      title={group.label}
      rows={group.rows}
      inert={(r) => inert.has(paramId(r.section, r.key))}
      changed={(r) => {
        const orig = original(r.section, r.key);
        return editing && orig != null && orig.value !== r.item.value;
      }}
      cell={garageCell}
    />
  );

  // Fermeture de la modale : retour à la liste des setups. `navigate(-1)`
  // peut sortir de l'app si l'utilisateur a deep-linké, donc on cible la
  // route /setups explicitement.
  const closeModal = () => navigate("/setups");

  if (loading) {
    return (
      <ModalShell label={t("setups.title")} onClose={closeModal}>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </ModalShell>
    );
  }

  if (!entry || !svm) {
    return (
      <ModalShell label={t("setupDetail.notFound")} onClose={closeModal}>
        <div className="p-8 flex flex-col items-center gap-3">
          <p className="text-muted-foreground">{t("setupDetail.notFound")}</p>
          <Button variant="outline" size="sm" onClick={closeModal}>
            {t("setupDetail.backToSetups")}
          </Button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell label={entry.name.replace(/\.svm$/i, "")} onClose={closeModal} compact>
      {/* En-tête — icône + titre + sous-titre + bouton fermer (style V1) */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-border bg-background/60 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-md border border-border flex items-center justify-center bg-primary/10 shrink-0">
            <Wrench className="h-3.5 w-3.5 text-primary" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-tight flex items-center gap-2 flex-wrap leading-tight">
              <span className="truncate">
                {t("setupDetail.modalTitle")} — {entry.car}
              </span>
              <SourceBadge source={entry.source} />
            </h2>
            <p className="text-micro text-muted-foreground">
              {t("setupDetail.modalSubtitle")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <CarImage
            carName={entry.car}
            className="hidden sm:block h-8 w-auto max-w-[140px] object-contain opacity-80 [mask-image:linear-gradient(to_right,transparent,black_25%)]"
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={closeModal}
            title={t("config.cancel")}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Meta bar — Nom (lecture seule) / Type (select) / Circuit (lecture seule) */}
      <div className="px-5 py-3 border-b border-border bg-muted/30 grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
        <div>
          <div className="block text-micro font-bold tracking-[0.15em] uppercase text-muted-foreground mb-1">
            {t("setupDetail.nameLabel")}
          </div>
          <div className="h-9 px-3 flex items-center rounded-md border border-input bg-background/50 font-mono text-sm truncate">
            {entry.name.replace(/\.svm$/i, "")}
          </div>
        </div>
        <div>
          <div className="block text-micro font-bold tracking-[0.15em] uppercase text-muted-foreground mb-1">
            {t("setupDetail.type")}
          </div>
          <Select
            value={entry.setup_type}
            onValueChange={handleTypeChange}
            ariaLabel={t("setupDetail.type")}
            className="w-full px-3"
            options={[
              { value: "Course", label: t("setupDetail.typeRace") },
              { value: "Qualif", label: t("setupDetail.typeQualif") },
              { value: "Autres", label: t("setupDetail.typeOther") },
            ]}
          />
        </div>
        <div>
          <div className="block text-micro font-bold tracking-[0.15em] uppercase text-muted-foreground mb-1">
            {t("setups.circuit")}
          </div>
          <div className="h-9 px-3 flex items-center rounded-md border border-input bg-background/50 text-sm truncate">
            {entry.circuit}
          </div>
        </div>
      </div>

      {/* Hint « lecture seule » pour les setups jeu */}
      {entry.source === "game" && (
        <p className="px-5 py-1.5 text-mini text-primary italic bg-primary/5 border-b border-border/60 shrink-0">
          {t("setupDetail.gameReadOnlyHint")}
        </p>
      )}

      {/* Body : sidebar onglets + panneau (flex-1, overflow contrôlé) */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        <nav className="w-60 shrink-0 border-r border-border/60 p-2 flex flex-col gap-0.5 overflow-y-auto bg-background/40">
            {/* « Partager » : bouton de la barre du bas, pas d'onglet dans cette colonne. */}
            {visibleTabs.filter((tab) => tab.id !== "share").map((tab) => {
              const Icon = tab.icon;
              const n = tabCounts[tab.id];
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2.5 rounded-md text-sm whitespace-nowrap transition-colors text-left",
                    activeTab === tab.id
                      ? "bg-primary/10 text-primary font-medium"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1 truncate">{t(tab.labelKey)}</span>
                  {!PANEL_TABS.includes(tab.id) && n != null && (
                    <span className="text-micro tabular-nums text-muted-foreground">{n}</span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Panneau — padding réduit V1 + scroll vertical interne (le body
              parent est `overflow-hidden` pour épingler header/footer). */}
          <div className="flex-1 p-4 min-w-0 overflow-y-auto">
            {activeTab === "assistant" ? (
              <SetupAssistantPanel
                entry={entry}
                svm={svm}
                notes={notesParam ? unquote(notesParam.value) : null}
                onNotes={() => loadSetup(entry.id)}
              />
            ) : activeTab === "audit" ? (
              <SetupAuditPanel
                key={entry.id}
                entry={entry}
                svm={svm}
                notes={notesParam ? unquote(notesParam.value) : null}
                onChanged={() => loadSetup(entry.id)}
              />
            ) : activeTab === "profiles" ? (
              <SetupProfilesPanel entry={entry} svm={svm} notes={notesParam ? unquote(notesParam.value) : null} />
            ) : activeTab === "plates" ? (
              <SetupPlatesPanel svm={svm} />
            ) : activeTab === "share" ? (
              <SetupSharePanel entry={entry} svm={svm} />
            ) : activeTab === "meta" ? (
              <MetaPanel
                entry={entry}
                notesValue={notesParam ? unquote(notesParam.value) : null}
                editing={editing}
                onNotesChange={(v) =>
                  notesParam &&
                  setParamValue(generalSection!.name, notesParam.key, `"${v}"`)
                }
                onLinkChanged={() => loadSetup(entry.id)}
              />
            ) : (
              <div className="flex flex-col gap-4">
                {/* Bandeau : valeur du garage d'abord ; réglages figés repliables. */}
                <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span>{t("setupDetail.valueHint")}</span>
                  {(hiddenFixed > 0 || showFixed) && (
                    <button
                      type="button"
                      onClick={() => setShowFixed(!showFixed)}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-accent/50 shrink-0"
                    >
                      {showFixed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {showFixed ? t("setupDetail.hideFixed") : t("setupDetail.showFixed", { count: hiddenFixed })}
                    </button>
                  )}
                </div>
                {tabGroups.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">
                    {t("setupDetail.noParams")}
                  </p>
                ) : (
                  <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_14rem]">
                    {activeTab === "basic" ? (
                      <BasicScreen groups={tabGroups} table={garageTable} cell={garageCell} />
                    ) : (
                      // Rubriques côte à côte quand elles n'ont pas de colonnes, comme au garage.
                      <div className={cn("grid gap-x-8 gap-y-6 content-start", (activeTab === "drivetrain" || activeTab === "chassis") && "lg:grid-cols-2")}>
                        {tabGroups.map(garageTable)}
                      </div>
                    )}
                    <aside className="hidden xl:block">
                      <div className="sticky top-0 rounded-lg border border-border/60 bg-background/40 p-3">
                        <h3 className="font-garage text-xl uppercase leading-none mb-2">
                          {t(TABS.find((x) => x.id === activeTab)?.labelKey ?? "")}
                        </h3>
                        <p className="text-xs leading-relaxed text-muted-foreground">{t(`setupDetail.help.${activeTab}`)}</p>
                      </div>
                    </aside>
                  </div>
                )}
              </div>
            )}
        </div>
      </div>

      {/* Footer : actions secondaires (Dupliquer/Exporter/Comparer/Supprimer)
          à gauche, sauvegarde/édition à droite — style V1. */}
      <div className="flex items-center justify-between px-5 py-3 border-t border-border bg-background/60 shrink-0 gap-3 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-8 text-xs"
            onClick={handleDuplicate}
          >
            <Copy className="h-3.5 w-3.5" /> {t("setupDetail.duplicate")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-8 text-xs"
            onClick={handleExport}
          >
            <Download className="h-3.5 w-3.5" /> {t("setupDetail.export")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-8 text-xs"
            onClick={() => navigate("/setups/compare")}
          >
            <GitCompareArrows className="h-3.5 w-3.5" />{" "}
            {t("setupDetail.compare")}
          </Button>
          {shareOn && (
            <Button
              variant="outline"
              size="sm"
              className={cn("gap-1.5 h-8 text-xs", activeTab === "share" && "border-primary bg-primary/10 text-primary")}
              onClick={() => setActiveTab("share")}
            >
              <Share2 className="h-3.5 w-3.5" /> {t("lab.share.tab")}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={handleDelete}
            title={t("setups.delete")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          {savedFlash && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500">
              <Check className="h-3.5 w-3.5" /> {t("setupDetail.saved")}
            </span>
          )}
          {editing ? (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                {t("config.cancel")}
              </Button>
              <Button
                size="sm"
                className="gap-1.5 h-8 text-xs"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {t("setupDetail.save")}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              className="gap-1.5 h-8 text-xs"
              onClick={startEdit}
              disabled={entry.source === "game"}
              title={
                entry.source === "game"
                  ? t("setupDetail.gameReadOnlyHint")
                  : undefined
              }
            >
              <Edit3 className="h-3.5 w-3.5" /> {t("setupDetail.edit")}
            </Button>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

/**
 * Wrapper de la modale d'édition de setup : overlay sombre + carte centrée
 * (jusqu’à 90rem de large, 92vh de haut). Clic backdrop / Échap → `onClose`.
 */
function ModalShell({
  children,
  label,
  onClose,
  compact,
}: {
  children: React.ReactNode;
  /** Nom annoncé par les lecteurs d'écran. */
  label: string;
  onClose: () => void;
  /** Mode plein avec sidebar/footer : 4xl + 92vh. Sinon dialogue minimal. */
  compact?: boolean;
}) {
  return (
    <Modal label={label} onClose={onClose} className="p-4">
      <div
        className={cn(
          "w-full bg-card border border-border rounded-xl shadow-2xl overflow-hidden flex flex-col",
          compact ? "max-w-[min(96vw,90rem)] h-[92vh]" : "max-w-md"
        )}
      >
        {children}
      </div>
    </Modal>
  );
}

// ── Onglet « Temps & Notes » ─────────────────────────────────────────────────

function MetaPanel({
  entry,
  notesValue,
  editing,
  onNotesChange,
  onLinkChanged,
}: {
  entry: SetupEntry;
  notesValue: string | null;
  editing: boolean;
  onNotesChange: (v: string) => void;
  /** Appelé après une modif du lien session (set/unset) → reload côté parent. */
  onLinkChanged: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      {/* Notes : éditables indépendamment du mode édition du `.svm` (même pour
          les setups venant du jeu — c'est de l'annotation utilisateur, pas
          du réglage technique). Quand le `.svm` global est en cours d'édition,
          on déléguue à onNotesChange (sauvegarde groupée). Sinon, édition
          inline avec save direct via `set_setup_notes`. */}
      {editing ? (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-primary mb-2">
            {t("setupDetail.notes")}
          </h3>
          {notesValue != null ? (
            <textarea
              value={notesValue}
              onChange={(e) => onNotesChange(e.target.value)}
              rows={5}
              placeholder={t("setupDetail.notesPlaceholder")}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring"
            />
          ) : (
            <p className="text-xs text-muted-foreground italic">
              {t("setupDetail.noNotesField")}
            </p>
          )}
        </div>
      ) : (
        <NotesInlineEditor
          entry={entry}
          notesValue={notesValue}
          onSaved={onLinkChanged /* reload entry */}
        />
      )}

      {/* Lien vers une session de référence (best lap) — V1 */}
      <LinkedSessionSection entry={entry} onChanged={onLinkChanged} />

      {/* Sessions roulées avec ce setup (setup chargé reconnu en piste) */}
      <SetupSessionsUsed setupId={entry.id} linkedSessionId={entry.linked_session_id} />

      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-primary mb-2">
          {t("setupDetail.fileInfo")}
        </h3>
        <div className="text-sm space-y-1.5">
          <InfoLine label={t("setupDetail.type")}>
            <Badge variant="outline">{entry.setup_type}</Badge>
          </InfoLine>
          <InfoLine label={t("setups.sourceLabel")}>
            <SourceBadge source={entry.source} />
          </InfoLine>
          <InfoLine label={t("setupDetail.modified")}>
            {entry.updated_at}
          </InfoLine>
          <InfoLine label={t("setupDetail.fileLabel")}>
            <span className="font-mono text-xs break-all">
              {entry.svm_path}
            </span>
          </InfoLine>
          {entry.svm_path && (
            <div className="pt-1">
              <LoadSetupInGameButton svmPath={entry.svm_path} />
              <SessionSetupSlots svmPath={entry.svm_path} car={entry.car} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Édition inline des notes, indépendante du flag `editing` du `.svm`.
 * Permet d'annoter même un setup venu du jeu ou importé (annotation
 * utilisateur, sans rapport avec les valeurs techniques du fichier).
 * Sauvegarde via `set_setup_notes` (commande dédiée qui contourne le
 * check `source = "game"`).
 */
function NotesInlineEditor({
  entry,
  notesValue,
  onSaved,
}: {
  entry: SetupEntry;
  notesValue: string | null;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const display = notesValue ?? "";

  function startEdit() {
    setDraft(display);
    setEditing(true);
    setError(null);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await setupsApi.setNotes(entry.id, draft);
      setEditing(false);
      onSaved();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    setEditing(false);
    setDraft("");
    setError(null);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
          {t("setupDetail.notes")}
        </h3>
        {!editing && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 text-xs"
            onClick={startEdit}
          >
            <Edit3 className="h-3 w-3" /> {t("setupDetail.editNotes")}
          </Button>
        )}
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={5}
            placeholder={t("setupDetail.notesPlaceholder")}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring"
            autoFocus
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCancel}
              disabled={saving}
            >
              <X className="h-3.5 w-3.5 mr-1" /> {t("config.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
              ) : (
                <Save className="h-3.5 w-3.5 mr-1" />
              )}
              {t("setupDetail.save")}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm whitespace-pre-wrap">
          {display.trim() !== "" ? (
            display
          ) : (
            <span className="text-muted-foreground italic">
              {t("setupDetail.noNotes")}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/**
 * Section « Meilleur tour lié » de l'éditeur de setup (équivalent V1
 * `best_lap_session_id` du modale). Permet de :
 *  - voir la session actuellement liée (track + chrono + date) si elle existe.
 *  - chercher des sessions candidates pour le combo voiture du setup.
 *  - lier ou délier en un clic.
 */
function LinkedSessionSection({
  entry,
  onChanged,
}: {
  entry: SetupEntry;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [results, setResults] = useState<SetupSessionMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Filtre circuit : coché par défaut (proposer uniquement le combo
  // voiture+circuit du setup, qui est le cas normal). Si le matching échoue
  // (nom de dossier ≠ nom XML, ex. anciennes versions du jeu), décocher pour
  // voir toutes les sessions de la voiture.
  const [filterByCircuit, setFilterByCircuit] = usePageState("setupDetail.filterByCircuit", true);
  // Mode comparaison : décoché par défaut → 1 seul meilleur tour par circuit.
  // Coché : toutes les sessions (chaque tentative avec un setup différent),
  // utile pour comparer les chronos sur un même circuit.
  const [compareAll, setCompareAll] = usePageState("setupDetail.compareAll", false);
  // Détail de la session liée — chargé directement par ID (lookup backend)
  // dès que `entry.linked_session_id` change. Évite le mode dégradé qui ne
  // montrait que l'ID brut tant que la recherche n'avait pas tourné.
  const [directLinkedSummary, setDirectLinkedSummary] =
    useState<SetupSessionMatch | null>(null);

  useEffect(() => {
    if (!entry.linked_session_id) {
      setDirectLinkedSummary(null);
      return;
    }
    setupsApi
      .getSessionSummary(entry.linked_session_id)
      .then((s) => setDirectLinkedSummary(s))
      .catch(() => setDirectLinkedSummary(null));
  }, [entry.linked_session_id]);

  // On préfère le lookup direct, mais on retombe sur le résultat de recherche
  // si jamais le direct échoue (session purgée par exemple → toujours null).
  const linkedSummary =
    directLinkedSummary ??
    (entry.linked_session_id
      ? results.find((r) => r.session_id === entry.linked_session_id) ?? null
      : null);

  async function runSearch(withCircuit: boolean, allSessions: boolean) {
    setSearching(true);
    setError(null);
    try {
      const circuit = withCircuit ? entry.circuit : null;
      const rows = await setupsApi.searchSessionsForSetup(
        entry.car,
        circuit,
        !allSessions, // bestOnly = !compareAll
      );
      setResults(rows);
      setSearchOpen(true);
    } catch (e) {
      setError(String(e));
    } finally {
      setSearching(false);
    }
  }

  async function handleSearch() {
    await runSearch(filterByCircuit, compareAll);
  }

  // Toggle live : si la liste est ouverte, on relance la recherche
  // immédiatement avec le nouveau filtre.
  async function handleToggleCircuit() {
    const next = !filterByCircuit;
    setFilterByCircuit(next);
    if (searchOpen) {
      await runSearch(next, compareAll);
    }
  }

  async function handleToggleCompareAll() {
    const next = !compareAll;
    setCompareAll(next);
    if (searchOpen) {
      await runSearch(filterByCircuit, next);
    }
  }

  async function handleLink(sessionId: number | null) {
    setError(null);
    try {
      await setupsApi.setLinkedSession(entry.id, sessionId);
      setSearchOpen(false);
      onChanged();
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2 gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
          {t("setupDetail.linkedSession")}
        </h3>
        <div className="flex items-center gap-3 flex-wrap">
          <label
            className="flex items-center gap-1.5 text-mini text-muted-foreground cursor-pointer select-none"
            title={t("setupDetail.filterByCircuitTip")}
          >
            <input
              type="checkbox"
              checked={filterByCircuit}
              onChange={handleToggleCircuit}
              className="h-3 w-3 cursor-pointer accent-primary"
            />
            {t("setupDetail.filterByCircuit")}
          </label>
          <label
            className="flex items-center gap-1.5 text-mini text-muted-foreground cursor-pointer select-none"
            title={t("setupDetail.compareAllTip")}
          >
            <input
              type="checkbox"
              checked={compareAll}
              onChange={handleToggleCompareAll}
              className="h-3 w-3 cursor-pointer accent-primary"
            />
            {t("setupDetail.compareAll")}
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 text-xs"
            onClick={handleSearch}
            disabled={searching}
          >
            {searching ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Search className="h-3 w-3" />
            )}
            {t("setupDetail.searchSession")}
          </Button>
        </div>
      </div>

      {/* Affichage de la session liée actuellement (si déjà cherchée et trouvée). */}
      {entry.linked_session_id == null ? (
        <p className="text-xs italic text-muted-foreground">
          {t("setupDetail.noLinkedSession")}
        </p>
      ) : linkedSummary ? (
        <div className="rounded-md border border-primary/40 bg-primary/5 px-3 py-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <Trophy className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 text-xs">
                {/* Ligne 1 : circuit + tracé */}
                <p className="font-semibold truncate">
                  {linkedSummary.track}
                  {linkedSummary.track_course &&
                    linkedSummary.track_course !== linkedSummary.track &&
                    ` · ${linkedSummary.track_course}`}
                </p>
                {/* Ligne 2 : chrono + date + session */}
                <p className="text-muted-foreground font-mono mt-0.5">
                  <span className="text-success font-semibold">
                    {formatTime(linkedSummary.best_lap ?? 0)}
                  </span>
                  <span> · {formatDateTime(linkedSummary.timestamp)}</span>
                  <span> · {linkedSummary.session_type}</span>
                </p>
                {/* Ligne 3 : secteurs S1 / S2 / S3 si dispos */}
                {(linkedSummary.best_lap_s1 != null ||
                  linkedSummary.best_lap_s2 != null ||
                  linkedSummary.best_lap_s3 != null) && (
                  <p className="text-muted-foreground font-mono mt-0.5 text-mini">
                    <span>S1: </span>
                    <span className="text-foreground/90">
                      {linkedSummary.best_lap_s1 != null
                        ? `${linkedSummary.best_lap_s1.toFixed(3)}s`
                        : "—"}
                    </span>
                    <span> · S2: </span>
                    <span className="text-foreground/90">
                      {linkedSummary.best_lap_s2 != null
                        ? `${linkedSummary.best_lap_s2.toFixed(3)}s`
                        : "—"}
                    </span>
                    <span> · S3: </span>
                    <span className="text-foreground/90">
                      {linkedSummary.best_lap_s3 != null
                        ? `${linkedSummary.best_lap_s3.toFixed(3)}s`
                        : "—"}
                    </span>
                  </p>
                )}
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0"
              onClick={() => handleLink(null)}
              title={t("setupDetail.unlinkSession")}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/40 px-3 py-2">
          <p className="text-xs text-muted-foreground">
            {t("setupDetail.linkedSessionId", { id: entry.linked_session_id })}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0"
            onClick={() => handleLink(null)}
            title={t("setupDetail.unlinkSession")}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Liste des résultats — affichée après un clic sur Chercher. */}
      {searchOpen && results.length > 0 && (
        <div className="mt-2 max-h-48 overflow-y-auto rounded-md border border-border bg-background/60">
          {results.map((r) => {
            const selected = r.session_id === entry.linked_session_id;
            return (
              <button
                key={r.session_id}
                type="button"
                onClick={() => handleLink(r.session_id)}
                className={cn(
                  "w-full text-left text-xs px-3 py-2 border-b border-border/40 last:border-0 hover:bg-accent/60 transition-colors",
                  selected && "bg-primary/10"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">
                    {r.track}
                    {r.track_course && ` · ${r.track_course}`}
                  </span>
                  <span className="font-mono text-success shrink-0">
                    {formatTime(r.best_lap ?? 0)}
                  </span>
                </div>
                <div className="text-muted-foreground mt-0.5 flex gap-2">
                  <span>{r.session_type}</span>
                  <span>·</span>
                  <span>{r.car_class}</span>
                  <span>·</span>
                  <span>{formatDateTime(r.timestamp)}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {searchOpen && results.length === 0 && !searching && (
        <div className="mt-2">
          <p className="text-xs italic text-muted-foreground">
            {t("setupDetail.noSessionsFound")}
          </p>
          {filterByCircuit && (
            <button
              type="button"
              onClick={handleToggleCircuit}
              className="text-xs text-primary hover:underline mt-1"
            >
              {t("setupDetail.disableCircuitFilter")}
            </button>
          )}
        </div>
      )}
      {error && <p className="text-xs text-destructive mt-2">{error}</p>}
    </div>
  );
}

function InfoLine({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="text-muted-foreground w-24 shrink-0">{label}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}
