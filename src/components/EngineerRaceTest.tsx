/**
 * Tester l'ingénieur **comme en course**, sans rouler : une course d'exemple est
 * simulée (celle des aperçus d'overlays) et l'on pose ses questions à la voix
 * (touche « Parler », bouton du volant — mode test, cf. `lib/engineer/testMode`)
 * ou en les tapant. Questions et réponses s'affichent en fil de discussion.
 * Commandes reconnues mais pas exécutées. Assistant du premier lancement et
 * Config › Ingénieur radio › Lui parler › Tester.
 *
 * `modes` (Config, « Plus de réglages ») : sélecteur Auto / Sans IA / Avec IA pour
 * forcer le chemin de réponse et comparer ; la source de chaque réponse s'affiche.
 */

import { AiInline } from "@/components/AiAnswer";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { emit, listen } from "@tauri-apps/api/event";
import { Loader2, Mic, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppStore } from "@/stores/app";
import { isTauri } from "@/lib/api";
import { askEngineer, type AskOptions, type AskResult } from "@/lib/engineer/ask";
import { holdEngineerTest } from "@/lib/engineer/testMode";
import { cn } from "@/lib/utils";
import { HelpTip } from "@/components/ui/tooltip";

interface Exchange {
  q: string;
  a: string | null;
  /** Source de la réponse (affichée quand le sélecteur de mode est visible). */
  via?: AskResult["via"];
}

type TestMode = NonNullable<AskOptions["mode"]>;
/** Quelques questions seulement, sans défilement (demande de Cris, 2026-12-15). */
const EXAMPLES_SHOWN = 4;
const MODES: TestMode[] = ["auto", "local", "ai"];

export function EngineerRaceTest({ modes = false }: { modes?: boolean } = {}) {
  const { t, i18n } = useTranslation();
  const keyCoach = useAppStore((s) => s.spotterKeyCoach);
  const wheel = useAppStore((s) => s.pttWheel);
  const [log, setLog] = useState<Exchange[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<TestMode>("auto");
  const endRef = useRef<HTMLDivElement>(null);
  // Questions que l'ingénieur comprend à coup sûr (vérifiées sur la course d'exemple, 5 langues).
  const examples = t("engineerTest.questions").split(" | ").filter(Boolean).slice(0, EXAMPLES_SHOWN);
  const [holding, setHolding] = useState(false);
  /** Bouton « Maintenir pour parler » : même chemin que le bouton du volant. */
  const press = (on: boolean) => {
    if (on === holding) return;
    setHolding(on);
    void emit("ptt-wheel", { pressed: on }).catch(() => {});
  };

  // Mode test tant que le banc est affiché : la touche « Parler » répond sur la course d'exemple.
  useEffect(() => holdEngineerTest(), []);

  // Fil : chaque question (réponse `null`), puis sa réponse (émis par `askEngineer`).
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let gone = false;
    void listen<{ question: string; answer: string | null }>("coach-voice", (e) => {
      const { question: q, answer: a } = e.payload;
      setLog((l) => {
        if (a === null) return [...l, { q, a: null }].slice(-8);
        const i = l.map((x) => x.q).lastIndexOf(q);
        if (i < 0) return [...l, { q, a }].slice(-8);
        return l.map((x, j) => (j === i ? { ...x, a } : x));
      });
    }).then((u) => {
      if (gone) u();
      else unlisten = u;
    });
    return () => {
      gone = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [log]);

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || busy) return;
    setBusy(true);
    setQuestion("");
    try {
      const r = await askEngineer(text, { lang: i18n.language, t, dryRun: true, mode: modes ? mode : "auto" });
      setLog((l) => {
        // Hors Tauri, pas d'événement : on remplit le fil directement.
        if (!isTauri()) return [...l, { q: text, a: r.text, via: r.via }].slice(-8);
        const i = l.map((x) => x.q).lastIndexOf(text);
        return i < 0 ? l : l.map((x, j) => (j === i ? { ...x, a: x.a ?? r.text, via: r.via } : x));
      });
    } finally {
      setBusy(false);
    }
  };

  const keys = [keyCoach, wheel?.label].filter(Boolean).join(` ${t("engineerTest.or")} `);

  return (
    <div className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3">
      <div>
        <div className="text-sm font-medium leading-tight"><HelpTip content={t("config.engineerTestTip")}>{t("engineerTest.title")}</HelpTip></div>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("engineerTest.desc")}</p>
      </div>
      <div className="flex items-center gap-3 rounded-md bg-background px-2.5 py-2">
        <Button
          size="sm"
          className={cn("shrink-0 select-none gap-1.5", holding && "animate-pulse")}
          disabled={!isTauri()}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            press(true);
          }}
          onPointerUp={() => press(false)}
          onPointerCancel={() => press(false)}
        >
          <Mic className="h-3.5 w-3.5" />
          {holding ? t("engineerTest.listening") : t("engineerTest.hold")}
        </Button>
        <span className="text-xs text-muted-foreground">
          {keys ? t("engineerTest.talkHint", { keys }) : t("engineerTest.noKey")}
        </span>
      </div>
      {examples.length > 0 && (
        <div className="space-y-1">
          <div className="text-xs font-medium">{t("engineerTest.sayOne")}</div>
          <div className="flex flex-wrap gap-1">
            {examples.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={busy}
                onClick={() => void ask(ex)}
                title={t("engineerTest.clickToAsk")}
                className="rounded-full border border-primary/30 bg-background px-2.5 py-0.5 text-xs hover:bg-primary/10"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>
      )}

      {log.length > 0 && (
        <div className="max-h-48 space-y-1 overflow-y-auto text-xs" aria-live="polite">
          {log.map((x, i) => (
            <div key={i} className="space-y-1">
              <div className="ml-10 rounded bg-muted px-2 py-1 text-right">
                <span className="text-xs text-muted-foreground mr-1.5">{t("engineerTest.you")}</span>
                {x.q}
              </div>
              <div className={cn("mr-10 rounded bg-background px-2 py-1", x.a === null && "text-muted-foreground")}>
                <span className="text-xs text-muted-foreground mr-1.5">{t("engineerTest.engineer")}</span>
                {x.a === null ? "…" : <AiInline text={x.a} />}
                {modes && x.via && <span className="ml-1.5 text-mini text-muted-foreground">· {t(`config.engineerTestVia_${x.via}`)}</span>}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}

      <div className="flex items-center gap-2">
        {modes && (
          <div className="flex shrink-0 rounded-md border border-input bg-white p-0.5 dark:bg-background" role="group" aria-label={t("config.engineerTestMode")}>
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "rounded px-2 py-0.5 text-xs",
                  mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(m === "auto" ? "config.engineerTestAuto" : m === "local" ? "config.engineerTestLocal" : "config.engineerTestAi")}
              </button>
            ))}
          </div>
        )}
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void ask(question);
          }}
          placeholder={t("config.engineerTestPlaceholder")}
          className="h-8 min-w-0 flex-1 bg-white text-sm dark:bg-background"
        />
        <Button size="sm" className="h-8 gap-1.5" disabled={!question.trim() || busy} onClick={() => void ask(question)}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {t("engineerTest.send")}
        </Button>
      </div>
    </div>
  );
}
