/**
 * Configuration › Outils de développement : banc de test du Coach IA (version de dev seulement,
 * chargé à la demande, absent de l'app publiée).
 *
 *  - une question libre, dans la vraie chaîne de la voix (`askEngineer`, à blanc et en
 *    silence) : qui répond, la réponse brute du modèle, le contrôle, la phrase finale ;
 *  - les questions de référence et les pièges (`ai/bench/reference.ts`), jugés un par un.
 */

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, Loader2, Play, Send, Square, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { ai } from "@/lib/api";
import { BENCH_LANGS, type BenchLang } from "@/lib/ai/bench/reference";
import { benchCases, benchReport, runBenchCase, type BenchResult, type BenchSet, type BenchTarget } from "@/lib/ai/bench/run";
import { ollamaProvider } from "@/lib/ai/providers/ollama";
import { askEngineer, resolveVoiceTarget, type AskDebug, type AskResult } from "@/lib/engineer/ask";
import { useAppStore } from "@/stores/app";
import { confirmDialog, toastSuccess } from "@/stores/dialogs";

const SETS: BenchSet[] = ["all", "trap", "race"];
/** Modèle réglé pour la voix, ou un modèle Ollama de ce PC. */
const CONFIGURED = "configured";

interface FreeAnswer {
  q: string;
  r: AskResult;
  debug: AskDebug;
}

export function AiCoachBench() {
  const { t, i18n } = useTranslation();
  const st = useAppStore();
  const configured = resolveVoiceTarget(st);
  const [local, setLocal] = useState<string[]>([]);
  const [pick, setPick] = useState(CONFIGURED);
  const appLang = i18n.language.slice(0, 2).toLowerCase();
  const [lang, setLang] = useState<BenchLang>(BENCH_LANGS.find((l) => l === appLang) ?? "en");
  const [set, setSet] = useState<BenchSet>("all");
  const [results, setResults] = useState<BenchResult[]>([]);
  const [running, setRunning] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [free, setFree] = useState<FreeAnswer | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    let gone = false;
    ai.listModels(ollamaProvider.modelsUrl(""), [])
      .then((raw) => !gone && setLocal(ollamaProvider.parseModels(raw).map((m) => m.id)))
      .catch(() => {});
    return () => {
      gone = true;
      stop.current = true;
    };
  }, []);

  const target: BenchTarget | null =
    pick !== CONFIGURED
      ? { provider: ollamaProvider, model: pick, apiKey: "" }
      : configured.provider && configured.model && (!configured.provider.needsKey || configured.apiKey)
        ? { provider: configured.provider, model: configured.model, apiKey: configured.apiKey }
        : null;
  const cases = benchCases(set);
  const good = results.filter((r) => !r.error && !r.faults.length).length;

  const run = async () => {
    if (!target) return;
    if (target.provider.needsKey) {
      const ok = await confirmDialog({
        title: t("config.aiBench"),
        message: t("config.aiBenchPaid", { n: cases.length, model: target.model }),
        confirmLabel: t("config.aiBenchRun", { n: cases.length }),
      });
      if (!ok) return;
    }
    stop.current = false;
    setRunning(true);
    setResults([]);
    for (const c of cases) {
      if (stop.current) break;
      const r = await runBenchCase(c, lang, target);
      if (!stop.current) setResults((l) => [...l, r]);
    }
    setRunning(false);
  };

  const ask = async () => {
    const q = question.trim();
    if (!q || asking || !target) return;
    setAsking(true);
    let debug: AskDebug = {};
    try {
      const r = await askEngineer(q, { lang: i18n.language, t, dryRun: true, silent: true, target, debug: (d) => (debug = { ...debug, ...d }) });
      setFree({ q, r, debug });
    } finally {
      setAsking(false);
    }
  };

  const copy = async () => {
    if (!target) return;
    await navigator.clipboard.writeText(benchReport(results, target, lang));
    toastSuccess(t("config.aiBenchCopied"));
  };

  return (
    <div className="flex flex-col gap-3 py-3">
      <div>
        <div className="text-sm font-medium">{t("config.aiBench")}</div>
        <p className="text-xs text-muted-foreground">{t("config.aiBenchDesc")}</p>
      </div>

      <Select
        value={pick}
        onValueChange={setPick}
        disabled={running || asking}
        options={[
          { value: CONFIGURED, label: `${t("config.aiBenchSet")} : ${configured.provider?.name ?? "—"} · ${configured.model || "—"}` },
          ...local.map((m) => ({ value: m, label: `Ollama · ${m}` })),
        ]}
      />
      {!target && <p className="text-xs text-warning">{t("config.aiBenchNoModel")}</p>}

      {/* Question libre, dans la vraie chaîne de la voix. */}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("config.aiBenchAskHint")} aria-label={t("config.aiBenchAskHint")} />
        <Button type="submit" size="sm" variant="outline" disabled={!target || asking || running || !question.trim()}>
          {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {t("config.aiBenchAsk")}
        </Button>
      </form>
      {free && (
        <div className="space-y-1 rounded-md border border-border p-3 text-xs">
          <div className="font-medium">« {free.q} »</div>
          <div className="text-sm">{free.r.text || "—"}</div>
          <div className="text-muted-foreground">
            {t("config.aiBenchBy")} : {free.r.via}
            {free.debug.intent ? ` · ${free.debug.intent}` : ""}
            {free.debug.knowledge ? ` · ${t("config.aiBenchGeneral")}` : ""}
            {free.r.sample ? ` · ${t("config.aiBenchSample")}` : ""}
          </div>
          {free.debug.raw != null && free.debug.raw !== free.r.text && (
            <div className="text-muted-foreground">
              {t("config.aiBenchRaw")} : {free.debug.raw}
            </div>
          )}
          {free.debug.fault && (
            <div className="text-warning">
              {t("config.aiBenchGuard")} : {free.debug.fault}
            </div>
          )}
          {free.debug.context && <Sent text={free.debug.context} />}
        </div>
      )}

      {/* Questions de référence et pièges. */}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={lang} onChange={(l) => !running && setLang(l)} options={BENCH_LANGS.map((l) => ({ value: l, label: l.toUpperCase() }))} ariaLabel={t("config.aiBench")} />
        <Segmented value={set} onChange={(s) => !running && setSet(s)} options={SETS.map((s) => ({ value: s, label: t(`config.aiBench_${s}`) }))} ariaLabel={t("config.aiBench")} />
        {running ? (
          <Button size="sm" variant="outline" onClick={() => (stop.current = true)}>
            <Square className="h-3.5 w-3.5" />
            {t("config.benchStop")}
          </Button>
        ) : (
          <Button size="sm" disabled={!target || asking} onClick={() => void run()}>
            <Play className="h-3.5 w-3.5" />
            {t("config.aiBenchRun", { n: cases.length })}
          </Button>
        )}
        {results.length > 0 && !running && (
          <Button size="sm" variant="outline" onClick={() => void copy()}>
            <Copy className="h-3.5 w-3.5" />
            {t("config.aiBenchCopy")}
          </Button>
        )}
        {(running || results.length > 0) && (
          <span className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
            {running && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t("config.aiBenchScore", { good, n: results.length })}
          </span>
        )}
      </div>
      {results.length > 0 && (
        <ul className="space-y-2">
          {results.map((r) => (
            <li key={r.id} className="flex gap-2 rounded-md border border-border p-3 text-xs">
              {r.error ? (
                <TriangleAlert className="h-4 w-4 shrink-0 text-warning" />
              ) : r.faults.length ? (
                <X className="h-4 w-4 shrink-0 text-destructive" />
              ) : (
                <Check className="h-4 w-4 shrink-0 text-success" />
              )}
              <div className="min-w-0 space-y-1">
                <div className="font-medium">
                  {r.question} <span className="font-normal tabular-nums text-muted-foreground">{(r.ms / 1000).toFixed(1)} s</span>
                </div>
                <div className="break-words text-sm">{r.error ?? r.answer}</div>
                {r.faults.map((f) => (
                  <div key={f} className="break-words text-destructive">
                    {f}
                  </div>
                ))}
                {!r.error && r.spoken !== r.answer && (
                  <div className="text-muted-foreground">
                    {t("config.aiBenchSpoken")} : {r.spoken ?? t("config.aiBenchDropped")}
                  </div>
                )}
                <Sent text={r.context} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Données envoyées au modèle, repliées. */
function Sent({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <details>
      <summary className="cursor-pointer text-muted-foreground">{t("config.aiBenchSent")}</summary>
      <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-muted/40 p-2 text-micro">{text}</pre>
    </details>
  );
}
