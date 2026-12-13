/**
 * Conseils de setup donnés par l'app pour ce setup (ou dont il est la version
 * suivante) : suivi, suivi à l'inverse, pas suivi, pas encore essayé, et le rythme
 * mesuré (médiane des tours propres avant / après). Lecture seule (`setupAdvice.ts`).
 */
import { useTranslation } from "react-i18next";
import { Lightbulb } from "lucide-react";
import { ADVICE_MIN_LAPS, movedSteps, signedGain, splitParam, useSetupAdviceFollow, type AdviceFollow } from "@/lib/setupAdvice";
import { paramLabel } from "@/lib/setupParams";
import { formatDateShort } from "@/lib/utils";

/** Conseils affichés au plus. */
const MAX_SHOWN = 4;

function AdviceLine({ f }: { f: AdviceFollow }) {
  const { t, i18n } = useTranslation();
  const [section, key] = splitParam(f.param);
  const param = paramLabel(key, section, i18n.language);
  const steps = (n: number) => t("lab.stats.adviceSteps", { count: Math.abs(n), sign: n > 0 ? "+" : n < 0 ? "−" : "" });
  const advised = steps(f.dir * f.steps);
  const move = steps(movedSteps(f));
  const head =
    f.follow === "followed"
      ? t("lab.stats.adviceFollowed", { param, move })
      : f.follow === "opposite"
        ? t("lab.stats.adviceOpposite", { param, move, advised })
        : f.follow === "unchanged"
          ? t("lab.stats.adviceUnchanged", { param, advised })
          : t("lab.stats.advicePending", { param, advised });
  const judged = f.follow === "followed" || f.follow === "opposite";
  const tone =
    f.follow === "followed" ? "text-primary" : f.follow === "opposite" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground";
  return (
    <li>
      <span className={tone}>{head}</span>
      {judged &&
        (f.gain != null ? (
          <span className="ml-1 font-mono tabular-nums">
            {t("lab.stats.adviceGain", { count: f.laps_after, gain: signedGain(f.gain, i18n.language) })}
            {f.wet && ` (${t("lab.stats.adviceWet")})`}
          </span>
        ) : (
          <span className="ml-1 text-muted-foreground">
            · {t("lab.stats.adviceNoPace", { count: Math.min(f.laps_after, ADVICE_MIN_LAPS) })}
          </span>
        ))}
      <span className="ml-1 text-muted-foreground">· {formatDateShort(f.given_at)}</span>
    </li>
  );
}

export function SetupAdviceFollow({ setupId }: { setupId: number | null | undefined }) {
  const { t } = useTranslation();
  const list = useSetupAdviceFollow(setupId);
  if (!list.length) return null;
  return (
    <div className="space-y-0.5" title={t("lab.stats.adviceTip")}>
      <p className="inline-flex items-center gap-1 text-muted-foreground">
        <Lightbulb className="h-3.5 w-3.5" />
        {t("lab.stats.adviceTitle")}
      </p>
      <ul className="space-y-0.5 border-l border-border pl-3">
        {list.slice(0, MAX_SHOWN).map((f) => (
          <AdviceLine key={f.id} f={f} />
        ))}
      </ul>
    </div>
  );
}
