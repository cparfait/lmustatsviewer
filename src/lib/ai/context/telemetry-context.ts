/**
 * Contexte de données pour le Coach IA sur une session de **télémétrie**
 * (fichier `.duckdb`). Source = `TelemetryMeta` (déjà chargé par la page).
 *
 * Étiquettes en anglais (compact). Mode dégradé assumé : sans tour complet, on
 * exploite les durées de tours + la liste des canaux enregistrés, et on signale
 * ce qui manque pour une analyse fine par virage.
 */

import { COACH_CHART_HINT } from "../coachCharts";
import { formatTime } from "../../utils";
import type { TelemetryMeta, TelemetryChannelData } from "../../api";
import { cachedConfigFlag, FLAG_OFFICIAL_LAPS } from "../../configFlag";
import { bestCompleteLap, fastestOfficialLap, hasOfficialTimes, lapStatuses } from "../../telemetry/officialLaps";
import { DETECTED_CORNERS_NOTE } from "../knowledge/corner-numbering";

const MAX_LAPS = 30;

/** Canaux de réglages électroniques enregistrés (mêmes noms que la page Télémétrie). */
export const ELEC_CHANNELS = [
  "ABSLevel",
  "TCLevel",
  "TCCut",
  "TCSlipAngle",
  "FuelMixtureMap",
  "Brake Bias Rear",
];

const ELEC_LABEL: Record<string, string> = {
  ABSLevel: "ABS",
  TCLevel: "TC",
  TCCut: "TC Cut",
  TCSlipAngle: "TC Slip angle",
  FuelMixtureMap: "Engine map",
  "Brake Bias Rear": "Brake bias",
};

function fmtElec(name: string, v: number): string {
  // Brake Bias Rear = fraction ARRIÈRE (0.46 → 46 % à l'arrière). On l'exprime
  // explicitement avant:arrière comme dans le jeu (54.0:46.0), sinon le modèle lit
  // « 46 % » comme la répartition avant et inverse ses conseils.
  if (name === "Brake Bias Rear") {
    const rear = v > 1.5 ? v : v * 100;
    return `${(100 - rear).toFixed(1)}:${rear.toFixed(1)} (front:rear)`;
  }
  return String(Math.round(v));
}

/**
 * Résumé des réglages électroniques enregistrés : valeur courante (dernier
 * échantillon) + plage si elle a varié pendant la session. Sert au coach pour
 * proposer des ajustements ABS/TC/map/brake bias ancrés sur les données.
 */
export function buildElectronicsSummary(data: TelemetryChannelData): string {
  const lines: string[] = [];
  for (const name of ELEC_CHANNELS) {
    const series = data.channels.find((c) => c.name === name);
    if (!series) continue;
    const vals = (series.values[0] ?? []).filter((x) => Number.isFinite(x));
    if (vals.length === 0) continue;
    const last = vals[vals.length - 1];
    let min = vals[0];
    let max = vals[0];
    for (const x of vals) {
      if (x < min) min = x;
      if (x > max) max = x;
    }
    const label = ELEC_LABEL[name] ?? name;
    lines.push(
      min === max
        ? `${label}: ${fmtElec(name, last)}`
        : `${label}: ${fmtElec(name, last)} (varied ${fmtElec(name, min)}–${fmtElec(name, max)})`,
    );
  }
  return lines.join("\n");
}

export interface TelemetryContext {
  text: string;
  carClass: string;
  hasLaps: boolean;
}

export function buildTelemetryContext(
  meta: TelemetryMeta,
  electronicsText?: string,
  cornersText?: string,
  comparisonText?: string,
  metricsText?: string,
  theoreticalBestText?: string,
  /** Mémoire longitudinale du combo (via `buildComboHistoryText`), si disponible. */
  historyText?: string,
  /** Connaissance circuit couplée (freinages + vidéo, via `buildTrackKnowledgeText`). */
  trackKnowledgeText?: string,
  /** Setup `.svm` de la session rattachée (via `buildSetupSummary`), si disponible. */
  setupText?: string,
): TelemetryContext {
  const info = meta.info;
  const car = info.car_model || info.car_name || "";
  const lines: string[] = [];

  lines.push("## Telemetry recording");
  lines.push(`Track: ${info.track} (${info.track_layout}) — ${info.session_type}`);
  if (car) lines.push(`Car: ${car} (${info.car_class})`);
  lines.push(
    `Driver: ${info.driver || "?"} · Weather: ${info.weather || "?"} · Recorded: ${info.recording_time || "?"}`,
  );
  lines.push(`Recording duration: ${meta.duration.toFixed(0)}s · Laps recorded: ${meta.laps.length}`);

  // Tours + meilleur
  const laps = meta.laps.filter((l) => l.duration > 0);
  const official = cachedConfigFlag(FLAG_OFFICIAL_LAPS) && hasOfficialTimes(meta.laps);
  if (official) {
    // Chronos officiels du jeu (ceux du fichier de résultats) : le tour de sortie et
    // le dernier segment non bouclé ne sont plus présentés comme des tours.
    const st = lapStatuses(meta.laps);
    const best = fastestOfficialLap(meta.laps);
    lines.push("");
    lines.push("## Laps (official game lap times — invalid = cancelled by the game, pause = abnormally long lap excluded, partial = not completed)");
    for (const l of meta.laps.slice(0, MAX_LAPS)) {
      const s = st.get(l.lap);
      const time = l.game_time != null ? formatTime(l.game_time) : "—";
      const tag = l.lap === best?.lap ? "  ← fastest" : s && s !== "valid" ? `  (${s})` : "";
      lines.push(`L${l.lap}: ${time}${tag}`);
    }
    if (meta.laps.length > MAX_LAPS) lines.push(`… (${meta.laps.length - MAX_LAPS} more)`);
    if (best?.game_time != null) lines.push(`Fastest lap: ${formatTime(best.game_time)} (L${best.lap})`);
  } else if (laps.length > 0) {
    // Parmi les tours entiers seulement : un bout de tour n'est pas le meilleur (audit 2027-01-01, K-8).
    const best = bestCompleteLap(meta.laps);
    lines.push("");
    lines.push("## Laps (duration)");
    for (const l of laps.slice(0, MAX_LAPS)) {
      const tag = l.lap === best?.lap ? "  ← fastest" : "";
      lines.push(`L${l.lap}: ${formatTime(l.duration)}${tag}`);
    }
    if (laps.length > MAX_LAPS) lines.push(`… (${laps.length - MAX_LAPS} more)`);
    if (best) lines.push(`Fastest lap: ${formatTime(best.duration)} (L${best.lap})`);
  }

  // Virages détectés (« C… ») : une seule note pour tous les blocs qui les citent.
  if ([metricsText, theoreticalBestText, comparisonText, cornersText].some((t) => t && t.trim())) {
    lines.push("");
    lines.push(DETECTED_CORNERS_NOTE);
  }

  // Métriques de pilotage par phase (freinage/entrée/milieu/sortie, hybride…).
  if (metricsText && metricsText.trim()) {
    lines.push("");
    lines.push(metricsText);
  }

  // Référence « meilleur théorique self » (best apex par virage sur tous les tours).
  if (theoreticalBestText && theoreticalBestText.trim()) {
    lines.push("");
    lines.push(theoreticalBestText);
  }

  // Comparaison par virage vs tour de référence (si l'utilisateur en a choisi un).
  if (comparisonText && comparisonText.trim()) {
    lines.push("");
    lines.push(comparisonText);
  }

  // Virages du tour le plus rapide (point de freinage + vitesse mini).
  if (cornersText && cornersText.trim()) {
    lines.push("");
    lines.push("## Corners (fastest lap — braking point + apex speed)");
    lines.push(cornersText);
  }

  // Connaissance circuit couplée (freinages ApexPoints + guide vidéo) — à
  // confronter aux points de freinage réels ci-dessus.
  if (trackKnowledgeText && trackKnowledgeText.trim()) {
    lines.push("");
    lines.push(trackKnowledgeText);
  }

  // Réglages électroniques enregistrés (ajustables) → le coach peut les commenter.
  if (electronicsText && electronicsText.trim()) {
    lines.push("");
    lines.push("## Electronics (recorded — adjustable: ABS / TC / engine map / brake bias)");
    lines.push(electronicsText);
  }

  // Setup réel de la session rattachée → conseils de réglage ancrés.
  if (setupText && setupText.trim()) {
    lines.push("");
    lines.push(setupText);
  }

  // Mémoire longitudinale : historique du combo (PB, tendance secteurs).
  if (historyText && historyText.trim()) {
    lines.push("");
    lines.push(historyText);
  }

  // Canaux disponibles (le modèle sait sur quoi il PEUT raisonner)
  if (meta.channels.length > 0) {
    lines.push("");
    lines.push(`## Channels recorded (${meta.channels.length})`);
    lines.push(meta.channels.map((c) => c.name).join(", "));
  }

  lines.push("");
  lines.push("## Not available");
  if (!cornersText || !cornersText.trim()) {
    lines.push("- Per-corner braking/apex analysis: no full lap available in this recording.");
  }
  if (!setupText || !setupText.trim()) lines.push("- Car setup (.svm): not linked.");

  lines.push("", "## Charts", COACH_CHART_HINT);
  return { text: lines.join("\n"), carClass: info.car_class, hasLaps: laps.length > 0 };
}
