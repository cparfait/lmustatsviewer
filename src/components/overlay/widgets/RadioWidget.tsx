/**
 * Overlay « Radio » : un seul fil pour tout ce qui se dit à la radio.
 *
 * - Sous-titres des annonces de l'ingénieur et du spotter (`radio-subtitle`) : les
 *   trois dernières, la plus récente en haut, effacées après 20 s de silence.
 * - Échanges avec le Coach IA (`coach-voice`, ex-widget « Coach IA ») : question
 *   reconnue puis réponse, effacées 15 s après la réponse.
 *
 * « Masquer au repos » : rien en jeu quand personne ne parle ; hors jeu (réglage,
 * aperçu) le widget reste visible pour pouvoir être placé.
 */

import { useEffect, useState, type CSSProperties } from "react";
import { Radio } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { appSetting, onAppEvent } from "@/lib/widgetLink";
import type { RadioSubtitle } from "@/lib/useRadioAudio";
import type { WidgetProps } from "./types";
import { listenerBag } from "@/lib/listenerBag";
import { AiInline } from "@/components/AiAnswer";

const KEEP = 3;
const HIDE_AFTER_MS = 20000;
const COACH_HIDE_AFTER_MS = 15000;

interface CoachExchange {
  question: string;
  answer: string | null;
}

/** Couleur par priorité : sécurité en rouge, spotter en jaune. */
function tone(priority: string, accent: string): string {
  if (priority === "critical") return "#f87171";
  if (priority === "spotter") return "#facc15";
  return accent;
}

export function RadioWidget({ data, content, accent, t, sample }: WidgetProps) {
  const showRadio = content.radioLines !== false;
  const showCoach = content.coachAnswers !== false;
  const [lines, setLines] = useState<RadioSubtitle[]>([]);
  const [coachLive, setCoach] = useState<CoachExchange | null>(null);
  // Touche push-to-talk du coach → affichée dans le message au repos.
  const [key, setKey] = useState("Alt+C");

  useEffect(() => {
    appSetting("spotter_key_coach")
      .then((k) => k && setKey(k))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const bag = listenerBag();
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    let coachTimer: ReturnType<typeof setTimeout> | undefined;
    onAppEvent<RadioSubtitle>("radio-subtitle", (sub) => {
      setLines((prev) => [sub, ...prev.filter((l) => l.text !== sub.text)].slice(0, KEEP));
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setLines([]), HIDE_AFTER_MS);
    }).then(bag.add);
    onAppEvent<CoachExchange>("coach-voice", (payload) => {
      setCoach(payload);
      if (coachTimer) clearTimeout(coachTimer);
      if (payload.answer) coachTimer = setTimeout(() => setCoach(null), COACH_HIDE_AFTER_MS);
    }).then(bag.add);
    return () => {
      bag.dispose();
      if (hideTimer) clearTimeout(hideTimer);
      if (coachTimer) clearTimeout(coachTimer);
    };
  }, []);

  // Vignette : un échange d'exemple, pour voir à quoi ressemble le widget.
  const coach =
    coachLive ??
    (sample
      ? { question: t("overlays.elements.coachSampleQ"), answer: t("overlays.elements.coachSampleA") }
      : null);
  const radio = showRadio ? lines : [];
  const ex = showCoach ? coach : null;
  const idle = radio.length === 0 && !ex;
  if (idle && content.hideIdle === true && data.connected && !sample) return null;

  return (
    <Panel accent={accent} style={{ width: 420 }}>
      <PanelHeader accent={accent} icon={Radio} title={t("overlays.items.radio.title")} />
      <div className="space-y-1 p-3 text-[13px] leading-snug">
        {ex && (
          <div className={radio.length ? "border-b border-white/10 pb-1.5" : undefined}>
            <div className="text-white/55">🎤 {ex.question}</div>
            {/* Texte en blanc ; les temps, positions et vitesses (classe `text-foreground` de la
                mise en forme commune) prennent la couleur du widget ; écarts en rouge / vert,
                secteurs en pastille. Demande du mainteneur, 2026-12-06. */}
            <div
              className="mt-1 font-medium text-white"
              style={{ "--color-foreground": accent } as CSSProperties}
            >
              {ex.answer ? <AiInline text={ex.answer} /> : "…"}
            </div>
          </div>
        )}
        {radio.map((l, i) => (
          <div
            key={`${l.at}-${i}`}
            className={i === 0 ? "font-medium" : "text-white/50"}
            style={i === 0 ? { color: tone(l.priority, accent) } : undefined}
          >
            {l.text}
          </div>
        ))}
        {idle && (
          <div className="text-center text-white/40">
            {showCoach && !showRadio
              ? t("overlays.elements.coachIdle", { key })
              : t("overlays.elements.radioIdle")}
          </div>
        )}
      </div>
    </Panel>
  );
}
