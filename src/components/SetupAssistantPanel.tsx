import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, CheckCircle2, FlaskConical, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { garageBoundsFor } from "@/lib/setupBounds";
import { isTauri, setups as setupsApi, type RestSettingBound, type SetupEntry, type SetupSessionMatch, type SvmFile } from "@/lib/api";
import { paramLabel } from "@/lib/setupParams";
import { applyStep, appliedDelta, COOLING_LEVERS, PHASED, recommend, stepsFor, unknownLevers, type LosingMoves, type Phase, type Recommendation, type Regime, type Severity, type Symptom } from "@/lib/setupAssistant";
import { learnableEntries, learnForCar, svmOfEntry, type NotchTable } from "@/lib/setupNotches";
import { usePageState } from "@/lib/usePageState";
import { applyToWorkingVersion, parentId } from "@/lib/setupVersion";
import { adviceFollowList, losingMoves, recordSetupAdvice, signedGain } from "@/lib/setupAdvice";
import { UnknownNotchesNote } from "@/components/UnknownNotchesNote";
import { ChassisMeasuresPanel } from "@/components/ChassisMeasuresPanel";
import { formatTime } from "@/lib/utils";
import { toastError, toastSuccess } from "@/stores/dialogs";

const SYMPTOMS: Symptom[] = ["understeer", "oversteer", "brakeInstability", "frontLocking", "wheelLocking", "bottoming", "kerbs", "topSpeed", "lowGrip"];

/**
 * Assistant setup : symptôme → un réglage à la fois, d'un cran, écrit dans une
 * NOUVELLE version du setup (jamais d'écrasement), avec la lignée dans les
 * notes. Puis verdict : ressenti du pilote + chrono mesuré (sessions liées).
 */
export function SetupAssistantPanel({ entry, svm, notes, onNotes }: { entry: SetupEntry; svm: SvmFile; notes: string | null; onNotes: () => void }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [symptom, setSymptom] = usePageState<Symptom>("setupAssistant.symptom", "understeer");
  const [phase, setPhase] = usePageState<Phase>("setupAssistant.phase", "entry");
  const [regime, setRegime] = usePageState<Regime>("setupAssistant.regime", "slow");
  const [severity, setSeverity] = usePageState<Severity>("setupAssistant.severity", "light");
  /** Conseil affiché après un verdict (« essaie le suivant », « décris le nouveau problème »). */
  const [hint, setHint] = useState<string | null>(null);
  const [bounds, setBounds] = useState<RestSettingBound[] | null>(null);
  const [table, setTable] = useState<NotchTable | undefined>(undefined);
  const [losing, setLosing] = useState<LosingMoves | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  // Limites réelles des réglages, si le pont REST vient de les lire (joueur en
  // piste). Ouvrir ce panneau n'interroge jamais le jeu.
  // Autre setup ouvert dans la même fiche : rien de l'ancien ne sert au nouveau, et une
  // réponse tardive de l'ancien ne l'écrase pas.
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    setBounds(null);
    setTable(undefined);
    void garageBoundsFor(entry.car, svm)
      .then((b) => alive && setBounds(b))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [entry.id, entry.car, svm]);

  // Table des crans de la voiture : retrouve l'index des réglages restés « par
  // défaut » (le fichier n'en garde que l'affichage), sinon ils seraient ignorés.
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    void (async () => {
      const others = await setupsApi.entries(entry.car).catch(() => []);
      const t = await learnForCar(svm, learnableEntries(others).map(svmOfEntry), bounds, entry.source !== "app").catch(() => undefined);
      if (alive) setTable(t);
    })();
    return () => {
      alive = false;
    };
  }, [svm, entry.car, entry.source, bounds]);

  // Réglages déjà essayés ici et plus lents : proposés après les autres.
  useEffect(() => {
    let alive = true;
    setLosing(undefined);
    void adviceFollowList().then((l) => alive && setLosing(losingMoves(l, entry.car, entry.circuit)));
    return () => {
      alive = false;
    };
  }, [entry.id, entry.car, entry.circuit]);

  const recs = useMemo(() => recommend(svm, symptom, phase, regime, bounds, 3, table, losing), [svm, symptom, phase, regime, bounds, table, losing]);
  const unknown = useMemo(() => unknownLevers(svm, table), [svm, table]);
  const symptomLabel = t(`setupAssistant.symptom.${symptom}`) + (PHASED.includes(symptom) ? ` · ${t(`setupAssistant.phase.${phase}`)}` : "") + ` · ${t(`setupAssistant.regime.${regime}`)}`;

  const tryLever = async (r: Recommendation) => {
    setBusy(true);
    try {
      const steps = stepsFor(severity);
      const patches = applyStep(svm, r, steps);
      // La note dit les crans vraiment écrits (près d'une butée, « +2 » n'en écrit qu'un).
      const done = appliedDelta(patches, r.values) || r.dir * steps;
      const sign = `${done > 0 ? "+" : "−"}${Math.abs(done)}`;
      // Suivi : noté avant l'écriture (empreinte du setup tel qu'il était).
      await recordSetupAdvice({ entry, svm, patches, source: "assistant" });
      // Version de travail pas encore roulée : modifiée sur place ; sinon nouvelle version.
      const { setup, reused } = await applyToWorkingVersion({
        entry,
        patches,
        label: `${paramLabel(r.values[0].key)} ${sign} (${symptomLabel})`,
        notes,
      });
      const name = setup.name.replace(/\.svm$/i, "");
      if (reused) {
        toastSuccess(t("setupAssistant.updated", { name }));
        onNotes();
      } else {
        toastSuccess(t("setupAssistant.created", { name }));
        navigate(`/setups/${setup.id}`);
      }
    } catch (e) {
      toastError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const verdict = async (v: "better" | "same" | "worse" | "solvedOther") => {
    const line = `${t("setupAssistant.verdictNote")} : ${t(`setupAssistant.v.${v}`)} (${new Date().toISOString().slice(0, 10)})`;
    try {
      await setupsApi.setNotes(entry.id, notes ? `${notes}\n${line}` : line);
      onNotes();
      // Suite de la boucle : même problème → réglage suivant de la liste ;
      // réglé mais un autre apparaît → décrire le nouveau (la lignée continue).
      setHint(
        v === "same"
          ? t("setupAssistant.hintSame")
          : v === "solvedOther"
            ? t("setupAssistant.hintOther")
            : v === "worse"
              ? t("setupAssistant.hintWorse")
              : null,
      );
    } catch (e) {
      toastError(String(e));
    }
  };

  const parent = parentId(notes);

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-xs text-muted-foreground">{t("setupAssistant.intro")}</p>
      <ChassisMeasuresPanel
        onUse={(m) => {
          setSymptom(m.symptom);
          setPhase(m.phase);
          setRegime(m.regime);
          setSeverity(m.severity);
        }}
      />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Select
          value={symptom}
          onValueChange={(v) => setSymptom(v as Symptom)}
          ariaLabel={t("setupAssistant.symptomLabel")}
          options={SYMPTOMS.map((s) => ({ value: s, label: t(`setupAssistant.symptom.${s}`) }))}
        />
        <Select
          value={phase}
          disabled={!PHASED.includes(symptom)}
          onValueChange={(v) => setPhase(v as Phase)}
          ariaLabel={t("setupAssistant.phaseLabel")}
          options={(["entry", "mid", "exit"] as Phase[]).map((p) => ({ value: p, label: t(`setupAssistant.phase.${p}`) }))}
        />
        <Select
          value={regime}
          onValueChange={(v) => setRegime(v as Regime)}
          ariaLabel={t("setupAssistant.regimeLabel")}
          options={(["slow", "medium", "fast"] as Regime[]).map((r) => ({ value: r, label: t(`setupAssistant.regime.${r}`) }))}
        />
        <Select
          value={severity}
          onValueChange={(v) => setSeverity(v as Severity)}
          ariaLabel={t("setupAssistant.severityLabel")}
          options={(["light", "strong"] as Severity[]).map((s) => ({ value: s, label: t(`setupAssistant.sev.${s}`) }))}
        />
      </div>

      <UnknownNotchesNote levers={unknown} />
      {recs.length === 0 ? (
        !unknown.length && <p className="text-muted-foreground">{t("setupAssistant.none")}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {recs.map((r, i) => (
            <li key={r.lever} className="flex items-center gap-3 rounded-md border border-border/60 p-2.5">
              <span className="text-xs font-bold text-primary w-5 shrink-0">{i + 1}</span>
              {r.dir > 0 ? <ArrowUp className="h-4 w-4 text-primary shrink-0" /> : <ArrowDown className="h-4 w-4 text-primary shrink-0" />}
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {t(`setupAssistant.lever.${r.lever}`)} — {t(r.dir > 0 ? "setupAssistant.up" : "setupAssistant.down")}
                </div>
                <div className="text-xs text-muted-foreground truncate">
                  {r.values.map((v) => `${paramLabel(v.key)} ${v.index}${v.display ? ` (${v.display})` : ""}${r.max != null ? ` / ${r.max}` : ""}`).join(" · ")}
                  {r.inferred && <span title={t("setupAssistant.inferredHint")}> · {t("setupAssistant.inferred")}</span>}
                </div>
                {COOLING_LEVERS.has(r.lever) && r.dir > 0 && (
                  <div className="text-xs text-amber-600">{t("setupAssistant.coolingHint")}</div>
                )}
                {r.lostS != null && (
                  <div className="text-xs text-amber-600">{t("setupAssistant.alreadyLost", { gain: signedGain(r.lostS, i18n.language) })}</div>
                )}
              </div>
              {r.atLimit ? (
                <span className="inline-flex items-center gap-1 text-xs text-amber-600 shrink-0">
                  <Lock className="h-3.5 w-3.5" />
                  {t("setupAssistant.atLimit")}
                </span>
              ) : (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void tryLever(r)}>
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5 mr-1" />}
                  {t("setupAssistant.try")}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-muted-foreground">{t("setupAssistant.oneAtATime")}</p>

      <div className="border-t border-border/60 pt-3 flex flex-col gap-2">
        <h4 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">{t("setupAssistant.verdictTitle")}</h4>
        <ul className="text-xs text-muted-foreground list-disc pl-5">
          <li>{t("setupAssistant.check1")}</li>
          <li>{t("setupAssistant.check2")}</li>
          <li>{t("setupAssistant.check3")}</li>
        </ul>
        {parent != null && <MeasuredVerdict parentId={parent} entry={entry} />}
        <div className="flex flex-wrap gap-2">
          {(["better", "same", "worse", "solvedOther"] as const).map((v) => (
            <Button key={v} size="sm" variant="outline" onClick={() => void verdict(v)}>
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
              {t(`setupAssistant.v.${v}`)}
            </Button>
          ))}
        </div>
        {hint && <p className="text-xs text-primary">{hint}</p>}
      </div>
    </div>
  );
}

/** Meilleur tour et secteurs des sessions liées : version précédente vs celle-ci. */
function MeasuredVerdict({ parentId, entry }: { parentId: number; entry: SetupEntry }) {
  const { t } = useTranslation();
  const [pair, setPair] = useState<[SetupSessionMatch | null, SetupSessionMatch | null] | null>(null);
  useEffect(() => {
    void (async () => {
      const parent = await setupsApi.get(parentId).catch(() => null);
      const a = parent?.linked_session_id ? await setupsApi.getSessionSummary(parent.linked_session_id).catch(() => null) : null;
      const b = entry.linked_session_id ? await setupsApi.getSessionSummary(entry.linked_session_id).catch(() => null) : null;
      setPair([a, b]);
    })();
  }, [parentId, entry.linked_session_id]);
  if (!pair) return null;
  const [a, b] = pair;
  if (!a?.best_lap || !b?.best_lap) return <p className="text-xs text-muted-foreground">{t("setupAssistant.linkBoth")}</p>;
  const d = b.best_lap - a.best_lap;
  const sec = (x: number | null, y: number | null) => (x && y ? `${y - x > 0 ? "+" : ""}${(y - x).toFixed(3)}` : "—");
  return (
    <p className="text-xs">
      {t("setupAssistant.measured", { a: formatTime(a.best_lap), b: formatTime(b.best_lap), d: `${d > 0 ? "+" : ""}${d.toFixed(3)}` })}{" "}
      <span className="text-muted-foreground">
        S1 {sec(a.best_lap_s1, b.best_lap_s1)} · S2 {sec(a.best_lap_s2, b.best_lap_s2)} · S3 {sec(a.best_lap_s3, b.best_lap_s3)}
      </span>
    </p>
  );
}
