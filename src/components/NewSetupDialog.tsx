import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, CircleDashed, FilePlus2, Lightbulb, Plus, RefreshCw, Search, Settings, Trophy, Wand2, X } from "lucide-react";
import { ChoiceCards } from "@/components/ui/choice-cards";
import type { CoachSetupAsk } from "@/routes/Coach";
import { hasNeutralBase, neutralBaseCircuits, sameCar } from "@/lib/ai/coachSetup";
import { analysisTarget } from "@/lib/ai/analysisTarget";
import { testConnection } from "@/lib/ai/coach";
import { markProviderTested } from "@/lib/ai/providerTested";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import {
  setups as setupsApi,
  type SetupEntry,
  type SetupGroup,
  type SetupSessionMatch,
} from "@/lib/api";
import { formatTime, formatDateTime, cn } from "@/lib/utils";
import { CarImage } from "@/components/CarImage";
import { ClassBadge } from "@/components/ClassBadge";
import { TrackFlag } from "@/components/TrackFlag";
import {
  getCachedLmuCars,
  getCachedLmuCircuits,
  getLmuTrackFolders,
  mergeTrackFolders,
  LMU_CAR_CATEGORY_LABELS,
  CAR_CLASS_COLORS,
  vehicleClassForCar,
  type LmuCarCategory,
} from "@/lib/staticData";

/**
 * Modale « Nouveau setup ». Calquée sur la V1 (Meta : Nom * + Type +
 * Circuit + Notes + lien session). Émet `onCreated` à la création réussie ;
 * le parent décide de la navigation (redirection vers la fiche en mode
 * édition).
 * Choix « Avec le Coach IA » / « Setup vide » toujours proposé. Avec le coach : la
 * voiture et le circuit sont choisis ici, le profil sous sa réponse ; l'IA doit être
 * configurée (sinon lien vers ses réglages) et son modèle doit répondre (petit appel
 * de test, gardé quelques minutes) avant d'ouvrir la page Coach.
 */

/** Derniers tests du modèle par fournisseur + modèle (évite un appel à chaque ouverture). */
const aiChecks = new Map<string, { ok: boolean; error?: string; at: number }>();
const AI_CHECK_TTL = 5 * 60_000;

export function NewSetupDialog({
  lmuPath,
  groups,
  initialCar,
  coachReady,
  onCoach,
  onOpenAiConfig,
  onClose,
  onCreated,
}: {
  lmuPath: string | null;
  groups: SetupGroup[];
  /** Voiture affichée par la page (vue par voiture), présélectionnée si elle est au catalogue. */
  initialCar?: string | null;
  /** Coach IA configuré (activé, modèle choisi, clé si besoin). */
  coachReady: boolean;
  /** Création confiée au coach (page Coach, demande envoyée d'office). */
  onCoach: (ask: CoachSetupAsk) => void;
  /** Ouvre les réglages de l'IA (coach pas configuré). */
  onOpenAiConfig: () => void;
  onClose: () => void;
  onCreated: (entry: SetupEntry) => void;
}) {
  const { t } = useTranslation();

  // Catalogue circuits : statique LMU + circuits déjà présents en garage.
  const LMU_CARS = getCachedLmuCars();
  const LMU_CIRCUITS = getCachedLmuCircuits();
  // Une seule entrée par voiture : la version Evo remplace l'ancienne (mêmes fichiers de
  // setup, `sameCar` les confond déjà).
  const CAR_CHOICES = LMU_CARS.filter(
    (c) => !LMU_CARS.some((o) => o !== c && o.category === c.category && o.model.length > c.model.length && sameCar(o.model, c.model)),
  );

  const [mode, setMode] = useState<"coach" | "blank">(coachReady ? "coach" : "blank");
  const [name, setName] = useState("");
  const [circuit, setCircuit] = useState("");
  const [car, setCar] = useState(() =>
    initialCar ? (CAR_CHOICES.find((c) => c.model === initialCar) ?? CAR_CHOICES.find((c) => sameCar(c.model, initialCar)))?.model ?? "" : "",
  );
  const [type, setType] = useState<"Qualif" | "Course" | "Autres">("Autres");
  const [notes, setNotes] = useState("");
  const [linkedSessionId, setLinkedSessionId] = useState<number | null>(null);

  const [sessionSearchOpen, setSessionSearchOpen] = useState(false);
  const [sessionSearchResults, setSessionSearchResults] = useState<
    SetupSessionMatch[]
  >([]);
  const [sessionSearching, setSessionSearching] = useState(false);

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coachMode = mode === "coach";

  // Mode coach : le modèle choisi doit répondre (clé acceptée, modèle existant, Ollama
  // lancé…), sinon la page Coach s'ouvrirait sur une erreur.
  const target = coachReady ? analysisTarget() : null;
  const aiKey = target ? `${target.provider.id}|${target.model}` : "";
  const [ai, setAi] = useState<{ state: "idle" | "checking" | "ok" | "fail"; error?: string }>({ state: "idle" });
  const [aiRetry, setAiRetry] = useState(0);
  useEffect(() => {
    if (!coachMode || !target) {
      setAi({ state: "idle" });
      return;
    }
    const cached = aiChecks.get(aiKey);
    if (cached && Date.now() - cached.at < AI_CHECK_TTL && aiRetry === 0) {
      setAi({ state: cached.ok ? "ok" : "fail", error: cached.error });
      return;
    }
    let alive = true;
    setAi({ state: "checking" });
    testConnection(target.provider, target.model, target.apiKey, t)
      .then((r) => {
        aiChecks.set(aiKey, { ...r, at: Date.now() });
        markProviderTested(target.provider.id, target.apiKey, r.ok);
        if (alive) setAi({ state: r.ok ? "ok" : "fail", error: r.error });
      })
      .catch((e) => alive && setAi({ state: "fail", error: String(e) }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachMode, aiKey, aiRetry]);

  // Mode coach : le préréglage neutre « LM » de ce combo doit exister, sinon le coach
  // ne pourrait rien préparer ; la page Coach ne s'ouvre pas et la fenêtre dit quoi faire.
  const [base, setBase] = useState<"idle" | "checking" | "ok" | "missing">("idle");
  const [recheck, setRecheck] = useState(0);
  useEffect(() => {
    const lmuCar = LMU_CARS.find((c) => c.model === car);
    if (!coachMode || !lmuCar || !circuit) {
      setBase("idle");
      return;
    }
    let alive = true;
    setBase("checking");
    hasNeutralBase(lmuCar.model, vehicleClassForCar(lmuCar), circuit)
      .then((ok) => alive && setBase(ok ? "ok" : "missing"))
      .catch(() => alive && setBase("missing"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachMode, car, circuit, recheck]);

  // Mode coach : circuits où la voiture choisie a déjà sa base « LM » (repère à droite de la liste).
  const [baseCircuits, setBaseCircuits] = useState<Set<string> | null>(null);
  useEffect(() => {
    const lmuCar = LMU_CARS.find((c) => c.model === car);
    if (!coachMode || !lmuCar) {
      setBaseCircuits(null);
      return;
    }
    let alive = true;
    neutralBaseCircuits(lmuCar.model, vehicleClassForCar(lmuCar))
      .then((s) => alive && setBaseCircuits(s))
      .catch(() => alive && setBaseCircuits(null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachMode, car, recheck]);

  // Dossiers de circuits du jeu (`Settings/<circuit>`), là où le setup est écrit : ceux connus
  // du jeu (même pas encore créés sur ce PC) + ceux du disque. Catalogue en secours.
  const [folders, setFolders] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void Promise.all([
      getLmuTrackFolders().catch(() => [] as string[]),
      lmuPath ? setupsApi.trackFolders(lmuPath).catch(() => [] as string[]) : Promise.resolve([] as string[]),
    ]).then(([known, disk]) => alive && setFolders(mergeTrackFolders(known, disk)));
    return () => {
      alive = false;
    };
  }, [lmuPath]);

  const circuitOptions = mergeTrackFolders(
    folders.length ? folders : LMU_CIRCUITS,
    groups.flatMap((g) => g.tracks.map((tr) => tr.name)),
  );

  /** Cherche les sessions du joueur compatibles avec la voiture choisie. */
  async function searchLinkSessions() {
    if (!car) return;
    setSessionSearching(true);
    try {
      const lmuCar = LMU_CARS.find((c) => c.model === car);
      const carName = lmuCar ? lmuCar.model : car;
      // Filtre voiture ET circuit (si renseigné). Le matching circuit est
      // tolérant côté backend (normalisation lowercase sans espaces, LIKE
      // bidirectionnel sur track ET track_course) car le nom du dossier
      // (« Imola ») peut différer du nom XML officiel.
      const results = await setupsApi.searchSessionsForSetup(
        carName,
        circuit.trim() || null
      );
      setSessionSearchResults(results);
      setSessionSearchOpen(true);
    } catch (e) {
      setError(String(e));
    } finally {
      setSessionSearching(false);
    }
  }

  const linkedSummary = linkedSessionId
    ? sessionSearchResults.find((r) => r.session_id === linkedSessionId) ?? null
    : null;

  /** Création confiée au coach : il prépare le setup depuis le préréglage neutre du jeu. */
  function startCoach() {
    const lmuCar = LMU_CARS.find((c) => c.model === car);
    if (!lmuCar || !circuit || base !== "ok" || ai.state !== "ok") return;
    onCoach({
      question: t("lab.coachSetup.askCar", { car: lmuCar.model }),
      forced: { car: lmuCar.model, carClass: vehicleClassForCar(lmuCar), circuit },
    });
  }

  async function handleSubmit() {
    if (coachMode) return startCoach();
    if (!name.trim() || !circuit.trim() || !car || !lmuPath) return;
    setCreating(true);
    setError(null);
    try {
      const lmuCar = LMU_CARS.find((c) => c.model === car);
      const vehicleClass = lmuCar ? vehicleClassForCar(lmuCar) : car;
      const entry = await setupsApi.create(
        lmuPath,
        circuit.trim(),
        name.trim(),
        vehicleClass,
        type,
        notes.trim() || undefined,
        linkedSessionId
      );
      onCreated(entry);
    } catch (e) {
      setError(String(e));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Modal label={t("setups.newSetup")} onClose={onClose} className="p-4">
      <ModalCard size="md" className="max-w-2xl">
        <ModalHeader icon={Plus} title={t("setups.newSetup")} onClose={onClose} />
        <ModalBody className="space-y-4">
          <ChoiceCards<"coach" | "blank">
            title={t("lab.coachSetup.newHow")}
            value={mode}
            onChange={setMode}
            columns={2}
            cards={[
              { value: "coach", title: t("lab.coachSetup.newCoach"), desc: t("lab.coachSetup.newCoachDesc"), icon: Wand2, tag: t("lab.coachSetup.newCoachTag") },
              { value: "blank", title: t("lab.coachSetup.newBlank"), desc: t("setups.newSetupDesc"), icon: FilePlus2 },
            ]}
            />

          {coachMode && !coachReady && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">{t("lab.coachSetup.aiOffTitle")}</p>
                  <p className="text-xs text-muted-foreground">{t("lab.coachSetup.aiOffWhy")}</p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={onOpenAiConfig}>
                <Settings className="h-3 w-3" />
                {t("lab.coachSetup.aiOffGo")}
              </Button>
            </div>
          )}
          {coachMode && target && ai.state === "checking" && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <RefreshCw className="h-3 w-3 animate-spin" />
              {t("lab.coachSetup.aiTesting", { model: target.model })}
            </p>
          )}
          {coachMode && target && ai.state === "ok" && (
            <p className="flex items-center gap-1.5 text-xs text-success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t("lab.coachSetup.aiOk", { model: target.model })}
            </p>
          )}
          {coachMode && target && ai.state === "fail" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">{t("lab.coachSetup.aiFail", { model: target.model })}</p>
                  {ai.error && <p className="text-xs text-muted-foreground">{ai.error}</p>}
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => setAiRetry((n) => n + 1)}>
                  <RefreshCw className="h-3 w-3" />
                  {t("lab.coachSetup.baseRecheck")}
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={onOpenAiConfig}>
                  <Settings className="h-3 w-3" />
                  {t("lab.coachSetup.aiOffGo")}
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("setups.car")}
            </div>
            <Select
              value={car}
              onValueChange={setCar}
              ariaLabel={t("setups.car")}
              className="w-full px-3"
              // Pastille de la couleur de la catégorie devant chaque voiture.
              decorate={(v) => {
                const cat = LMU_CARS.find((c) => c.model === v)?.category;
                const color = cat ? CAR_CLASS_COLORS[LMU_CAR_CATEGORY_LABELS[cat]]?.color : undefined;
                return color ? <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} /> : null;
              }}
              options={[
                { value: "", label: t("setups.selectCar") },
                ...(["hyper", "lmp2", "lmp3", "gt3", "gte", "innovative"] as LmuCarCategory[]).map(
                  (cat) => ({
                    label: LMU_CAR_CATEGORY_LABELS[cat],
                    labelNode: <ClassBadge carClass={LMU_CAR_CATEGORY_LABELS[cat]} />,
                    options: CAR_CHOICES.filter((c) => c.category === cat).map((c) => ({
                      value: c.model,
                      label: c.model,
                    })),
                  })
                ),
              ]}
            />
            {car && (
              <CarImage
                carName={car}
                className="mt-1 h-10 w-auto max-w-[170px] self-end object-contain opacity-80 [mask-image:linear-gradient(to_right,transparent,black_18%)]"
              />
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("setups.circuitFolder")}
            </div>
            <Select
              value={circuit}
              onValueChange={setCircuit}
              ariaLabel={t("setups.circuitFolder")}
              className="w-full px-3"
              decorate={(v) => (v ? <TrackFlag track={v} /> : null)}
              options={[
                { value: "", label: t("setups.selectCircuit") },
                ...circuitOptions.map((c) => ({
                  value: c,
                  label: c,
                  hint: baseCircuits ? (
                    baseCircuits.has(c.toLowerCase()) ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("lab.coachSetup.baseHave")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <CircleDashed className="h-3.5 w-3.5" />
                        {t("lab.coachSetup.baseNeed")}
                      </span>
                    )
                  ) : undefined,
                })),
              ]}
            />
          </div>

          {coachMode && base === "checking" && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <RefreshCw className="h-3 w-3 animate-spin" />
              {t("lab.coachSetup.baseChecking")}
            </p>
          )}
          {coachMode && base === "missing" && (
            <div className="space-y-3 rounded-lg border border-warning/40 bg-warning/10 p-4">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold">{t("lab.coachSetup.baseMissingTitle")}</p>
                  <p className="text-xs text-muted-foreground">{t("lab.coachSetup.baseMissingWhy", { car, circuit })}</p>
                </div>
              </div>
              <ol className="space-y-2 pl-1">
                {[
                  t("lab.coachSetup.baseStep1", { car, circuit }),
                  t("lab.coachSetup.baseStep2"),
                  t("lab.coachSetup.baseStep3"),
                ].map((step, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-warning text-[11px] font-bold text-white">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-warning/30 pt-3">
                <p className="text-xs text-muted-foreground">{t("lab.coachSetup.baseThen")}</p>
                <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => setRecheck((n) => n + 1)}>
                  <RefreshCw className="h-3 w-3" />
                  {t("lab.coachSetup.baseRecheck")}
                </Button>
              </div>
            </div>
          )}

          {!coachMode && (<>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-setup-name" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                {t("setups.newName")}
              </label>
              <Input
                id="new-setup-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="MonSetup_Spa"
                className="font-mono text-sm"
                onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                {t("setups.newType")}
              </div>
              <Select
                value={type}
                onValueChange={(v) =>
                  setType(v as "Qualif" | "Course" | "Autres")
                }
                ariaLabel={t("setups.newType")}
                className="w-full px-3"
                options={[
                  { value: "Qualif", label: t("setups.typeQualif") },
                  { value: "Course", label: t("setups.typeRace") },
                  { value: "Autres", label: t("setups.typeOther") },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-setup-notes" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("setups.newNotes")}
            </label>
            <textarea
              id="new-setup-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder={t("setups.newNotesPlaceholder")}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          {/* Lien vers une session (best lap) */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                {t("setups.linkedSession")}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={searchLinkSessions}
                disabled={!car || sessionSearching}
              >
                {sessionSearching ? (
                  <RefreshCw className="h-3 w-3 animate-spin" />
                ) : (
                  <Search className="h-3 w-3" />
                )}
                {t("setups.searchLink")}
              </Button>
            </div>
            {linkedSummary ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/5 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="h-3.5 w-3.5 text-primary shrink-0" />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-medium truncate">
                      {linkedSummary.track}
                      {linkedSummary.track_course &&
                        ` · ${linkedSummary.track_course}`}
                    </p>
                    <p className="text-muted-foreground font-mono">
                      {formatTime(linkedSummary.best_lap ?? 0)} ·{" "}
                      {formatDateTime(linkedSummary.timestamp)} ·{" "}
                      {linkedSummary.session_type}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0"
                  onClick={() => setLinkedSessionId(null)}
                  title={t("setups.unlinkSession")}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <p className="text-xs italic text-muted-foreground">
                {car
                  ? t("setups.noLinkedSession")
                  : t("setups.linkPickCarFirst")}
              </p>
            )}
            {sessionSearchOpen && sessionSearchResults.length > 0 && (
              <div className="mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-background/60">
                {sessionSearchResults.map((r) => {
                  const selected = r.session_id === linkedSessionId;
                  return (
                    <button
                      key={r.session_id}
                      type="button"
                      onClick={() => {
                        setLinkedSessionId(r.session_id);
                        setSessionSearchOpen(false);
                      }}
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
            {sessionSearchOpen &&
              sessionSearchResults.length === 0 &&
              !sessionSearching && (
                <p className="text-xs italic text-muted-foreground">
                  {t("setups.noSessionsFound")}
                </p>
              )}
          </div>

          </>)}

          {error && <p className="text-xs text-destructive">{error}</p>}
        </ModalBody>

        <ModalFooter>
            <Button variant="outline" size="sm" onClick={onClose}>
              {t("config.cancel")}
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              onClick={handleSubmit}
              disabled={
                coachMode
                  ? !car || !circuit || base !== "ok" || ai.state !== "ok"
                  : !name.trim() ||
                    !circuit.trim() ||
                    !car ||
                    creating ||
                    !lmuPath
              }
            >
              {coachMode ? (
                <Wand2 className="h-3.5 w-3.5" />
              ) : creating ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {coachMode ? t("lab.coachSetup.newCoachGo") : t("setups.createSetup")}
            </Button>
        </ModalFooter>
      </ModalCard>
    </Modal>
  );
}
