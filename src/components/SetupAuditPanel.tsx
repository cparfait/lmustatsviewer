/**
 * Audit IA du setup (opt-in, Config › Atelier) : le pilote dit ce qui le gêne,
 * le Coach IA relit tous les réglages modifiables au garage et propose des
 * changements validés par le moteur. Le pilote applique une proposition seule
 * (bouton de la ligne) ou celles qu'il a cochées : nouvelle version, ou la
 * version de travail elle-même tant qu'elle n'a pas roulé.
 */
import { AiInline } from "@/components/AiAnswer";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowDown, ArrowUp, Check, Loader2, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { garageBoundsFor } from "@/lib/setupBounds";
import { isTauri, setups as setupsApi, type RestSettingBound, type SetupEntry, type SvmFile } from "@/lib/api";
import { chat, checkWritten, friendlyError } from "@/lib/ai/coach";
import { analysisTarget, useAnalysisReady } from "@/lib/ai/analysisTarget";
import { paramLabel } from "@/lib/setupParams";
import { unknownLevers } from "@/lib/setupAssistant";
import { UnknownNotchesNote } from "@/components/UnknownNotchesNote";
import { OllamaModelBanner } from "@/components/OllamaModelBanner";
import { auditPatches, auditSettings, buildAuditMessages, MAX_AUDIT_CHANGES, MAX_GENERAL_CHANGES, parseAuditReply, type AuditChange, type AuditResult, type AuditSetting } from "@/lib/setupAudit";
import { learnableEntries, learnForCar, svmOfEntry, type NotchTable } from "@/lib/setupNotches";
import { applyToWorkingVersion } from "@/lib/setupVersion";
import { recordSetupAdvice } from "@/lib/setupAdvice";
import { readDriverStyle, styleForPrompt } from "@/lib/driverStyle";
import { toastError, toastSuccess } from "@/stores/dialogs";

/**
 * Propositions restantes après une application, par setup visé : la fiche se
 * recharge (ou s'ouvre sur la nouvelle version) et le panneau les retrouve.
 */
const pending = new Map<number, AuditResult>();

const ZONE_KEYS: Record<string, string> = {
  FRONT: "lab.audit.zoneFront",
  REAR: "lab.audit.zoneRear",
  FRONTLEFT: "setupDetail.secFrontLeft",
  FRONTRIGHT: "setupDetail.secFrontRight",
  REARLEFT: "setupDetail.secRearLeft",
  REARRIGHT: "setupDetail.secRearRight",
};

/** « Ride Height · Avant (2 roues) » ; la zone n'est dite que pour les roues. */
function settingLabel(s: Pick<AuditSetting, "key" | "zone"> | undefined, id: string, t: TFunction): string {
  if (!s) return id;
  const zone = ZONE_KEYS[s.zone];
  return zone ? `${paramLabel(s.key)} · ${t(zone)}` : paramLabel(s.key);
}

/** Charge prévue (carburant, énergie) : elle pèse sur l'équilibre, l'IA ne la règle pas. */
function strategyLine(svm: SvmFile): string {
  const g = svm.sections.find((s) => /^GENERAL$/i.test(s.name));
  const shown = (k: string) => (g?.params.find((p) => p.key === k)?.comment ?? "").trim();
  const parts = [shown("FuelCapacitySetting") && `fuel ${shown("FuelCapacitySetting")}`, shown("VirtualEnergySetting") && `virtual energy ${shown("VirtualEnergySetting")}`].filter(Boolean);
  return parts.length ? `Planned load (not to change): ${parts.join(", ")}` : "";
}

export function SetupAuditPanel({
  entry,
  svm,
  notes,
  onChanged,
}: {
  entry: SetupEntry;
  svm: SvmFile;
  notes: string | null;
  /** Setup modifié sur place (version de travail) : relire la fiche. */
  onChanged?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const ready = useAnalysisReady();
  const [bounds, setBounds] = useState<RestSettingBound[] | null>(null);
  const [table, setTable] = useState<NotchTable | undefined>(undefined);
  const [complaint, setComplaint] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AuditResult | null>(() => pending.get(entry.id) ?? null);
  const [keep, setKeep] = useState<Set<string>>(() => new Set(pending.get(entry.id)?.changes.map((c) => c.id) ?? []));

  useEffect(() => {
    pending.delete(entry.id);
  }, [entry.id]);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    void (async () => {
      const b = await garageBoundsFor(entry.car, svm).catch(() => null);
      const others = await setupsApi.entries(entry.car).catch(() => []);
      const tb = await learnForCar(svm, learnableEntries(others).map(svmOfEntry), b, entry.source !== "app").catch(() => undefined);
      if (!alive) return;
      setBounds(b);
      setTable(tb);
    })();
    return () => {
      alive = false;
    };
  }, [svm, entry.car, entry.source]);

  const settings = useMemo(() => auditSettings(svm, bounds, table), [svm, bounds, table]);
  const byId = useMemo(() => new Map(settings.map((s) => [s.id, s])), [settings]);
  const unknown = useMemo(() => unknownLevers(svm, table), [svm, table]);

  const run = async () => {
    const target = analysisTarget();
    if (!target) return;
    setBusy(true);
    setResult(null);
    try {
      const style = styleForPrompt(await readDriverStyle());
      const messages = buildAuditMessages({
        settings,
        carClass: svm.header.vehicle_class ?? "",
        extra: strategyLine(svm),
        car: entry.car,
        track: entry.circuit,
        complaint,
        style,
        lang: i18n.language,
      });
      const raw = await chat(target.provider, target.model, target.apiKey, messages, 1200, false, { json: true, units: "keep", use: "setup" });
      const parsed = parseAuditReply(raw, settings, complaint.trim() ? MAX_AUDIT_CHANGES : MAX_GENERAL_CHANGES);
      if (!parsed) {
        toastError(t("lab.audit.unreadable"));
        return;
      }
      // Réglages déjà validés par `parseAuditReply` ; ici, les textes : chiffre ou nom inventé retiré.
      const clean = (text: string) => checkWritten(text, messages, i18n.language).text;
      const r = { summary: clean(parsed.summary), changes: parsed.changes.map((c) => ({ ...c, reason: clean(c.reason) })) };
      setResult(r);
      setKeep(new Set(r.changes.map((c) => c.id)));
      // Suivi : chaque changement proposé est noté avec le setup tel qu'il est.
      void recordSetupAdvice({ entry, svm, patches: auditPatches(settings, r.changes), source: "audit" });
    } catch (e) {
      toastError(friendlyError(e, t, target.provider));
    } finally {
      setBusy(false);
    }
  };

  /** Applique `chosen` ; les autres propositions restent affichées. */
  const apply = async (chosen: AuditChange[]) => {
    if (!result || !chosen.length) return;
    setBusy(true);
    try {
      const label = chosen.map((c) => `${settingLabel(byId.get(c.id), c.id, t)} ${c.dir > 0 ? "+" : "−"}${c.steps}`).join(", ");
      // Version de travail pas encore roulée : modifiée sur place ; sinon nouvelle version.
      const { setup, reused } = await applyToWorkingVersion({
        entry,
        patches: auditPatches(settings, chosen),
        label: `${t("lab.audit.noteTag")} — ${label}`,
        notes,
        lines: chosen.map((c) => `· ${settingLabel(byId.get(c.id), c.id, t)} : ${c.reason}`),
      });
      const done = new Set(chosen.map((c) => c.id));
      const rest = result.changes.filter((c) => !done.has(c.id));
      if (rest.length) pending.set(setup.id, { summary: result.summary, changes: rest });
      if (reused) {
        toastSuccess(t("setupAssistant.updated", { name: setup.name.replace(/\.svm$/i, "") }));
        setResult(rest.length ? { summary: result.summary, changes: rest } : null);
        onChanged?.();
      } else {
        toastSuccess(t("setupAssistant.created", { name: setup.name }));
        navigate(`/setups/${setup.id}`);
      }
    } catch (e) {
      toastError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const kept = result?.changes.filter((c) => keep.has(c.id)) ?? [];

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-xs text-muted-foreground">{t("lab.audit.intro")}</p>
      {!ready && <p className="text-xs text-amber-600">{t("lab.audit.noAi")}</p>}
      <OllamaModelBanner busy={busy} />
      <UnknownNotchesNote levers={unknown} />
      <textarea
        className="min-h-20 rounded-md border border-border bg-background p-2 text-sm"
        placeholder={t("lab.audit.placeholder")}
        value={complaint}
        maxLength={600}
        onChange={(e) => setComplaint(e.target.value)}
      />
      <div className="flex items-center gap-3">
        <Button size="sm" disabled={!ready || busy || settings.length === 0} onClick={() => void run()}>
          {busy ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 mr-1" />}
          {t("lab.audit.run")}
        </Button>
        <span className="text-xs text-muted-foreground" title={settings.map((s) => settingLabel(s, s.id, t)).join("\n")}>
          {t("lab.audit.levers", { n: settings.length })}
        </span>
      </div>

      {result && (
        <div className="flex flex-col gap-2 rounded-md border border-border/60 p-3">
          {result.summary && (
            <p className="font-medium">
              <AiInline text={result.summary} />
            </p>
          )}
          {result.changes.length === 0 ? (
            <p className="text-muted-foreground">{t("lab.audit.nothing")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {result.changes.map((c) => {
                const s = byId.get(c.id);
                const v = s?.values[0];
                return (
                  <li key={c.id} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={keep.has(c.id)}
                      onChange={(e) =>
                        setKeep((prev) => {
                          const n = new Set(prev);
                          if (e.target.checked) n.add(c.id);
                          else n.delete(c.id);
                          return n;
                        })
                      }
                    />
                    {c.dir > 0 ? <ArrowUp className="h-4 w-4 mt-0.5 text-primary shrink-0" /> : <ArrowDown className="h-4 w-4 mt-0.5 text-primary shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        {settingLabel(s, c.id, t)} — {t("lab.audit.steps", { count: c.steps, sign: c.dir > 0 ? "+" : "−" })}
                      </div>
                      {v && (
                        <div className="text-xs text-muted-foreground">
                          {t("lab.audit.now")} {v.display || v.index}
                          {s?.top != null ? ` (${v.index} / ${s.top})` : ` (${v.index})`}
                        </div>
                      )}
                      {c.reason && (
                        <div className="text-xs">
                          <AiInline text={c.reason} />
                        </div>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 shrink-0 px-2 text-xs"
                      disabled={busy || !s}
                      title={t("lab.audit.applyOneTip")}
                      onClick={() => void apply([c])}
                    >
                      <Check className="h-3.5 w-3.5 mr-1" />
                      {t("lab.audit.applyOne")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {result.changes.length > 0 && (
            <div>
              <Button size="sm" variant="outline" disabled={busy || kept.length === 0} onClick={() => void apply(kept)}>
                <Wand2 className="h-3.5 w-3.5 mr-1" />
                {t("lab.audit.create", { count: kept.length })}
              </Button>
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("lab.audit.disclaimer")}</p>
    </div>
  );
}
