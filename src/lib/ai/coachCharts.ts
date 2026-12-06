/**
 * Graphiques dans les réponses du Coach IA.
 *
 * Le modèle écrit un bloc ```chart … ``` (JSON) ; l'app le retire du texte et le
 * dessine sous la réponse. Spécification volontairement petite, pour un petit
 * modèle local :
 *   {"type":"bar"|"line","title":"…","unit":"lap"|"s"|"%"|"km/h"|…,
 *    "labels":["Spa","Monza"],"series":[{"name":"Mon record","values":[138.2,107.9]}]}
 * `unit: "lap"` = temps au tour en secondes, affichés m:ss.mmm.
 * Bloc invalide ou incomplet (réponse en cours) : retiré du texte, non dessiné.
 */

export interface CoachChartSeries {
  name: string;
  values: (number | null)[];
}

export interface CoachChart {
  type: "bar" | "line";
  title: string;
  unit: string;
  labels: string[];
  series: CoachChartSeries[];
}

/** Consigne au modèle (en anglais, comme le contexte) : quand et comment écrire un graphique. */
export const COACH_CHART_HINT = [
  "To compare several items (tracks, cars, sessions, drivers, laps), you may add ONE chart after the text, values copied from the data only:",
  '```chart',
  '{"type":"bar","title":"Best lap per track","unit":"lap","labels":["Spa","Monza"],"series":[{"name":"You","values":[138.242,107.904]}]}',
  '```',
  'unit: "lap" (lap time in seconds), "s", "%", "km/h". type "line" for a progression over time. Up to 4 series. Never a chart for a single value.',
  "The example above only shows the format: write the title, the labels and the series names in the language of your answer (never in English unless you answer in English). Each label names what its bar is (track, car, class, session date), never empty.",
].join("\n");

/** Bornes : un graphique lisible, pas un tableau de données. */
const MAX_POINTS = 30;
const MAX_SERIES = 4;
const MAX_CHARTS = 3;

/** Valide et borne une spécification lue dans la réponse ; null si inutilisable. */
export function parseCoachChart(raw: unknown): CoachChart | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const labels = Array.isArray(o.labels) ? o.labels.slice(0, MAX_POINTS).map((l) => String(l ?? "")) : [];
  if (!labels.length) return null;
  const toNum = (v: unknown): number | null => {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v !== "string") return null;
    const s = v.trim().replace(",", ".");
    // Temps écrit « 1:53.760 » au lieu de secondes : converti, sinon la barre disparaît.
    const lap = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(s);
    const n = lap ? Math.round((Number(lap[1]) * 60 + Number(lap[2])) * 1000) / 1000 : s === "" ? NaN : Number(s);
    return Number.isFinite(n) ? n : null;
  };
  const series = (Array.isArray(o.series) ? o.series : [])
    .slice(0, MAX_SERIES)
    .map((s, i) => {
      const so = (s ?? {}) as Record<string, unknown>;
      const values = (Array.isArray(so.values) ? so.values : []).slice(0, labels.length).map(toNum);
      while (values.length < labels.length) values.push(null);
      return { name: String(so.name ?? `#${i + 1}`), values };
    })
    .filter((s) => s.values.some((v) => v != null));
  if (!series.length) return null;
  // Pas de graphique sans données lisibles (mainteneur, 2026-12-06) : on ne garde que
  // les points qui ont un libellé ET au moins une valeur ; il en faut deux, et pas
  // tous identiques (des barres toutes égales ne montrent rien).
  const keep = labels.map((l, i) => l.trim() !== "" && series.some((s) => s.values[i] != null));
  const kept = (xs: readonly unknown[]) => xs.filter((_, i) => keep[i]);
  const outLabels = kept(labels) as string[];
  const outSeries = series
    .map((s) => ({ name: s.name, values: kept(s.values) as (number | null)[] }))
    .filter((s) => s.values.some((v) => v != null));
  const nums = outSeries.flatMap((s) => s.values).filter((v): v is number => v != null);
  if (outLabels.length < 2 || new Set(nums).size < 2) return null;
  return {
    type: o.type === "line" ? "line" : "bar",
    title: String(o.title ?? ""),
    unit: String(o.unit ?? ""),
    labels: outLabels,
    series: outSeries,
  };
}

/** Retire les blocs ```chart``` du texte (même incomplets) et renvoie les graphiques valides. */
export function splitCharts(text: string): { body: string; charts: CoachChart[] } {
  const charts: CoachChart[] = [];
  const body = text.replace(/```chart[^\n]*\n?([\s\S]*?)(?:```|$)/gi, (_m, json: string) => {
    if (charts.length < MAX_CHARTS) {
      try {
        const c = parseCoachChart(JSON.parse(json));
        if (c) charts.push(c);
      } catch {
        /* bloc incomplet (réponse en cours) ou JSON invalide : rien à dessiner */
      }
    }
    return "";
  });
  return { body: body.replace(/\n{3,}/g, "\n\n").trim(), charts };
}
