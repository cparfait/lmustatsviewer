/**
 * SpotterCommandsModal — liste / édition des commandes de reconnaissance vocale
 * (spotter Couche 2).
 *
 * Chaque commande (intention) affiche les **phrases reconnues** (une par ligne),
 * éditables, réinitialisables. L'édition porte sur la **langue active** (les
 * phrases d'une langue ne valent que pour la reco de cette langue). Les overrides
 * sont persistés via `spotterCommands.ts` (`spotter_commands` JSON).
 *
 * Pas de bouton « Tester » : la reconnaissance exige le micro + le moteur Vosk ;
 * le test se fait en jeu. La modale sert à adapter le vocabulaire si une commande
 * passe mal.
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { RotateCcw, Mic, Square, Loader2, MessageSquareText } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { Modal, ModalCard, ModalHeader } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { isTauri } from "@/lib/api";
import { startCapture, stopCapture, pcmToBase64 } from "@/lib/mic";
import {
  INTENTS,
  type Intent,
  getPhrases,
  defaultPhrases,
  setCommandOverride,
  resetCommandOverride,
  resetAllCommandOverrides,
  isCommandOverridden,
  buildGrammar,
  matchIntent,
} from "@/lib/spotterCommands";
import { FREE_COMMANDS, splitExamples } from "@/lib/engineer/freeCommands";

const CAP = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const toText = (phrases: string[]) => phrases.join("\n");
const toList = (text: string) =>
  text
    .split(/[\n,]/)
    .map((p) => p.trim())
    .filter(Boolean);

export function SpotterCommandsModal({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  // Brouillons locaux : intention → texte (une phrase par ligne).
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  useEffect(() => {
    const init: Record<string, string> = {};
    for (const intent of INTENTS) init[intent] = toText(getPhrases(lang, intent));
    setDrafts(init);
  }, [lang]);


  const commit = (intent: Intent) => {
    void setCommandOverride(lang, intent, toList(drafts[intent] ?? ""));
  };

  // ── Test de reconnaissance (micro → Vosk → intention) ──
  type TestState = "idle" | "listening" | "working";
  const [testState, setTestState] = useState<TestState>("idle");
  // null = pas encore testé ; sinon résultat (texte entendu + intention ou erreur).
  // error: "web" = hors desktop ; "unavailable" = feature/assets absents ; "runtime" = échec reco.
  const [testResult, setTestResult] = useState<
    | { text: string; intent: Intent | null }
    | { error: "web" | "unavailable" | "runtime" }
    | null
  >(null);

  // Persiste tous les brouillons (pour que la grammaire testée reflète les éditions).
  const commitAll = async () => {
    for (const intent of INTENTS)
      await setCommandOverride(lang, intent, toList(drafts[intent] ?? ""));
  };

  const startTest = async () => {
    if (!isTauri()) {
      setTestResult({ error: "web" }); // reco dispo uniquement en app desktop
      return;
    }
    await commitAll();
    setTestResult(null);
    try {
      await startCapture();
      setTestState("listening");
    } catch (e) {
      console.error("[spotter] mic capture failed", e);
      setTestState("idle");
      setTestResult({ error: "runtime" });
    }
  };

  const stopTest = async () => {
    setTestState("working");
    const pcm = stopCapture();
    if (pcm.length === 0) {
      setTestState("idle");
      setTestResult({ text: "", intent: null });
      return;
    }
    try {
      const text = await invoke<string>("stt_recognize", {
        pcmBase64: pcmToBase64(pcm),
        lang,
        grammar: buildGrammar(lang),
      });
      setTestResult({ text, intent: matchIntent(text, lang) });
    } catch (e) {
      // Distingue « modèle absent » d'une vraie erreur reco : si stt_available
      // échoue ou renvoie false → modèle de la langue non téléchargé (Config).
      console.error("[spotter] stt_recognize failed", e);
      let available = false;
      try {
        available = await invoke<boolean>("stt_available", { lang });
      } catch {
        available = false;
      }
      setTestResult({ error: available ? "runtime" : "unavailable" });
    }
    setTestState("idle");
  };

  const toggleTest = () => {
    if (testState === "listening") void stopTest();
    else if (testState === "idle") void startTest();
  };

  // Libère le micro si la modale se ferme pendant l'écoute.
  useEffect(() => {
    return () => {
      if (testState === "listening") stopCapture();
    };
  }, [testState]);

  const handleClose = () => {
    // Sécurité : persiste tout brouillon non encore enregistré (sans blur).
    for (const intent of INTENTS)
      void setCommandOverride(lang, intent, toList(drafts[intent] ?? ""));
    onClose();
  };

  const handleReset = async (intent: Intent) => {
    await resetCommandOverride(lang, intent);
    setDrafts((d) => ({ ...d, [intent]: toText(defaultPhrases(lang, intent)) }));
  };

  const handleResetAll = async () => {
    await resetAllCommandOverrides(lang);
    const init: Record<string, string> = {};
    for (const intent of INTENTS) init[intent] = toText(defaultPhrases(lang, intent));
    setDrafts(init);
  };

  return (
    <Modal label={t("config.spotterCmdTitle")} onClose={handleClose} speech={false} className="p-4">
      <ModalCard size="lg">
        <ModalHeader
          icon={Mic}
          title={t("config.spotterCmdTitle")}
          subtitle={t("config.spotterCmdSubtitle")}
          onClose={handleClose}
          actions={
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5" onClick={handleResetAll}>
              <RotateCcw className="h-3 w-3" />
              {t("config.spotterCmdResetAll")}
            </Button>
          }
        />

        {/* ── Corps ── */}
        <div className="overflow-y-auto px-5 py-4 space-y-3">
          <p className="text-xs text-muted-foreground/80">
            {t("config.spotterCmdHint")}
          </p>

          {/* ── Test de reconnaissance ── */}
          <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
            <Button
              variant={testState === "listening" ? "default" : "outline"}
              size="sm"
              className="h-8 gap-1.5 shrink-0"
              disabled={testState === "working"}
              onClick={toggleTest}
            >
              {testState === "listening" ? (
                <Square className="h-3.5 w-3.5" />
              ) : testState === "working" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Mic className="h-3.5 w-3.5" />
              )}
              {testState === "listening"
                ? t("config.spotterCmdTestListening")
                : t("config.spotterCmdTest")}
            </Button>
            <div className="min-w-0 text-xs">
              {testResult === null ? (
                <span className="text-muted-foreground/70">
                  {t("config.spotterCmdTestIdle")}
                </span>
              ) : "error" in testResult ? (
                <span className="text-amber-500">
                  {testResult.error === "web"
                    ? t("config.spotterCmdTestWeb")
                    : testResult.error === "runtime"
                      ? t("config.spotterCmdTestRuntime")
                      : t("config.spotterCmdTestUnavailable")}
                </span>
              ) : testResult.text === "" ? (
                <span className="text-muted-foreground">
                  {t("config.spotterCmdTestNothing")}
                </span>
              ) : (
                <span>
                  <span className="text-muted-foreground">
                    {t("config.spotterCmdTestHeard", { text: testResult.text })}
                  </span>{" "}
                  {testResult.intent ? (
                    <span className="text-success font-medium">
                      → {t(`config.spotterCmd${CAP(testResult.intent)}`)}
                    </span>
                  ) : (
                    <span className="text-amber-500">
                      {t("config.spotterCmdTestNoMatch")}
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>

          {INTENTS.map((intent) => {
            const value = drafts[intent] ?? "";
            const changed = isCommandOverridden(lang, intent);
            return (
              <div key={intent} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-medium">
                      {t(`config.spotterCmd${CAP(intent)}`)}
                    </span>
                    {changed && (
                      <span className="text-micro text-amber-500">
                        ● {t("config.spotterCmdModified")}
                      </span>
                    )}
                  </div>
                  <textarea
                    value={value}
                    rows={Math.max(2, value.split("\n").length)}
                    onChange={(e) =>
                      setDrafts((d) => ({ ...d, [intent]: e.target.value }))
                    }
                    onBlur={() => commit(intent)}
                    className={cn(
                      "w-full rounded-md border border-input bg-transparent px-3 py-1.5 text-sm",
                      "resize-y leading-snug shadow-sm",
                      "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                    )}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0 mt-[22px] text-muted-foreground"
                  title={t("config.spotterCmdReset")}
                  disabled={!changed}
                  onClick={() => handleReset(intent)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}

          {/* ── Aussi compris en langage libre (lecture seule, routeur) ── */}
          <div className="pt-3 mt-1 border-t border-border">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <MessageSquareText className="h-3.5 w-3.5 text-primary" />
              {t("config.spotterFreeTitle")}
            </div>
            <p className="text-xs text-muted-foreground/80 mt-1 mb-2">
              {t("config.spotterFreeHint")}
            </p>
            <dl className="grid grid-cols-1 sm:grid-cols-[minmax(0,14rem)_1fr] gap-x-4 gap-y-1.5 text-xs">
              {FREE_COMMANDS.map((c) => (
                <div key={c.key} className="contents">
                  <dt className="font-medium sm:pt-0.5">{t(`config.spotterFree${c.key}`)}</dt>
                  <dd className="flex flex-wrap gap-1 mb-1.5 sm:mb-0">
                    {splitExamples(t(`config.spotterFree${c.key}Ex`)).map((ex) => (
                      <span
                        key={ex}
                        className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-muted-foreground"
                      >
                        {ex}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </ModalCard>
    </Modal>
  );
}
