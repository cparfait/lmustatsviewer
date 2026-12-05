/**
 * Overlay « Chat du jeu » : les derniers messages du chat texte de LMU, à placer
 * où l'on veut (le jeu l'affiche à un endroit fixe). Lecture seule, depuis le pont
 * REST (`rest.chat`). Avec « Effacer les anciens messages », un message disparaît
 * après une minute et le widget se masque quand il n'y a plus rien à lire.
 */

import { MessagesSquare } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { OVERLAY_BY_ID } from "@/lib/overlays";
import type { RestChatLine } from "@/lib/api";
import { splitChatLine, visibleChatLines } from "@/lib/gameChat";
import type { WidgetProps } from "./types";

/** Messages d'exemple pour les vignettes et l'aperçu (données `sampleLiveData`). */
const SAMPLE: RestChatLine[] = [
  { at_ms: 0, text: "A. Leclerc: gl hf" },
  { at_ms: 0, text: "M. Rossi: sorry for T1" },
  { at_ms: 0, text: "K. Novak: np, good race" },
];

export function ChatWidget({ data, content, accent, t, rows }: WidgetProps) {
  const sample = data.session?.track === "Sample";
  const fade = content.chatFade !== false;
  const max = rows ?? OVERLAY_BY_ID.chat.rows?.default ?? 5;
  const all = sample ? SAMPLE : (data.rest?.chat?.data ?? []);
  const lines = visibleChatLines(all, Date.now(), max, fade);

  // Rien à lire : le widget s'efface en jeu ; hors jeu (réglage, mode Édition)
  // il reste visible pour pouvoir être placé.
  if (lines.length === 0 && fade && data.connected) return null;

  return (
    <Panel accent={accent} style={{ width: 360 }}>
      {content.chatHeader !== false && (
        <PanelHeader accent={accent} icon={MessagesSquare} title={t("overlays.items.chat.title")} />
      )}
      <div className="space-y-1 px-3 py-2 text-[13px] leading-snug">
        {lines.length === 0 && <div className="text-center text-white/40">{t("overlays.elements.chatIdle")}</div>}
        {lines.map((l, i) => {
          const { name, body } = splitChatLine(l.text);
          return (
            <div key={`${l.at_ms}-${i}`} className="break-words">
              {name && (
                <span className="font-semibold" style={{ color: accent }}>
                  {name}{" "}
                </span>
              )}
              <span className="text-white/90">{body}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
