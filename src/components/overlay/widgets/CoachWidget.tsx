/** Overlay Coach IA : dernière question vocale reconnue + réponse, dans le HUD. */

import { useEffect, useState, type CSSProperties } from "react";
import { MessageSquare } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { appSetting, onAppEvent } from "@/lib/widgetLink";
import type { WidgetProps } from "./types";
import { listenerBag } from "@/lib/listenerBag";
import { AiInline } from "@/components/AiAnswer";

interface CoachExchange {
  question: string;
  answer: string | null;
}

export function CoachWidget({ data, content, accent, t }: WidgetProps) {
  const [ex, setEx] = useState<CoachExchange | null>(null);
  // Touche push-to-talk configurée → affichée dans le message au repos.
  const [key, setKey] = useState("Alt+C");
  useEffect(() => {
    appSetting("spotter_key_coach")
      .then((k) => k && setKey(k))
      .catch(() => {});
  }, []);

  // Écoute l'event diffusé par le coach vocal (`useCoachVoice`, fenêtre
  // principale). Affiche la question dès la transcription, puis la réponse ;
  // efface l'échange 15 s après la réponse pour ne pas encombrer le HUD.
  useEffect(() => {
    const bag = listenerBag();
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    onAppEvent<CoachExchange>("coach-voice", (payload) => {
      setEx(payload);
      if (hideTimer) clearTimeout(hideTimer);
      if (payload.answer) hideTimer = setTimeout(() => setEx(null), 15000);
    }).then(bag.add);
    return () => {
      bag.dispose();
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  // « Masquer hors demande » : sans échange en cours, rien en jeu ; hors jeu
  // (réglage, aperçu) le widget reste visible pour pouvoir être placé, comme le Chat.
  if (!ex && content.coachHideIdle !== false && data.connected) return null;

  return (
    <Panel accent={accent} style={{ width: 380 }}>
      <PanelHeader
        accent={accent}
        icon={MessageSquare}
        title={t("overlays.items.coach.title")}
      />
      <div className="p-3 text-[13px] leading-snug">
        {ex ? (
          <>
            <div className="text-white/55">🎤 {ex.question}</div>
            {/* Texte en blanc ; les temps, positions et vitesses (classe `text-foreground` de la
                mise en forme commune) prennent la couleur du widget ; écarts en rouge / vert,
                secteurs en pastille. Demande du mainteneur, 2026-12-06. */}
            <div
              className="mt-1.5 font-medium text-white"
              style={{ "--color-foreground": accent } as CSSProperties}
            >
              {ex.answer ? <AiInline text={ex.answer} /> : "…"}
            </div>
          </>
        ) : (
          <div className="text-center text-white/40">
            {t("overlays.elements.coachIdle", { key })}
          </div>
        )}
      </div>
    </Panel>
  );
}
