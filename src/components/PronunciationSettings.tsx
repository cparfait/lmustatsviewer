/**
 * Config › La voix › « Prononciation » (D-58) : le joueur corrige un mot que la voix lit
 * mal, en écrivant le mot tel qu'il apparaît et la façon de le dire (« Le Mans » → « Le
 * Man »). Langue active seulement ; voix sur le PC seulement (`lib/pronunciation.ts`).
 */
import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Play, Plus, SpellCheck, Trash2 } from "lucide-react";
import { HelpTip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal, ModalCard, ModalHeader } from "@/components/ui/modal";
import {
  applyPronunciationRules,
  pronunciationRules,
  setPronunciationRules,
  subscribePronunciations,
  type PronunciationRule,
} from "@/lib/pronunciation";
import { announce } from "@/lib/voice";
import { toastError } from "@/stores/dialogs";

let rev = 0;
const snapshot = () => rev;
const subscribe = (f: () => void) =>
  subscribePronunciations(() => {
    rev++;
    f();
  });

/** Ligne de réglage + fenêtre d'édition. */
export function PronunciationSettings() {
  const { t, i18n } = useTranslation();
  useSyncExternalStore(subscribe, snapshot);
  const [open, setOpen] = useState(false);
  const count = pronunciationRules(i18n.language).length;
  return (
    <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
      {/* Comme les autres lignes de Config : titre + « ? », le nombre de mots corrigés à côté. */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="text-sm font-medium leading-tight">
          <HelpTip content={t("config.pronDesc")}>{t("config.pronTitle")}</HelpTip>
        </div>
        {count > 0 && <span className="text-xs text-muted-foreground">{t("config.pronCount", { count })}</span>}
      </div>
      <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={() => setOpen(true)}>
        {t("config.pronOpen")}
      </Button>
      {open && <PronunciationModal onClose={() => setOpen(false)} />}
    </div>
  );
}

function PronunciationModal({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [rows, setRows] = useState<PronunciationRule[]>(() => {
    const saved = pronunciationRules(lang);
    return saved.length ? saved : [{ from: "", to: "" }];
  });

  const save = (next: PronunciationRule[]) => {
    void setPronunciationRules(lang, next).catch((e: unknown) => toastError(String(e)));
  };
  const update = (i: number, part: Partial<PronunciationRule>) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...part } : row)));
  const remove = (i: number) => {
    const next = rows.filter((_, j) => j !== i);
    setRows(next.length ? next : [{ from: "", to: "" }]);
    save(next);
  };
  // Écoute : le mot corrigé, dit par la voix du PC comme en course.
  const play = (row: PronunciationRule) => {
    const word = row.from.trim();
    if (!word) return;
    announce(row.to.trim() ? applyPronunciationRules(word, [row]) : word, lang, undefined, { localOnly: true });
  };
  const close = () => {
    save(rows);
    onClose();
  };

  return (
    <Modal label={t("config.pronTitle")} onClose={close} speech={false} className="p-4">
      <ModalCard size="md">
        <ModalHeader icon={SpellCheck} title={t("config.pronTitle")} subtitle={t("config.pronHelp")} onClose={close} />
        <div className="space-y-2 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 text-xs text-muted-foreground">
            <span>{t("config.pronFrom")}</span>
            <span />
            <span>{t("config.pronTo")}</span>
          </div>
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_auto] items-center gap-x-2">
              <Input
                value={row.from}
                placeholder={t("config.pronFromExample")}
                aria-label={t("config.pronFrom")}
                onChange={(e) => update(i, { from: e.target.value })}
                onBlur={() => save(rows)}
              />
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
              <Input
                value={row.to}
                placeholder={t("config.pronToExample")}
                aria-label={t("config.pronTo")}
                onChange={(e) => update(i, { to: e.target.value })}
                onBlur={() => save(rows)}
              />
              <Button variant="ghost" size="icon" className="h-8 w-8" disabled={!row.from.trim()} onClick={() => play(row)} aria-label={t("config.pronPlay")}>
                <Play className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(i)} aria-label={t("config.pronDelete")}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="mt-1 gap-1.5" onClick={() => setRows((r) => [...r, { from: "", to: "" }])}>
            <Plus className="h-3.5 w-3.5" />
            {t("config.pronAdd")}
          </Button>
        </div>
      </ModalCard>
    </Modal>
  );
}
