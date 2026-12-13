import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  FileDown,
  Plus,
  GitCompareArrows,
  RefreshCw,
  Table as TableIcon,
  FileText,
  Edit3,
  Copy,
  Download,
  Trash2,
  Loader2,
  Car,
  MapPin,
  Search,
  Users,
  CloudRain,
  Eye,
  ChevronDown,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Tip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { SourceBadge } from "@/components/SourceBadge";
import {
  community,
  queries,
  setups as setupsApi,
  type SetupFileCandidate,
  type SetupGroup,
  type SetupStats,
  type SetupSummary,
  type SvmFile,
} from "@/lib/api";
import { useSetupStats } from "@/lib/setupStats";
import { SetupUsageSummary } from "@/components/SetupUsageSummary";
import { useAppStore } from "@/stores/app";
import { cn, formatTime, classOrder } from "@/lib/utils";
import { usePageState } from "@/lib/usePageState";
import {
  confirmDialog,
  promptDialog,
  toastError,
  toastSuccess,
} from "@/stores/dialogs";
import { ClassBadge } from "@/components/ClassBadge";
import { CarLogo } from "@/components/CarLogo";
import { CarImage } from "@/components/CarImage";
import { TrackFlag } from "@/components/TrackFlag";
import { NewSetupDialog } from "@/components/NewSetupDialog";
import { SetupFileImportDialog } from "@/components/SetupFileImportDialog";
import { groupKey, keyFigures, notesOf, perCorner } from "@/lib/setupView";
import { CommunitySetupsView } from "@/components/CommunitySetupsView";
import { FLAG_SETUP_SHARING, useConfigFlag } from "@/lib/configFlag";
import { sharedKey } from "@/lib/setupSharing";
import { LoadError } from "@/components/LoadError";
import { logError } from "@/lib/log";
import { useAnalysisReady } from "@/lib/ai/analysisTarget";

/** Libellé traduit d'un type de setup (valeurs en base : Course / Qualif / Autres). */
function typeLabel(type: string, t: (k: string) => string): string {
  if (type === "Course") return t("setupDetail.typeRace");
  if (type === "Qualif") return t("setupDetail.typeQualif");
  return t("setupDetail.typeOther");
}

// ── Composant principal ─────────────────────────────────────────────────────

export function Setups() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const lmuPath = useAppStore((s) => s.lmuPath);
  // Coach IA prêt (activé, fournisseur et modèle choisis) : « Nouveau setup » propose de le faire préparer par le coach.
  const coachReady = useAnalysisReady();

  const [groups, setGroups] = useState<SetupGroup[]>([]);
  const [loading, setLoading] = useState(true);
  // Défaut « Tous les setups » : c'est la vue tableau plat qui sert d'index
  // d'entrée — l'utilisateur peut ensuite basculer vers la vue par voiture
  // ou par circuit pour explorer.
  const [savedView, setView] = usePageState<"car" | "global" | "circuit" | "community">("setups.view", "global", {
    persist: true,
    allowed: ["car", "global", "circuit", "community"],
  });
  // Vue « Communauté » : seulement avec l'option Atelier › Partage de setups.
  const shareOn = useConfigFlag(FLAG_SETUP_SHARING);
  const view = savedView === "community" && !shareOn ? "global" : savedView;
  // Mes setups publiés (circuit + nom → dernière version), repère « Partagé » de la liste.
  const [shared, setShared] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!shareOn) return;
    void community
      .setupsMine()
      .then((r) => {
        const m = new Map<string, number>();
        for (const x of r.setups) {
          const k = sharedKey(x.track, x.name);
          m.set(k, Math.max(m.get(k) ?? 0, x.version));
        }
        setShared(m);
      })
      .catch((e) => logError("setups.shared", e)); // repère « Partagé » absent, liste intacte
  }, [shareOn]);
  const [activeCircuit, setActiveCircuit] = usePageState<string | null>("setups.circuit", null, { selection: true });
  // Clé de groupe « voiture|classe » : deux LMP2 (WEC et ELMS) portent le même nom
  // de voiture sans être la même voiture (SUIVI §3.6).
  const [activeCar, setActiveCar] = usePageState<string | null>("setups.car", null, { selection: true });
  const [selectedSetupId, setSelectedSetupId] = useState<number | null>(null);
  const [showNewDialog, setShowNewDialog] = useState(false);
  // Setups lus dans un .svm / .zip choisi sur le disque, en attente de confirmation.
  const [fileCands, setFileCands] = useState<SetupFileCandidate[] | null>(null);
  async function handlePickFiles() {
    try {
      const c = await setupsApi.pickFiles();
      if (c.length) setFileCands(c);
    } catch (e) {
      logError("setups.pickFiles", e);
      toastError(String(e));
    }
  }
  // Ce que chaque setup a roulé (reconnu en piste), relu après chaque scan.
  const stats = useSetupStats(groups);

  // Échec de lecture (scan du dossier, base) : dit à l'écran avec « Réessayer », au lieu
  // d'une liste vide qui laisserait croire qu'il n'y a aucun setup (audit 5.7).
  const [loadError, setLoadError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Scan / liste à chaque visite (le résultat dérive du disque, jamais périmé).
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setLoadError(false);
    (async () => {
      try {
        const data = lmuPath
          ? await setupsApi.scan(lmuPath)
          : await setupsApi.list();
        if (!ignore) {
          setGroups(data);
          // Auto-sélection du 1ᵉʳ groupe du garage (aussi si celui retenu de la
          // visite précédente n'y est plus ; un enregistrement d'avant la clé
          // « voiture|classe » est reconnu par son nom de voiture).
          if (
            data.length > 0 &&
            !data.some((g) => groupKey(g) === activeCar || g.car === activeCar)
          ) {
            setActiveCar(groupKey(data[0]));
          }
        }
      } catch (e) {
        logError("setups.scan", e);
        if (!ignore) {
          setGroups([]);
          setLoadError(true);
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lmuPath, reloadTick]);

  async function handleRescan() {
    if (!lmuPath) return;
    setLoading(true);
    setLoadError(false);
    try {
      setGroups(await setupsApi.scan(lmuPath));
    } catch (e) {
      // Dossier indisponible : l'ancienne liste reste affichée, l'échec est signalé.
      logError("setups.rescan", e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  // Après une suppression : la liste vient de la base (pas besoin de rescanner
  // le disque) et la sélection disparue est oubliée.
  async function afterDelete() {
    setSelectedSetupId(null);
    try {
      setGroups(await setupsApi.list());
    } catch (e) {
      logError("setups.list", e); // liste indisponible : l'ancienne reste affichée
    }
  }

  // Groupe actif (voiture + classe), ou null. Repli sur le nom seul : sélection
  // enregistrée avant l'ajout de la classe.
  const activeGroup = useMemo(
    () =>
      groups.find((g) => groupKey(g) === activeCar) ??
      groups.find((g) => g.car === activeCar) ??
      null,
    [groups, activeCar]
  );

  // Liste des voitures sous forme d'options groupées par classe.
  const carOptions = useMemo(() => {
    const byClass: Record<string, SetupGroup[]> = {};
    for (const g of groups) {
      (byClass[g.car_class] ??= []).push(g);
    }
    return byClass;
  }, [groups]);

  // ── Rendu principal ─────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-4">
      {/* En-tête : titre + bascule vue + actions */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t("setups.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("setups.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Toggle vues : Tous (défaut, index) / Par voiture / Par circuit. */}
          <div className="flex border border-input rounded-md overflow-hidden">
            <button
              onClick={() => setView("global")}
              className={cn(
                "h-9 px-3 text-xs font-medium flex items-center gap-1.5 transition-colors",
                view === "global"
                  ? "bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:text-foreground"
              )}
            >
              <TableIcon className="h-3.5 w-3.5" /> {t("setups.viewGlobal")}
            </button>
            <button
              onClick={() => setView("car")}
              className={cn(
                "h-9 px-3 text-xs font-medium flex items-center gap-1.5 transition-colors border-l border-input",
                view === "car"
                  ? "bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:text-foreground"
              )}
            >
              <Car className="h-3.5 w-3.5" /> {t("setups.viewCar")}
            </button>
            <button
              onClick={() => setView("circuit")}
              className={cn(
                "h-9 px-3 text-xs font-medium flex items-center gap-1.5 transition-colors border-l border-input",
                view === "circuit"
                  ? "bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:text-foreground"
              )}
            >
              <MapPin className="h-3.5 w-3.5" /> {t("setups.viewCircuit")}
            </button>
            {shareOn && (
              <button
                onClick={() => setView("community")}
                className={cn(
                  "h-9 px-3 text-xs font-medium flex items-center gap-1.5 transition-colors border-l border-input",
                  view === "community"
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                <Users className="h-3.5 w-3.5" /> {t("lab.share.viewCommunity")}
              </button>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleRescan}
            disabled={loading || !lmuPath}
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />{" "}
            {t("setups.rescan")}
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" asChild>
            <Link to="/setups/compare">
              <GitCompareArrows className="h-4 w-4" /> {t("setups.compare")}
            </Link>
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={handlePickFiles} disabled={!lmuPath}>
            <FileDown className="h-4 w-4" /> {t("setups.fileImport.button")}
          </Button>
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => setShowNewDialog(true)}
          >
            <Plus className="h-4 w-4" /> {t("setups.newSetup")}
          </Button>
        </div>
      </div>

      {view !== "community" && loadError && !loading && (
        <LoadError onRetry={() => setReloadTick((n) => n + 1)} />
      )}
      {view === "community" ? (
        <CommunitySetupsView onImported={(e) => navigate(`/setups/${e.id}`)} />
      ) : loadError && groups.length === 0 ? null : loading && groups.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {lmuPath ? t("setups.scanning") : t("setups.configurePath")}
          </CardContent>
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {t("setups.noneFound")}
          </CardContent>
        </Card>
      ) : view === "global" ? (
        <GlobalView groups={groups} navigate={navigate} shared={shared} stats={stats} />
      ) : view === "circuit" ? (
        <CircuitView
          groups={groups}
          activeCircuit={activeCircuit}
          setActiveCircuit={(c) => {
            setActiveCircuit(c);
            setSelectedSetupId(null);
          }}
          selectedSetupId={selectedSetupId}
          setSelectedSetupId={setSelectedSetupId}
          navigate={navigate}
          onDeleted={afterDelete}
          stats={stats}
        />
      ) : (
        <CarView
          stats={stats}
          carOptions={carOptions}
          activeCar={activeCar}
          setActiveCar={(c) => {
            setActiveCar(c);
            setSelectedSetupId(null);
          }}
          activeGroup={activeGroup}
          selectedSetupId={selectedSetupId}
          setSelectedSetupId={setSelectedSetupId}
          navigate={navigate}
          onDeleted={afterDelete}
        />
      )}

      {fileCands && lmuPath && (
        <SetupFileImportDialog
          lmuPath={lmuPath}
          candidates={fileCands}
          onClose={() => setFileCands(null)}
          onImported={(n) => {
            setFileCands(null);
            if (n) void handleRescan();
          }}
        />
      )}

      {showNewDialog && (
        <NewSetupDialog
          lmuPath={lmuPath}
          groups={groups}
          initialCar={view === "car" ? activeGroup?.car ?? null : null}
          coachReady={coachReady}
          onCoach={(ask) => navigate("/coach", { state: { coachSetup: ask } })}
          onOpenAiConfig={() => navigate("/config?cat=ai")}
          onClose={() => setShowNewDialog(false)}
          onCreated={(entry) => {
            setShowNewDialog(false);
            // `?edit=1` → la fiche entre directement en mode édition (l'utilisateur
            // vient juste de créer le setup, il veut le remplir).
            navigate(`/setups/${entry.id}?edit=1`);
          }}
        />
      )}
    </div>
  );
}

// ── Vues par voiture / par circuit : liste à gauche, cartes au centre, fiche à droite ──

const TYPE_ORDER = ["Qualif", "Course", "Autres"] as const;
type SetupKind = (typeof TYPE_ORDER)[number];
const kindOf = (s: SetupSummary): SetupKind => (TYPE_ORDER.includes(s.setup_type as SetupKind) ? (s.setup_type as SetupKind) : "Autres");
/** Ordre d'affichage d'un combo : Qualif, Course, Autres, puis nom. */
const sortSetups = (list: SetupSummary[]) =>
  [...list].sort((a, b) => TYPE_ORDER.indexOf(kindOf(a)) - TYPE_ORDER.indexOf(kindOf(b)) || a.name.localeCompare(b.name));
const setupLabel = (s: SetupSummary) => s.name.replace(/\.svm$/i, "");

/**
 * Sélection par défaut des vues par voiture / par circuit : le premier setup affiché,
 * pour que la fiche rapide montre d'emblée des réglages au lieu d'un panneau vide.
 */
function useDefaultSelection(ordered: SetupSummary[], selectedId: number | null, select: (id: number) => void) {
  const firstId = ordered[0]?.id ?? null;
  const known = selectedId != null && ordered.some((s) => s.id === selectedId);
  useEffect(() => {
    if (!known && firstId != null) select(firstId);
  }, [known, firstId, select]);
}

/** Étiquette de type colorée (Qualif / Course / Autres). */
function KindTag({ kind }: { kind: SetupKind }) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        "inline-block w-full rounded px-1.5 py-0.5 text-center text-micro font-bold uppercase tracking-wide",
        kind === "Qualif"
          ? "bg-violet-500/15 text-violet-600 dark:text-violet-300"
          : kind === "Course"
            ? "bg-primary/15 text-primary"
            : "bg-muted text-muted-foreground",
      )}
    >
      {typeLabel(kind, t)}
    </span>
  );
}

/** Colonne de gauche : recherche + liste cliquable (voitures par classe, ou circuits). */
function SideList({
  sections,
  activeKey,
  onPick,
  placeholder,
}: {
  sections: { title?: ReactNode; items: { key: string; label: ReactNode; text: string; count: number }[] }[];
  activeKey: string | null;
  onPick: (key: string) => void;
  placeholder: string;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = sections
    .map((s) => ({ ...s, items: s.items.filter((it) => !q || it.text.toLowerCase().includes(q)) }))
    .filter((s) => s.items.length > 0);
  return (
    <Card className="overflow-hidden lg:sticky lg:top-3">
      <div className="border-b border-border/60 p-2">
        <div className="flex items-center gap-2 rounded-md border border-input bg-background px-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
      </div>
      <div className="max-h-[70vh] overflow-y-auto py-1">
        {shown.map((s, i) => (
          <div key={i} className="pb-1">
            {s.title && <div className="px-3 pb-1 pt-2">{s.title}</div>}
            {s.items.map((it) => {
              const on = it.key === activeKey;
              return (
                <button
                  key={it.key}
                  type="button"
                  onClick={() => onPick(it.key)}
                  aria-current={on || undefined}
                  className={cn(
                    "flex w-full items-center gap-2 border-l-2 px-3 py-2 text-left text-sm transition-colors",
                    on
                      ? "border-primary bg-primary/10 font-semibold text-foreground"
                      : "border-transparent text-foreground/85 hover:bg-accent/50 hover:text-foreground",
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{it.label}</span>
                  <span className={cn("shrink-0 rounded-full px-1.5 text-micro font-semibold tabular-nums", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                    {it.count}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Colonnes des lignes de setup : type | nom | roulé | meilleur tour | modifié. */
const SETUP_ROW_COLS = "grid grid-cols-[4.75rem_minmax(0,1fr)_4.5rem_5.5rem] sm:grid-cols-[4.75rem_minmax(0,1fr)_4.5rem_5.5rem_6.5rem] items-center gap-3";

/**
 * Carte d'un combo (un circuit pour la vue voiture, une voiture pour la vue circuit) :
 * une ligne par setup, en colonnes alignées. Clic : fiche rapide ; double-clic : fiche complète.
 */
function ComboCard({
  header,
  setups,
  selectedId,
  onSelect,
  onOpen,
  stats,
}: {
  header: ReactNode;
  setups: SetupSummary[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  onOpen: (id: number) => void;
  stats: Map<number, SetupStats>;
}) {
  const { t } = useTranslation();
  const sorted = sortSetups(setups);
  // Meilleur tour de la carte (parmi les setups qui ont un best_lap).
  const best = bestOf(setups);
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-border/60 bg-muted/40 px-4 py-2.5">
        <span className="flex min-w-0 flex-1 items-center gap-2 truncate text-sm font-semibold">{header}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{t("setups.countSetups", { count: setups.length })}</span>
      </div>
      <div className={cn(SETUP_ROW_COLS, "px-4 pb-1 pt-2 text-micro font-semibold uppercase tracking-wider text-muted-foreground")}>
        <span>{t("setups.newType")}</span>
        <span>{t("setups.setup")}</span>
        <span className="text-right">{t("lab.stats.col")}</span>
        <span className="text-right">{t("setups.bestLap")}</span>
        <span className="hidden text-right sm:block">{t("setups.modified")}</span>
      </div>
      <div className="flex flex-col pb-1.5">
        {sorted.map((s) => {
          const on = s.id === selectedId;
          const isBest = s.best_lap != null && best != null && Math.abs(s.best_lap - best) < 0.0005;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelect(s.id)}
              onDoubleClick={() => onOpen(s.id)}
              aria-pressed={on}
              className={cn(
                SETUP_ROW_COLS,
                "border-l-2 px-4 py-2 text-left transition-colors",
                on ? "border-primary bg-primary/10" : "border-transparent hover:bg-accent/50",
              )}
            >
              <KindTag kind={kindOf(s)} />
              <span className={cn("truncate text-sm", on ? "font-semibold text-foreground" : "font-medium text-foreground/90")} title={setupLabel(s)}>
                {setupLabel(s)}
              </span>
              <span className="text-right text-xs tabular-nums text-muted-foreground">
                <DrivenCell st={stats.get(s.id)} />
              </span>
              <span className={cn("text-right font-mono text-xs tabular-nums", s.best_lap == null ? "text-muted-foreground/40" : isBest ? "font-semibold text-success" : "text-foreground/80")}>
                {s.best_lap != null ? formatTime(s.best_lap) : "—"}
              </span>
              <span className="hidden text-right text-xs tabular-nums text-muted-foreground sm:block" title={s.updated_at}>
                {s.updated_at.slice(0, 10)}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/** Bandeau de la sélection : repère devant le nom (drapeau), nom, chiffres clés, visuel à droite. */
function Hero({
  visual,
  lead,
  title,
  badge,
  setups,
  other,
  otherKey,
  best,
}: {
  visual?: ReactNode;
  lead?: ReactNode;
  title: string;
  badge?: ReactNode;
  setups: number;
  other: number;
  otherKey: string;
  best: number | null;
}) {
  const { t } = useTranslation();
  return (
    <Card className="overflow-hidden bg-gradient-to-r from-card via-card to-muted/40">
      <CardContent className="flex items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            {lead}
            <h2 className="truncate text-xl font-bold tracking-tight">{title}</h2>
            {badge}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span>{t("setups.countSetups", { count: setups })}</span>
            <span>{t(otherKey, { count: other })}</span>
            {best != null && (
              <span>
                {t("setups.bestLap")} <span className="font-mono font-semibold tabular-nums text-success">{formatTime(best)}</span>
              </span>
            )}
          </div>
        </div>
        {visual}
      </CardContent>
    </Card>
  );
}

/** Meilleur tour d'une liste de setups (null si aucun n'en a). */
const bestOf = (list: SetupSummary[]) =>
  list.reduce<number | null>((m, s) => (s.best_lap == null ? m : m == null || s.best_lap < m ? s.best_lap : m), null);

/** Grille : liste | cartes | fiche rapide (3ᵉ colonne dès xl, sous les cartes avant). */
function BrowseLayout({ side, main, quick }: { side: ReactNode; main: ReactNode; quick: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_22rem] 2xl:grid-cols-[16rem_minmax(0,1fr)_25rem]">
      {side}
      <div className="flex min-w-0 flex-col gap-4">{main}</div>
      <div className="min-w-0 lg:col-start-2 xl:sticky xl:top-3 xl:col-start-3 xl:row-start-1">{quick}</div>
    </div>
  );
}

function CarView({
  carOptions,
  activeCar,
  setActiveCar,
  activeGroup,
  selectedSetupId,
  setSelectedSetupId,
  navigate,
  onDeleted,
  stats,
}: {
  onDeleted: () => void;
  carOptions: Record<string, SetupGroup[]>;
  activeCar: string | null;
  setActiveCar: (c: string) => void;
  activeGroup: SetupGroup | null;
  selectedSetupId: number | null;
  setSelectedSetupId: (id: number | null) => void;
  navigate: (path: string) => void;
  stats: Map<number, SetupStats>;
}) {
  const { t } = useTranslation();
  // Classes dans l'ordre canonique (Hyper, LMP2, LMP3, GT3, GTE — SUIVI §3.6).
  const sections = Object.entries(carOptions).sort(([a], [b]) => classOrder(a) - classOrder(b)).map(([cls, gs]) => ({
    title: <ClassBadge carClass={cls} solid />,
    items: [...gs]
      .sort((a, b) => a.car.localeCompare(b.car))
      .map((g) => ({
        key: groupKey(g),
        text: `${g.car} ${cls}`,
        count: g.tracks.reduce((n, tr) => n + tr.setups.length, 0),
        label: (
          <>
            <CarLogo carName={g.car} className="h-4 w-5 shrink-0 object-contain opacity-80" />
            <span className="truncate">{g.car}</span>
          </>
        ),
      })),
  }));
  const tracks = useMemo(() => (activeGroup ? [...activeGroup.tracks].sort((a, b) => a.name.localeCompare(b.name)) : []), [activeGroup]);
  const ordered = useMemo(() => tracks.flatMap((tr) => sortSetups(tr.setups)), [tracks]);
  useDefaultSelection(ordered, selectedSetupId, setSelectedSetupId);

  return (
    <BrowseLayout
      side={<SideList sections={sections} activeKey={activeCar} onPick={setActiveCar} placeholder={t("setups.searchCar")} />}
      main={
        <>
          {activeGroup && (
            <Hero
              title={activeGroup.car}
              lead={<CarLogo carName={activeGroup.car} className="h-6 w-7 shrink-0 object-contain" />}
              badge={<ClassBadge carClass={activeGroup.car_class} solid />}
              setups={ordered.length}
              other={tracks.length}
              otherKey="setups.countCircuits"
              best={bestOf(ordered)}
              visual={
                <CarImage
                  carName={activeGroup.car}
                  className="hidden h-20 w-auto max-w-[300px] shrink-0 object-contain sm:block [mask-image:linear-gradient(to_right,transparent,black_18%)]"
                />
              }
            />
          )}
          {tracks.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">{t("setups.matrixEmpty")}</CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {tracks.map((tr) => (
                <ComboCard
                  key={tr.name}
                  header={
                    <>
                      <TrackFlag track={tr.name} />
                      <span className="truncate">{tr.name}</span>
                    </>
                  }
                  setups={tr.setups}
                  selectedId={selectedSetupId}
                  onSelect={setSelectedSetupId}
                  onOpen={(id) => navigate(`/setups/${id}`)}
                  stats={stats}
                />
              ))}
            </div>
          )}
        </>
      }
      quick={<QuickView setupId={selectedSetupId} allSetups={activeGroup} navigate={navigate} onDeleted={onDeleted} />}
    />
  );
}

// ── QuickView : panneau détail du setup sélectionné ─────────────────────────

function QuickView({
  setupId,
  allSetups,
  navigate,
  onDeleted,
}: {
  setupId: number | null;
  allSetups: SetupGroup | null;
  navigate: (path: string) => void;
  /** Après suppression : la liste se recharge, sans relancer l'application. */
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const [svm, setSvm] = useState<SvmFile | null>(null);
  const [loading, setLoading] = useState(false);
  // Contenu illisible : erreur visible avec « Réessayer » (audit 5.7).
  const [contentError, setContentError] = useState(false);
  const [contentTick, setContentTick] = useState(0);
  const qvStats = useSetupStats(setupId);

  // Trouve le résumé du setup sélectionné dans la voiture active.
  const summary = useMemo(() => {
    if (!setupId || !allSetups) return null;
    for (const tr of allSetups.tracks) {
      const s = tr.setups.find((x) => x.id === setupId);
      if (s) return { setup: s, circuit: tr.name };
    }
    return null;
  }, [setupId, allSetups]);

  // Charge le contenu .svm à chaque changement de setup sélectionné.
  useEffect(() => {
    let cancelled = false;
    if (!setupId) {
      setSvm(null);
      return;
    }
    setLoading(true);
    setContentError(false);
    setupsApi
      .getContent(setupId)
      .then((s) => {
        if (!cancelled) setSvm(s);
      })
      .catch((e) => {
        logError("setups.content", e);
        if (!cancelled) {
          setSvm(null);
          setContentError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [setupId, contentTick]);

  const figures = useMemo(() => (svm ? keyFigures(svm) : null), [svm]);
  const corners = useMemo(
    () =>
      svm
        ? {
            pressure: perCorner(svm, /^PressureSetting$/),
            camber: perCorner(svm, /^CamberSetting$/),
            ride: perCorner(svm, /^RideHeightSetting$/),
          }
        : null,
    [svm],
  );
  const notes = useMemo(() => (svm ? notesOf(svm) : null), [svm]);
  // Vue courte par défaut (pas de défilement) ; « Afficher plus » retenu d'une visite à l'autre.
  const [more, setMore] = usePageState<boolean>("setups.qvMore", false, { persist: true });
  // Chiffres clés rangés comme au garage : freins, électronique, aéro ; le reste sous « Afficher plus ».
  // Sans libellé du garage (setup réécrit par le Coach), on montre « cran N » :
  // un « 13 » nu passerait pour une répartition ou un angle.
  const fig = new Map(
    (figures ?? []).map((f) => [f.id, f.notch ? t("setupDetail.notch", { n: f.value }) : f.value]),
  );
  const pick = (ids: readonly string[]) =>
    ids.flatMap((id) => (fig.has(id) ? [{ id, label: t(`setups.key.${id}`), value: fig.get(id)! }] : []));
  const brakes = pick(QV_BRAKES);
  const chips = pick(QV_CHIPS);
  const hybrid = pick(QV_HYBRID);
  const aero = pick(QV_AERO);
  const extraFigures = pick(QV_EXTRA);
  const bias = parseBias(fig.get("brakeBias"));
  const cornerRows = corners
    ? (["pressure", "camber", "ride"] as const).filter((k) => Object.values(corners[k]).some(Boolean))
    : [];
  const usage = setupId != null ? qvStats.get(setupId) : undefined;
  const hasMore = extraFigures.length > 0 || !!notes || (usage?.laps ?? 0) > 0;

  // ── États ───────────────────────────────────────────────────────────────
  if (!setupId) {
    return (
      <Card className="h-full">
        <CardContent className="py-10 px-4 flex flex-col items-center justify-center text-center gap-3 text-muted-foreground">
          <div className="h-12 w-12 rounded-xl border border-border flex items-center justify-center">
            <FileText className="h-5 w-5 opacity-50" />
          </div>
          <p className="text-xs leading-relaxed">
            {t("setups.quickViewEmpty")}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      {/* En-tête : nom + circuit + type + actions */}
      <div className="px-4 py-3.5 border-b border-border bg-muted/30">
        <div className="mb-3 min-w-0">
          <div className="mb-1 flex items-center gap-2">
            {summary && <span className="w-16"><KindTag kind={kindOf(summary.setup)} /></span>}
            <span className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground">
              {summary && <TrackFlag track={summary.circuit} />}
              {summary?.circuit ?? "—"}
            </span>
          </div>
          <h3 className="break-all text-base font-bold leading-snug">
            {summary ? setupLabel(summary.setup) : "—"}
          </h3>
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" className="mr-auto h-8 gap-1.5" onClick={() => navigate(`/setups/${setupId}`)}>
            <FileText className="h-3.5 w-3.5" /> {t("setups.open")}
          </Button>
          <div className="flex gap-1 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => navigate(`/setups/${setupId}?edit=1`)}
              title={t("setups.edit")}
              aria-label={t("setups.edit")}
            >
              <Edit3 className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={async () => {
                if (!summary) return;
                const baseName = summary.setup.name.replace(/\.svm$/i, "");
                const newName = await promptDialog({
                  message: t("setups.duplicateAs"),
                  defaultValue: `${baseName}_copy`,
                });
                if (!newName) return;
                try {
                  const e = await setupsApi.duplicate(setupId, newName);
                  navigate(`/setups/${e.id}`);
                } catch (err) {
                  toastError(String(err));
                }
              }}
              title={t("setups.duplicate")}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={async () => {
                if (!summary) return;
                try {
                  // On passait ici le simple NOM du setup comme chemin : le
                  // fichier atterrissait dans le dossier courant du processus
                  // (souvent `C:\Program Files\...`), donc introuvable pour
                  // l'utilisateur — ou refusé faute de droits. On demande
                  // maintenant la destination via la boîte de dialogue système.
                  const dest = await queries.pickSavePath(summary.setup.name, "Setup LMU", ["svm"]);
                  if (!dest) return; // export annulé par l'utilisateur
                  await setupsApi.export(setupId, dest);
                  toastSuccess(t("setups.exported"));
                } catch (err) {
                  toastError(String(err));
                }
              }}
              title={t("setups.export")}
            >
              <Download className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={async () => {
                const ok = await confirmDialog({
                  message: t("setups.confirmDelete"),
                  destructive: true,
                  confirmLabel: t("setups.delete"),
                });
                if (!ok) return;
                try {
                  await setupsApi.remove(setupId, true);
                  onDeleted();
                } catch (err) {
                  toastError(String(err));
                }
              }}
              title={t("setups.delete")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Corps */}
      <CardContent className="p-4 space-y-4">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : contentError ? (
          <div className="flex justify-center py-4">
            <LoadError onRetry={() => setContentTick((n) => n + 1)} />
          </div>
        ) : !figures || !corners ? (
          <p className="text-xs text-muted-foreground italic text-center py-4">
            {t("setups.quickViewNoContent")}
          </p>
        ) : (
          <>
            {figures.length === 0 && <p className="text-xs text-muted-foreground italic">{t("setups.qvNoKey")}</p>}

            {brakes.length > 0 && (
              <QvSection title={t("setups.qvBrakes")}>
                {bias && (
                  <div className="mb-1">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-muted-foreground">{t("setups.key.brakeBias")}</span>
                      <span className="font-mono font-semibold tabular-nums">{fig.get("brakeBias")}</span>
                    </div>
                    {/* Part avant de la répartition (AV:AR, comme au garage). */}
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${bias}%` }} />
                    </div>
                  </div>
                )}
                <FigureList cols={1} items={brakes.filter((f) => !(bias && f.id === "brakeBias"))} />
              </QvSection>
            )}

            {(chips.length > 0 || hybrid.length > 0) && (
              <QvSection title={t("setups.qvElectronics")}>
                {chips.length > 0 && (
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${chips.length}, minmax(0, 1fr))` }}>
                    {chips.map((c) => (
                      <div key={c.id} className="min-w-0 rounded-md border border-border/60 bg-background/40 px-1 py-1 text-center" title={`${c.label} : ${c.value}`}>
                        <p className="truncate text-micro font-semibold uppercase tracking-wide text-muted-foreground">{t(`setups.chip.${c.id}`)}</p>
                        <p className="truncate font-mono text-sm font-bold tabular-nums">{c.value}</p>
                      </div>
                    ))}
                  </div>
                )}
                {hybrid.length > 0 && <FigureList items={hybrid} />}
              </QvSection>
            )}

            {aero.length > 0 && (
              <QvSection title={t("setups.qvAero")}>
                <FigureList items={aero} />
              </QvSection>
            )}

            {more && extraFigures.length > 0 && <FigureList items={extraFigures} />}

            {/* Par roue : un tableau compact (pression, carrossage, hauteur ; lignes connues seulement). */}
            {cornerRows.length > 0 && (
              <table className="w-full table-fixed text-xs">
                <thead>
                  <tr className="text-micro font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="w-[34%] pb-1 text-left font-bold" />
                    {(["FL", "FR", "RL", "RR"] as const).map((w) => (
                      <th key={w} className="pb-1 text-right font-bold">{w}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cornerRows.map((k) => (
                    <tr key={k} className="border-t border-border/40">
                      <td className="truncate py-1 pr-1 text-muted-foreground" title={t(`setups.corner.${k}`)}>{t(`setups.corner.${k}`)}</td>
                      {(["FL", "FR", "RL", "RR"] as const).map((w) => (
                        <td key={w} className="truncate py-1 text-right font-mono font-semibold tabular-nums" title={corners[k][w] ?? undefined}>
                          {corners[k][w] ?? <span className="text-muted-foreground/40">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {more && (
              <>
                {/* Ce que ce setup a roulé (setup chargé reconnu en piste). */}
                <SetupUsageSummary stats={qvStats.get(setupId)} />
                {notes && (
                  <div>
                    <p className="text-micro font-bold uppercase tracking-widest text-muted-foreground mb-1.5">
                      {t("setups.qvNotes")}
                    </p>
                    <p className="rounded-md border border-border/60 bg-background/40 p-2.5 text-xs text-muted-foreground leading-relaxed italic whitespace-pre-wrap">{notes}</p>
                  </div>
                )}
              </>
            )}

            {hasMore && (
              <button
                type="button"
                onClick={() => setMore(!more)}
                aria-expanded={more}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border/60 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
              >
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", more && "rotate-180")} />
                {more ? t("setups.qvLess") : t("setups.qvMore")}
              </button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Colonne « Roulé » : tours reconnus en piste (détail en infobulle). */
function DrivenCell({ st }: { st: SetupStats | undefined }) {
  const { t } = useTranslation();
  if (!st || st.laps === 0) return <span className="text-muted-foreground/40">—</span>;
  const detail = [
    t("lab.stats.clean", { count: st.clean_laps }),
    st.wet_laps > 0 ? `${t("lab.stats.wet")} ${st.wet_laps}` : null,
    st.best_lap != null ? `${t("lab.stats.best")} ${formatTime(st.best_lap)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Tip content={detail}>
      <span>
        {t("lab.stats.laps", { count: st.laps })}
        {st.wet_laps > 0 && <CloudRain className="ml-1 inline h-3 w-3 text-sky-500" />}
      </span>
    </Tip>
  );
}

/** Rangement des chiffres clés de la fiche rapide (ids de `keyFigures`). */
const QV_BRAKES = ["brakeBias", "brakePressure", "brakeMigration"] as const;
const QV_CHIPS = ["tc", "tcCut", "tcSlip", "abs", "engineMap"] as const;
const QV_HYBRID = ["regen", "motorMap"] as const;
const QV_AERO = ["frontWing", "rearWing", "energy"] as const;
const QV_EXTRA = ["frontArb", "rearArb", "diffPreload"] as const;

/** Part avant (%) d'une répartition « 56.9:43.1 », `null` si illisible. */
function parseBias(v: string | undefined): number | null {
  const m = v?.match(/^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const front = Number(m[1]);
  const total = front + Number(m[2]);
  return total > 0 ? Math.min(100, Math.max(0, (front / total) * 100)) : null;
}

/** Bloc titré de la fiche rapide. */
function QvSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-micro font-bold uppercase tracking-widest text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

/** Liste compacte libellé / valeur sur deux colonnes (fiche rapide). */
function FigureList({ items, cols = 2 }: { items: { id: string; label: string; value: string }[]; cols?: 1 | 2 }) {
  return (
    <dl className={cn("grid gap-x-4 text-xs", cols === 2 ? "grid-cols-2" : "grid-cols-1")}>
      {items.map((f) => (
        // Une valeur longue (« 100.01 (30.6 laps) ») prend toute la ligne,
        // sinon elle écrase le libellé.
        <div
          key={f.id}
          className={cn(
            "flex min-w-0 items-baseline justify-between gap-2 border-b border-border/40 py-1",
            cols === 2 && f.value.length > 10 && "col-span-2",
          )}
        >
          <dt className="truncate text-muted-foreground" title={f.label}>{f.label}</dt>
          <dd className="shrink-0 font-mono font-semibold tabular-nums" title={f.value}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ── Vue globale : tableau plat de tous les setups ───────────────────────────

function GlobalView({
  groups,
  navigate,
  shared,
  stats,
}: {
  groups: SetupGroup[];
  navigate: (path: string) => void;
  /** Mes setups publiés : circuit + nom → dernière version (vide sans le partage). */
  shared: Map<string, number>;
  /** Ce que chaque setup a roulé (id → chiffres). */
  stats: Map<number, SetupStats>;
}) {
  const { t } = useTranslation();
  // Recherche et type : gardés au retour d'une fiche setup, oubliés quand on rouvre la
  // page depuis le menu ou qu'on relance l'app (retour utilisateur 2026-12-10).
  const [query, setQuery] = usePageState("setups.query", "", { selection: true });
  const [type, setType] = usePageState<string>("setups.type", "", { selection: true });

  // Aplatit toute la hiérarchie (voiture → circuit → setups) en lignes, puis les range
  // par circuit (ordre alphabétique, comme les Records). Dans un circuit : ordre canonique
  // des classes (`classOrder`, SUIVI §3.6), puis voiture et nom de setup alphabétiques.
  const circuits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byCircuit = new Map<string, GlobalRow[]>();
    for (const g of groups) {
      for (const tr of g.tracks) {
        for (const s of tr.setups) {
          if (type && s.setup_type !== type) continue;
          if (q && !`${g.car} ${tr.name} ${s.name}`.toLowerCase().includes(q)) continue;
          const list = byCircuit.get(tr.name) ?? [];
          list.push({ car: g.car, carClass: g.car_class, circuit: tr.name, setup: s });
          byCircuit.set(tr.name, list);
        }
      }
    }
    return [...byCircuit.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([circuit, rows]) => ({
        circuit,
        rows: rows.sort(
          (a, b) =>
            classOrder(a.carClass) - classOrder(b.carClass) ||
            a.car.localeCompare(b.car) ||
            a.setup.name.localeCompare(b.setup.name),
        ),
      }));
  }, [groups, query, type]);
  const total = circuits.reduce((n, c) => n + c.rows.length, 0);

  // Circuits repliés (même geste que les groupes de l'accueil).
  const [collapsed, setCollapsed] = usePageState<Set<string>>("setups.collapsed", () => new Set());
  const allCollapsed = circuits.length > 0 && circuits.every((c) => collapsed.has(c.circuit));
  const toggleAll = () => setCollapsed(allCollapsed ? new Set() : new Set(circuits.map((c) => c.circuit)));
  const toggleCircuit = (circuit: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(circuit)) next.delete(circuit);
      else next.add(circuit);
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardContent className="p-2.5 flex items-center gap-2.5 flex-wrap">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("setups.searchPlaceholder")}
            aria-label={t("setups.searchPlaceholder")}
            className="h-9 min-w-[220px] flex-1 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <Select
            value={type}
            onValueChange={setType}
            ariaLabel={t("setups.newType")}
            className="w-44 px-3"
            options={[
              { value: "", label: t("setups.allTypes") },
              { value: "Course", label: t("setupDetail.typeRace") },
              { value: "Qualif", label: t("setupDetail.typeQualif") },
              { value: "Autres", label: t("setupDetail.typeOther") },
            ]}
          />
          <span className="ml-auto inline-flex items-center gap-2 text-xs text-muted-foreground">
            <TableIcon className="h-3.5 w-3.5" />
            {t("setups.globalTitle")}
            <span className="rounded-full bg-primary/20 px-1.5 py-0 text-micro font-bold tabular-nums text-yellow-700 dark:text-yellow-300">
              {total}
            </span>
          </span>
          {circuits.length > 1 && (
            <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={toggleAll}>
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", allCollapsed && "-rotate-90")} />
              {allCollapsed ? t("dashboard.expandAll") : t("dashboard.collapseAll")}
            </Button>
          )}
        </CardContent>
      </Card>

      {circuits.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">{t("setups.noMatch")}</CardContent>
        </Card>
      ) : (
        circuits.map((c) => (
          <CircuitGroup
            key={c.circuit}
            circuit={c.circuit}
            rows={c.rows}
            collapsed={collapsed.has(c.circuit)}
            onToggle={() => toggleCircuit(c.circuit)}
            navigate={navigate}
            shared={shared}
            stats={stats}
          />
        ))
      )}
    </div>
  );
}

interface GlobalRow {
  car: string;
  carClass: string;
  circuit: string;
  setup: SetupSummary;
}

/**
 * Un circuit de « Tous les setups », au gabarit des groupes de l'accueil : bandeau teinté
 * (chevron, drapeau, nom, compteur) qui replie la table. Colonnes de largeur fixe : elles
 * restent alignées d'un circuit à l'autre.
 */
function CircuitGroup({
  circuit,
  rows,
  collapsed,
  onToggle,
  navigate,
  shared,
  stats,
}: {
  circuit: string;
  rows: GlobalRow[];
  collapsed: boolean;
  onToggle: () => void;
  navigate: (path: string) => void;
  shared: Map<string, number>;
  stats: Map<number, SetupStats>;
}) {
  const { t } = useTranslation();
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="w-full cursor-pointer group bg-primary/30 dark:bg-primary/25 hover:bg-primary/40 px-3 py-1.5 transition-colors flex items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown
          className={cn("h-3.5 w-3.5 text-yellow-700 dark:text-yellow-300 transition-transform", collapsed && "-rotate-90")}
        />
        <TrackFlag track={circuit} className="h-3.5 w-auto rounded-[2px] shadow-sm ring-1 ring-black/20" />
        <span className="text-yellow-700 dark:text-yellow-300 font-semibold text-xs uppercase tracking-[0.12em]">{circuit}</span>
        <span className="rounded-full bg-primary/20 px-1.5 py-0 text-micro font-bold text-yellow-700 dark:text-yellow-300 tabular-nums">
          {rows.length}
        </span>
      </button>
      {!collapsed && (
        <div className="overflow-x-auto">
          <Table className="w-full text-xs table-fixed min-w-[1000px]">
            <colgroup>
              <col className="w-[5%]" />
              <col className="w-[7%]" />
              <col className="w-[3%]" />
              <col className="w-[15%]" />
              <col className="w-[22%]" />
              <col className="w-[7%]" />
              <col className="w-[8%]" />
              <col className="w-[8%]" />
              <col className="w-[13%]" />
              <col className="w-[12%]" />
            </colgroup>
            <TableHeader>
              <TableRow className="border-primary/40">
                <TableHead className="px-2 py-1.5 text-center font-medium">{t("sessions.colDetails")}</TableHead>
                <TableHead className="px-3 py-1.5 text-left font-medium">
                  <Tip content={t("setups.classTip")}>{t("setups.class")}</Tip>
                </TableHead>
                <TableHead className="px-1 py-1.5" aria-hidden />
                <TableHead className="px-2 py-1.5 text-left font-medium">
                  <Tip content={t("setups.carTip")}>{t("setups.car")}</Tip>
                </TableHead>
                <TableHead className="px-3 py-1.5 text-left font-medium">
                  <Tip content={t("setups.setupTip")}>{t("setups.setup")}</Tip>
                </TableHead>
                <TableHead className="px-3 py-1.5 text-left font-medium">
                  <Tip content={t("setups.newTypeTip")}>{t("setups.newType")}</Tip>
                </TableHead>
                <TableHead className="px-3 py-1.5 text-right font-medium">
                  <Tip content={t("setups.bestLapTip")}>{t("setups.bestLap")}</Tip>
                </TableHead>
                <TableHead className="px-3 py-1.5 text-right font-medium">
                  <Tip content={t("lab.stats.colTip")}>{t("lab.stats.col")}</Tip>
                </TableHead>
                <TableHead className="px-3 py-1.5 text-left font-medium">
                  <Tip content={t("setups.sourceLabelTip")}>{t("setups.sourceLabel")}</Tip>
                </TableHead>
                <TableHead className="px-3 py-1.5 text-right font-medium">
                  <Tip content={t("setups.modifiedTip")}>{t("setups.modified")}</Tip>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, idx) => (
                <TableRow
                  key={r.setup.id}
                  onClick={() => navigate(`/setups/${r.setup.id}`)}
                  className={cn(
                    "group border-b border-border/40 last:border-0 cursor-pointer hover:bg-accent/40 transition-colors",
                    idx % 2 === 1 && "bg-muted/30"
                  )}
                >
                  {/* Même œil que la liste des séances : la ligne entière ouvre le setup. */}
                  <TableCell className="px-2 py-1.5">
                    <div className="mx-auto flex h-5 w-5 items-center justify-center rounded-md bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                      <Eye className="h-3 w-3" />
                    </div>
                  </TableCell>
                  <TableCell className="px-3 py-1.5">
                    <ClassBadge carClass={r.carClass} size="sm" />
                  </TableCell>
                  <TableCell className="px-1 py-1.5">
                    <CarLogo carName={r.car} className="h-3.5 w-auto object-contain opacity-80" />
                  </TableCell>
                  <TableCell className="px-2 py-1.5 font-semibold truncate" title={r.car}>
                    {r.car}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 font-mono text-xs truncate" title={r.setup.name.replace(/\.svm$/i, "")}>
                    {r.setup.name.replace(/\.svm$/i, "")}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-xs">{typeLabel(r.setup.setup_type, t)}</TableCell>
                  <TableCell className="px-3 py-1.5 text-right font-mono text-xs tabular-nums">
                    {r.setup.best_lap != null ? formatTime(r.setup.best_lap) : <span className="text-muted-foreground/40">—</span>}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-right text-xs tabular-nums whitespace-nowrap">
                    <DrivenCell st={stats.get(r.setup.id)} />
                  </TableCell>
                  <TableCell className="px-3 py-1.5 whitespace-nowrap">
                    <SourceBadge source={r.setup.source} />
                    {shared.has(sharedKey(r.circuit, r.setup.name)) && (
                      <Tip content={t("lab.share.sharedTip")}>
                        <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-sky-500/45 bg-sky-500/15 px-1.5 py-px text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                          <Users className="h-3 w-3" />
                          {t("lab.share.sharedBadge", { version: shared.get(sharedKey(r.circuit, r.setup.name)) })}
                        </span>
                      </Tip>
                    )}
                  </TableCell>
                  <TableCell className="px-3 py-1.5 text-right text-xs text-muted-foreground whitespace-nowrap">
                    {r.setup.updated_at}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

// ── Vue par circuit (miroir de CarView, une carte par voiture) ───────────────

function CircuitView({
  groups,
  activeCircuit,
  setActiveCircuit,
  selectedSetupId,
  setSelectedSetupId,
  navigate,
  onDeleted,
  stats,
}: {
  onDeleted: () => void;
  groups: SetupGroup[];
  activeCircuit: string | null;
  setActiveCircuit: (c: string) => void;
  selectedSetupId: number | null;
  setSelectedSetupId: (id: number | null) => void;
  navigate: (path: string) => void;
  stats: Map<number, SetupStats>;
}) {
  const { t } = useTranslation();

  // Liste de tous les circuits trouvés, avec compteur total de setups.
  const circuitsList = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of groups) {
      for (const tr of g.tracks) {
        map.set(tr.name, (map.get(tr.name) ?? 0) + tr.setups.length);
      }
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, count]) => ({ name, count }));
  }, [groups]);

  // Auto-sélection du 1er circuit si aucun n'est actif (ou si celui retenu de la
  // visite précédente n'a plus de setup).
  useEffect(() => {
    if (circuitsList.length > 0 && !circuitsList.some((c) => c.name === activeCircuit)) {
      setActiveCircuit(circuitsList[0].name);
    }
  }, [activeCircuit, circuitsList, setActiveCircuit]);

  // Voitures ayant des setups sur le circuit actif.
  const cars = useMemo(() => {
    if (!activeCircuit) return [];
    return groups
      .map((g) => ({ g, track: g.tracks.find((tr) => tr.name === activeCircuit) }))
      .filter((x): x is { g: SetupGroup; track: SetupGroup["tracks"][number] } => !!x.track)
      .sort((a, b) => classOrder(a.g.car_class) - classOrder(b.g.car_class) || a.g.car.localeCompare(b.g.car));
  }, [groups, activeCircuit]);
  const ordered = useMemo(() => cars.flatMap((x) => sortSetups(x.track.setups)), [cars]);
  useDefaultSelection(ordered, selectedSetupId, setSelectedSetupId);

  // Setup group « virtuel » pour permettre à QuickView de retrouver le
  // résumé d'un setup sélectionné dans les cartes du circuit.
  const virtualGroup = useMemo<SetupGroup | null>(() => {
    if (!activeCircuit) return null;
    const setups: SetupSummary[] = [];
    for (const g of groups) {
      const tr = g.tracks.find((t) => t.name === activeCircuit);
      if (tr) setups.push(...tr.setups);
    }
    return {
      car: activeCircuit,
      car_class: "",
      tracks: [{ name: activeCircuit, setups }],
    };
  }, [groups, activeCircuit]);

  const sections = [
    {
      items: circuitsList.map((c) => ({
        key: c.name,
        text: c.name,
        count: c.count,
        label: (
          <>
            <TrackFlag track={c.name} />
            <span className="truncate">{c.name}</span>
          </>
        ),
      })),
    },
  ];
  return (
    <BrowseLayout
      side={<SideList sections={sections} activeKey={activeCircuit} onPick={setActiveCircuit} placeholder={t("setups.searchCircuit")} />}
      main={
        <>
          {activeCircuit && (
            <Hero
              title={activeCircuit}
              setups={ordered.length}
              other={cars.length}
              otherKey="setups.countCars"
              best={bestOf(ordered)}
              lead={<TrackFlag track={activeCircuit} className="h-5 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />}
            />
          )}
          {cars.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">{t("setups.matrixEmptyCircuit")}</CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {cars.map(({ g, track }) => (
                <ComboCard
                  key={groupKey(g)}
                  header={
                    <>
                      <CarLogo carName={g.car} className="h-4 w-5 shrink-0 object-contain opacity-80" />
                      <span className="truncate">{g.car}</span>
                      <ClassBadge carClass={g.car_class} solid />
                    </>
                  }
                  setups={track.setups}
                  selectedId={selectedSetupId}
                  onSelect={setSelectedSetupId}
                  onOpen={(id) => navigate(`/setups/${id}`)}
                  stats={stats}
                />
              ))}
            </div>
          )}
        </>
      }
      quick={<QuickView setupId={selectedSetupId} allSetups={virtualGroup} navigate={navigate} onDeleted={onDeleted} />}
    />
  );
}
