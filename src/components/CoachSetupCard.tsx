/**
 * Carte « setup complet » sous une réponse du Coach IA : le setup que l'app a
 * préparé (`prepareCoachSetup`) à partir de la base neutre du jeu, réglage par réglage, et son enregistrement en
 * un clic comme NOUVEAU fichier du dossier du circuit dans le jeu. Le nom est
 * modifiable ; un nom déjà pris n'écrase jamais rien (le nom libre suivant est
 * annoncé avant l'enregistrement). Sans base neutre, la carte dit comment
 * l'obtenir (préréglage « LM » du jeu chargé une fois).
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, CloudRain, FolderOpen, Loader2, Save, Wand2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { neutralSetups, setups as setupsApi, type SetupEntry } from "@/lib/api";
import { useAppStore } from "@/stores/app";
import { basicGarage, garageCarOf, groupByGarage, type GarageTab } from "@/lib/setupParams";
import { GarageTable } from "@/components/GarageTable";
import { displayOf, isFixedParam } from "@/lib/setupView";
import { inertParams } from "@/lib/setupAudit";
import { paramId } from "@/lib/setupNotches";
import { PROFILES, whyDir, type SetupProfile } from "@/lib/setupProfiles";
import {
  classKey,
  COACH_CLASSES,
  coachSetupChoices,
  draftPatches,
  draftPlan,
  prepareCoachSetup,
  sameCar,
  type CoachSetupChoices,
  type CoachSetupDraft,
} from "@/lib/ai/coachSetup";
import { CAR_CLASS_LABELS } from "@/lib/staticData";
import { baseName, createSetupVersion, freeName, safeSetupName } from "@/lib/setupVersion";
import { recordSetupAdvice } from "@/lib/setupAdvice";
import { cn } from "@/lib/utils";
import { toastError, toastSuccess } from "@/stores/dialogs";

/** Titre des onglets du garage (mêmes libellés que la fiche setup). */
const TAB_KEYS: Record<GarageTab, string> = {
  drivetrain: "setupDetail.tabDrivetrain",
  wheels: "setupDetail.tabWheels",
  suspension: "setupDetail.tabSuspension",
  dampers: "setupDetail.tabDampers",
  chassis: "setupDetail.tabChassis",
  meta: "setupDetail.tabMeta",
};

/**
 * Validation du combo : catégorie, voiture et circuit retenus par l'app, modifiables.
 * Tout changement refait la préparation (`prepareCoachSetup` avec le combo forcé).
 */
function ComboPicker({
  draft,
  disabled,
  onChange,
}: {
  draft: CoachSetupDraft;
  disabled: boolean;
  onChange: (next: { car: string; carClass: string; circuit: string | null }) => void;
}) {
  const { t } = useTranslation();
  const [choices, setChoices] = useState<CoachSetupChoices | null>(null);
  useEffect(() => {
    void coachSetupChoices().then(setChoices);
  }, []);
  const cls = classKey(draft.carClass) ?? "";
  const cars = (choices?.cars ?? []).filter((c) => c.carClass === cls);
  const car = draft.car ? (cars.find((c) => c.car === draft.car) ?? cars.find((c) => sameCar(c.car, draft.car!)))?.car ?? "" : "";
  const circuits = choices?.circuits ?? [];
  const sel = "h-8 w-full rounded-md border border-border bg-background px-2 text-sm disabled:opacity-60";
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t("lab.coachSetup.category")}
        <select
          className={sel}
          disabled={disabled || !choices}
          value={cls}
          onChange={(e) => {
            const first = (choices?.cars ?? []).find((c) => c.carClass === e.target.value);
            if (first) onChange({ car: first.car, carClass: first.carClass, circuit: draft.circuit });
          }}
        >
          {!cls && <option value="">{t("lab.coachSetup.choose")}</option>}
          {COACH_CLASSES.map((k) => (
            <option key={k} value={k}>
              {CAR_CLASS_LABELS[k] ?? k}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t("lab.coachSetup.car")}
        <select
          className={sel}
          disabled={disabled || !choices || !cls}
          value={car}
          onChange={(e) => onChange({ car: e.target.value, carClass: cls, circuit: draft.circuit })}
        >
          {!car && <option value="">{t("lab.coachSetup.choose")}</option>}
          {cars.map((c) => (
            <option key={c.car} value={c.car}>
              {c.car}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t("lab.coachSetup.circuit")}
        <select
          className={sel}
          disabled={disabled || !choices || !car}
          value={draft.circuit ?? ""}
          onChange={(e) => onChange({ car, carClass: cls, circuit: e.target.value || null })}
        >
          {!draft.circuit && <option value="">{t("lab.coachSetup.choose")}</option>}
          {[...new Set([...(draft.circuit ? [draft.circuit] : []), ...circuits])].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function CoachSetupCard({ draft: initial }: { draft: CoachSetupDraft }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<CoachSetupDraft>(initial);
  const [preparing, setPreparing] = useState(false);
  /** « Créer le setup » cliqué mais la base neutre manque toujours pour ce combo. */
  const [stillMissing, setStillMissing] = useState(false);
  const rechoose = async (next: { car: string; carClass: string; circuit: string | null }, create = false) => {
    setPreparing(true);
    setStillMissing(false);
    try {
      const d = await prepareCoachSetup(draft.question, { forced: next });
      if (d) {
        if (create && d.status !== "ok") setStillMissing(true);
        setDraft({ ...d, profile, profileAsked: draft.profileAsked, wet });
        setTaken(d.taken);
      }
    } catch (e) {
      toastError(String(e));
    } finally {
      setPreparing(false);
    }
  };
  const navigate = useNavigate();
  const lmuPath = useAppStore((s) => s.lmuPath);
  const [profile, setProfile] = useState<SetupProfile>(draft.profile);
  const [wet, setWet] = useState(draft.wet);
  const [taken, setTaken] = useState<string[]>(draft.taken);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SetupEntry | null>(null);

  const plan = useMemo(() => draftPlan(draft, profile, wet), [draft, profile, wet]);
  const effective = plan.filter((c) => c.applied !== 0);
  const patches = useMemo(() => draftPatches(plan), [plan]);
  const profileName = `${t(`lab.profiles.p.${profile}`)}${wet ? ` ${t("lab.profiles.wetName")}` : ""}`;
  const suggested = `${draft.car ?? "Setup"} Coach ${profileName}`;
  const [name, setName] = useState<string | null>(null);
  const typed = safeSetupName(name ?? suggested);
  const finalName = freeName(typed, taken);

  // Setup complet : la base avec les crans du plan (les autres réglages tels quels).
  // Les lignes sans effet sur cette voiture (pièce absente, cran unique…) restent
  // visibles mais grisées et ne comptent pas dans le total annoncé.
  const full = useMemo(() => {
    if (!draft.baseSvm) return [];
    const next = new Map(patches.flatMap((s) => s.params.map((p) => [`${s.name}|${p.key}`, p.value] as const)));
    const inert = inertParams(draft.baseSvm, draft.bounds, draft.table);
    return draft.baseSvm.sections
      .map((s) => ({
        name: s.name,
        params: s.params
          .filter((p) => !isFixedParam(p) && /Setting$/.test(p.key))
          .map((p) => {
            const after = next.get(`${s.name}|${p.key}`);
            return { key: p.key, shown: displayOf(p), before: p.value.trim(), after: after ?? null, inert: inert.has(paramId(s.name, p.key)) };
          }),
      }))
      .filter((s) => s.params.length);
  }, [draft.baseSvm, draft.bounds, draft.table, patches]);
  const fullLines = full.reduce((n, s) => n + s.params.length, 0);
  const fullCount = full.reduce((n, s) => n + s.params.filter((p) => !p.inert).length, 0);
  // Setup complet rangé comme au garage : onglet « Basique » puis les onglets du jeu.
  const [fullTab, setFullTab] = useState<GarageTab | "basic">("basic");
  const garageCar = useMemo(() => garageCarOf(draft.baseSvm?.header, draft.car), [draft.baseSvm, draft.car]);
  const fullBlocks = useMemo(() => groupByGarage(full, (p) => p.key, undefined, garageCar).filter((b) => b.tab !== "meta"), [full, garageCar]);
  const fullBasic = useMemo(() => basicGarage(fullBlocks, garageCar), [fullBlocks, garageCar]);
  const fullTabs: (GarageTab | "basic")[] = [...(fullBasic.length ? ["basic" as const] : []), ...fullBlocks.map((b) => b.tab)];
  const shownTab = fullTabs.includes(fullTab) ? fullTab : (fullTabs[0] ?? "basic");
  const fullGroups =
    shownTab === "basic"
      ? fullBasic.map((b) => ({ key: b.id, label: t(`setupDetail.basic.${b.id}`), rows: b.rows }))
      : (fullBlocks.find((b) => b.tab === shownTab)?.groups ?? []).map((g) => ({ key: g.group, label: g.label, rows: g.rows }));

  // Type de setup et pluie : choisis dès le départ, même tant que la base manque.
  const profileBlock = (
    <div className="flex flex-col gap-2">
      <div className="text-xs text-muted-foreground">{t("lab.coachSetup.profileLabel")}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {PROFILES.map((p) => (
          <button
            key={p}
            type="button"
            disabled={!!saved}
            onClick={() => setProfile(p)}
            className={cn(
              "rounded-md border p-2 text-left transition-colors disabled:opacity-60",
              profile === p ? "border-primary bg-primary/10" : "border-border hover:bg-accent/40",
            )}
          >
            <div className="font-semibold">{t(`lab.profiles.p.${p}`)}</div>
            <div className="text-xs text-muted-foreground">{t(`lab.profiles.d.${p}`)}</div>
          </button>
        ))}
      </div>
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="checkbox" checked={wet} disabled={!!saved} onChange={(e) => setWet(e.target.checked)} />
        <CloudRain className="h-4 w-4 text-sky-500" />
        {t("lab.profiles.wet")}
      </label>
    </div>
  );

  if (draft.status !== "ok" || !draft.base || !draft.circuit) {
    const msg =
      draft.status === "noBase"
        ? t("lab.coachSetup.noBase", { car: draft.car ?? "", circuit: draft.circuit ?? "" })
        : draft.status === "noTrack"
          ? t("lab.coachSetup.noTrack")
          : t("lab.coachSetup.noCar");
    return (
      <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
        <div className="mb-1 flex items-center gap-1.5 font-semibold">
          <Wrench className="h-4 w-4 text-amber-500" />
          {t("lab.coachSetup.title")}
        </div>
        <p className="mb-3 text-muted-foreground">{msg}</p>
        <div className="flex flex-col gap-3">
          <ComboPicker draft={draft} disabled={preparing} onChange={(n) => void rechoose(n)} />
          {profileBlock}
          {draft.car && draft.carClass && draft.circuit && (
            <div>
              <Button
                size="sm"
                variant="outline"
                disabled={preparing}
                onClick={() => void rechoose({ car: draft.car!, carClass: draft.carClass!, circuit: draft.circuit }, true)}
              >
                {preparing ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Wand2 className="mr-1 h-3.5 w-3.5" />}
                {t("lab.coachSetup.create")}
              </Button>
              {stillMissing && <p className="mt-2 text-xs text-amber-600">{t("lab.coachSetup.stillMissing")}</p>}
            </div>
          )}
        </div>
      </div>
    );
  }

  const base = draft.base;
  const circuit = draft.circuit;

  const save = async () => {
    setBusy(true);
    try {
      const label = `${t("lab.coachSetup.noteTag")} ${profileName}`;
      const lines = effective.map(
        (c) =>
          `· ${t(`setupAssistant.lever.${c.lever}`)} ${c.applied > 0 ? "+" : "−"}${Math.abs(c.applied)} : ${t(`lab.profiles.why.${c.lever}.${whyDir(c)}`)}`,
      );
      const setupType = profile === "qualif" ? "Qualif" : "Course";
      let copy: SetupEntry;
      if (base.kind === "file" && base.entry) {
        // Suivi : les crans du plan, notés sur le setup de départ.
        if (draft.baseSvm) await recordSetupAdvice({ entry: base.entry, svm: draft.baseSvm, patches, source: "coach" });
        copy = await createSetupVersion({
          entry: base.entry,
          patches,
          name: finalName,
          label,
          notes: null,
          setupType,
          lines,
        });
      } else {
        // Base gardée par l'app : nouveau fichier du jeu, puis les crans du profil.
        copy = await neutralSetups.createFrom(lmuPath, base.circuit, base.name, circuit, finalName, setupType);
        if (patches.length) await setupsApi.update({ id: copy.id, sections: patches });
        await setupsApi.setNotes(copy.id, [`${baseName(copy)} ← ${base.name} : ${label}`, ...lines].join("\n"));
      }
      setSaved(copy);
      setTaken((x) => [...x, copy.name]);
      toastSuccess(t("lab.coachSetup.saved", { name: baseName(copy) }));
    } catch (e) {
      toastError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
      <div>
        <div className="flex items-center gap-1.5 font-semibold">
          <Wrench className="h-4 w-4 text-primary" />
          {t("lab.coachSetup.title")} — {draft.car} · {draft.circuit}
        </div>
        <div className="text-xs text-muted-foreground">
          {/* La base est toujours celle du circuit demandé (filtre de `coachSetup.ts`) :
              aucune branche « base d'un autre circuit » (décision 2026-12-07). */}
          {t("lab.coachSetup.baseSame", { name: base.name })}
        </div>
      </div>
      <ComboPicker draft={draft} disabled={preparing || !!saved} onChange={(n) => void rechoose(n)} />

      {profileBlock}

      {effective.length === 0 ? (
        <p className="text-muted-foreground">{t("lab.coachSetup.noChange")}</p>
      ) : (
        <div>
          <div className="font-garage text-base font-semibold uppercase tracking-wide text-foreground mb-1">
            {t("lab.coachSetup.changes", { count: effective.length })}
          </div>
          <ul className="flex flex-col gap-1.5">
            {plan.map((c) => {
              const v = c.values[0];
              const after = Math.max(0, v.index + c.applied);
              return (
                <li
                  key={c.lever}
                  className={cn("flex items-start gap-2 rounded-md border border-border/60 bg-background/60 p-2", c.applied === 0 && "opacity-50")}
                >
                  {c.wanted > 0 ? (
                    <ArrowUp className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  ) : (
                    <ArrowDown className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {t(`setupAssistant.lever.${c.lever}`)} — {v.index} → {after}
                      {c.top != null ? ` / ${c.top}` : ""}
                      {c.applied !== c.wanted && (
                        <span className="ml-2 text-xs text-amber-600">{t("lab.profiles.limited", { n: Math.abs(c.wanted) })}</span>
                      )}
                      {c.top == null && c.wanted > 0 && c.applied !== 0 && (
                        <span className="ml-2 text-xs text-muted-foreground">{t("lab.coachSetup.topUnknown")}</span>
                      )}
                    </div>
                    <div className="text-xs">{t(`lab.profiles.why.${c.lever}.${whyDir(c)}`)}</div>
                    {c.note && <div className="text-xs text-primary">{t(`lab.profiles.note.${c.note}`)}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">{t("lab.coachSetup.rest")}</p>
        </div>
      )}

      {fullLines > 0 && (
        <details className="rounded-md border border-border/60 bg-background/60 p-2">
          <summary className="cursor-pointer text-xs font-medium">
            {fullCount < fullLines
              ? t("lab.coachSetup.showAllInert", { count: fullCount, total: fullLines })
              : t("lab.coachSetup.showAll", { count: fullCount })}
          </summary>
          {fullCount < fullLines && <p className="mt-1 text-xs text-muted-foreground">{t("lab.coachSetup.inertHint")}</p>}
          <div className="mt-2 flex flex-col gap-2 text-xs">
            <div className="flex flex-wrap gap-1">
              {fullTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFullTab(tab)}
                  className={cn(
                    "rounded-md px-2 py-1 text-micro font-semibold uppercase tracking-wider",
                    tab === shownTab ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-accent/50",
                  )}
                >
                  {t(tab === "basic" ? "setupDetail.tabBasic" : TAB_KEYS[tab])}
                </button>
              ))}
            </div>
            {fullGroups.map((g) => (
              <GarageTable
                key={g.key}
                compact
                title={g.label}
                rows={g.rows}
                inert={(r) => r.item.inert}
                changed={(r) => r.item.after != null && r.item.after !== r.item.before}
                cell={({ item: p }) => (
                  <span className="font-mono">{p.after != null && p.after !== p.before ? `${p.shown} → #${p.after}` : p.shown}</span>
                )}
              />
            ))}
          </div>
        </details>
      )}

      {saved ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-emerald-600">{t("lab.coachSetup.saved", { name: baseName(saved) })}</span>
          <Button size="sm" variant="outline" onClick={() => navigate(`/setups/${saved.id}`)}>
            <FolderOpen className="mr-1 h-3.5 w-3.5" />
            {t("lab.coachSetup.open")}
          </Button>
          {(profile === "race" || profile === "qualif") && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                // Même base, même circuit : l'autre usage, à enregistrer comme un nouveau fichier.
                setProfile(profile === "race" ? "qualif" : "race");
                setName(null);
                setSaved(null);
              }}
            >
              <Wand2 className="mr-1 h-3.5 w-3.5" />
              {t("lab.coachSetup.also", { profile: t(`lab.profiles.p.${profile === "race" ? "qualif" : "race"}`) })}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground" htmlFor="coach-setup-name">
            {t("lab.coachSetup.nameLabel")}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="coach-setup-name"
              className="h-8 max-w-sm"
              value={name ?? suggested}
              onChange={(e) => setName(e.target.value)}
            />
            <Button size="sm" disabled={busy || !typed} onClick={() => void save()}>
              {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1 h-3.5 w-3.5" />}
              {t("lab.coachSetup.save")}
            </Button>
          </div>
          {finalName !== typed && (
            <p className="text-xs text-amber-600">{t("lab.coachSetup.nameTaken", { name: typed, free: finalName })}</p>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("lab.profiles.disclaimer")}</p>
    </div>
  );
}
