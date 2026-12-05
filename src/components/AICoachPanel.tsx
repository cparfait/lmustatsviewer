import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Brain,
  Loader2,
  Sparkles,
  FileText,
  ChevronRight,
  Volume2,
  Square,
  Copy,
  MessageSquarePlus,
  Check,
  Send,
  X,
  Headphones,
  CircleStop,
  Mic,
  Pin,
  Target,
  Youtube,
  ExternalLink,
  TrendingUp,
  AlertTriangle,
  Timer,
  Fuel,
  ListChecks,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { ClassBadge } from "@/components/ClassBadge";
import { Card } from "@/components/ui/card";
import { TableTitle } from "@/components/TableTitle";
import { Input } from "@/components/ui/input";
import { startCapture, stopCapture, pcmToBase64 } from "@/lib/mic";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app";
import { setups, live, ai } from "@/lib/api";
import type { SessionDetail, TelemetryMeta, CoachNote } from "@/lib/api";
import { fetchBenchmarks, findBenchmark, computeTier } from "@/lib/ohne_speed";
import { formatTime } from "@/lib/utils";
import { getProvider } from "@/lib/ai/providers";
import { ollamaIsLoaded, ollamaLoadUrl, ollamaLoadedUrl } from "@/lib/ai/providers/ollama";
import { converseStream, friendlyError } from "@/lib/ai/coach";
import { buildPostRaceContext } from "@/lib/ai/context/postrace-context";
import { computeDebrief, debriefContextText } from "@/lib/debrief/compute";
import { loadRecurring } from "@/lib/debrief/load";
import { recurringContextText } from "@/lib/debrief/recurring";
import {
  buildDriverHistoryText,
  buildTrackHistoryText,
} from "@/lib/ai/context/driver-history-context";
import { buildLiveCoachContext } from "@/lib/ai/context/records-context";
import { buildTrackKnowledgeText } from "@/lib/ai/knowledge/track-knowledge";
import { getVideoGuide } from "@/lib/ai/knowledge/video-guides";
import { splitAnswer, type LapLinks } from "@/lib/ai/lapLinks";
import { registerCoachDictation } from "@/lib/coachDictation";
import { splitCharts } from "@/lib/ai/coachCharts";
import { CoachChart } from "@/components/CoachChart";
import { TrackMentionChip } from "@/components/TrackMentionChip";
import i18nGlobal from "@/i18n";
import { buildSetupSummary } from "@/lib/ai/context/setup-context";
import { driverStyleContext } from "@/lib/ai/context/lab-context";
import { buildTelemetryContext } from "@/lib/ai/context/telemetry-context";
import {
  buildSessionTelemetryText,
  loadElectronicsText,
  loadCornerNamer,
  loadFastestLapTexts,
  loadLinkedSetupText,
  loadTheoreticalBestText,
} from "@/lib/ai/context/session-telemetry";
import type { CornerNamer } from "@/lib/ai/knowledge/corner-numbering";
import { buildCommunityReferenceText } from "@/lib/ai/context/community-context";
import { loadEventLocator, type EventLocator } from "@/lib/eventLocator";
import { summarizeLapAnalysis, type LapAnalysis } from "@/lib/telemetry/analysis";
import {
  postRacePrompt,
  POST_RACE_MAX_TOKENS,
  type PostRaceMode,
} from "@/lib/ai/prompts/postrace";
import { announceAnswer, cancelSpeech, speak } from "@/lib/voice";
import { stripMarkdown } from "@/lib/ai/stripMarkdown";

/** Nombre de tours d'historique envoyés (en plus du 1er message qui porte le contexte). */
const HISTORY_TAIL = 8;
/** Budget de tokens pour une question libre de suivi. */
const ASK_MAX_TOKENS = 600;

type Turn = { role: "user" | "assistant"; content: string; display?: string };

/** Objectif structuré proposé par le coach (bloc JSON de l'analyse complète). */
export interface CoachObjective {
  title: string;
  metric?: string;
  current?: string;
  target?: string;
}

/**
 * Sépare la réponse du coach en corps markdown + objectifs structurés.
 * Le bloc ```json est masqué même incomplet (streaming en cours) ; JSON
 * invalide → simplement ignoré (le texte reste intact).
 */
function splitObjectives(text: string): { body: string; objectives: CoachObjective[] } {
  const m = /```(?:json)?\s*([\s\S]*?)(?:```|$)/.exec(text);
  if (!m || !m[1].trimStart().startsWith("{")) return { body: text, objectives: [] };
  const body = (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim();
  try {
    const parsed = JSON.parse(m[1]) as { objectives?: CoachObjective[] };
    const objectives = Array.isArray(parsed.objectives)
      ? parsed.objectives
          .filter((o): o is CoachObjective => !!o && typeof o.title === "string")
          .slice(0, 5)
      : [];
    return { body, objectives };
  } catch {
    return { body, objectives: [] }; // bloc incomplet (stream) ou JSON invalide
  }
}

/**
 * Repères mis en valeur dans les réponses, pour la lecture en diagonale :
 * écart signé en secondes (« +0.357s » perdu en rouge, « -0.08 s » gagné en vert),
 * secteur (« S2 »), virage (« C3 [La Source (T1)] », « T4 ») et vitesse (« 212 km/h »).
 */
const TOKEN_RE =
  /([+\-−]\d+(?:[.,]\d+)?\s?s(?![\wÀ-ÿ]))|(\bS[1-3]\b)|(\b[CT]\d{1,2}(?:\s\[[^\]\n]{1,48}\])?(?![\wÀ-ÿ]))|(\b\d{2,3}(?:[.,]\d)?\s?km\/h)|(?<![\wÀ-ÿ-])(Hypercar|Hyper|LMP2 WEC|LMP2 ELMS|LMP2|LMP3|GT3|GTE)(?![\wÀ-ÿ-]|\s(?:R|Evo)\b)/g;

const CHIP = "whitespace-nowrap rounded px-1 py-px text-[0.92em] font-semibold tabular-nums";

/** Colore écarts, secteurs, virages et vitesses d'un fragment de texte. */
function renderDeltas(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const at = m.index ?? 0;
    const before = text.slice(0, at);
    // Signe collé à un mot ou à un chiffre (« S1-0.5s », plage « 2-3s ») : pas un écart.
    if (m[1] && /[\wÀ-ÿ.,]$/.test(before)) continue;
    if (at > last) out.push(<Fragment key={`${keyBase}-${n++}`}>{text.slice(last, at)}</Fragment>);
    const tok = m[0];
    if (m[5]) {
      // Classe de voiture : même pastille colorée que dans le reste de l'app.
      out.push(<ClassBadge key={`${keyBase}-${n++}`} carClass={tok} />);
      last = at + tok.length;
      continue;
    }
    let cls: string;
    if (m[1]) {
      cls = cn(
        "whitespace-nowrap font-semibold tabular-nums",
        !/[1-9]/.test(tok)
          ? "text-muted-foreground"
          : tok.startsWith("+")
            ? "text-red-600 dark:text-red-400"
            : "text-emerald-600 dark:text-emerald-400",
      );
    } else if (m[2]) {
      cls = cn(CHIP, "bg-sky-500/15 text-sky-700 dark:text-sky-300");
    } else if (m[3]) {
      cls = cn(CHIP, "bg-amber-500/15 text-amber-800 dark:text-amber-300");
    } else {
      cls = "whitespace-nowrap font-semibold tabular-nums text-foreground";
    }
    out.push(
      <span key={`${keyBase}-${n++}`} className={cls}>
        {tok}
      </span>,
    );
    last = at + tok.length;
  }
  if (last < text.length) out.push(<Fragment key={`${keyBase}-${n++}`}>{text.slice(last)}</Fragment>);
  return out;
}

/** Temps cliquables + écarts colorés sur un fragment de texte. */
function renderRich(text: string, links: LapLinks | undefined, keyBase: string): ReactNode[] {
  return splitAnswer(text, links).flatMap<ReactNode>((part, i) =>
    typeof part === "string"
      ? renderDeltas(part, `${keyBase}-${i}`)
      : "mention" in part
        ? [<TrackMentionChip key={`${keyBase}-${i}`} mention={part.mention} word={part.word} />]
        : [
          <Link
            key={`${keyBase}-${i}`}
            to={part.link.href ?? `/sessions/${part.link.sessionId}`}
            title={part.link.hint}
            className="font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
          >
            {part.time}
          </Link>,
        ],
  );
}

/** Rendu inline minimal : **gras** + temps cliquables + écarts colorés. */
function renderInline(text: string, links?: LapLinks): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((p, i) => {
    const m = /^\*\*([^*]+)\*\*$/.exec(p);
    return m ? (
      <strong key={i} className="font-semibold text-foreground">
        {renderRich(m[1], links, `b${i}`)}
      </strong>
    ) : (
      <Fragment key={i}>{renderRich(p, links, `t${i}`)}</Fragment>
    );
  });
}

/** Teinte d'une rubrique de l'analyse (déduite de son titre, 5 langues). */
type Tone = "good" | "warn" | "sector" | "strategy" | "action" | "neutral";

const TONES: Record<Tone, { card: string; accent: string; badge: string; dot: string; icon: typeof Brain | null }> = {
  good: {
    card: "border-emerald-500/30 bg-emerald-500/5",
    accent: "text-emerald-700 dark:text-emerald-400",
    badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    dot: "bg-emerald-500",
    icon: TrendingUp,
  },
  warn: {
    card: "border-amber-500/35 bg-amber-500/5",
    accent: "text-amber-700 dark:text-amber-400",
    badge: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    dot: "bg-amber-500",
    icon: AlertTriangle,
  },
  sector: {
    card: "border-sky-500/30 bg-sky-500/5",
    accent: "text-sky-700 dark:text-sky-400",
    badge: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
    dot: "bg-sky-500",
    icon: Timer,
  },
  strategy: {
    card: "border-violet-500/30 bg-violet-500/5",
    accent: "text-violet-700 dark:text-violet-400",
    badge: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
    dot: "bg-violet-500",
    icon: Fuel,
  },
  action: {
    card: "border-primary/35 bg-primary/5",
    accent: "text-primary",
    badge: "bg-primary/15 text-primary",
    dot: "bg-primary",
    icon: ListChecks,
  },
  neutral: {
    card: "border-border bg-muted/30",
    accent: "text-foreground",
    badge: "bg-muted text-muted-foreground",
    dot: "bg-muted-foreground/60",
    icon: null,
  },
};

/** Mots-clés de titre → teinte (FR/EN/ES/DE/IT). L'ordre compte : « points
 *  d'amélioration » doit gagner sur « points forts ». */
const TONE_RULES: [RegExp, Tone][] = [
  [/am[ée]lior|improv|mejor|verbesser|miglior|faibl|weak|d[ée]bil|schw[aä]ch|debol|erreur|error|fehler|errore/i, "warn"],
  [/recomm|recomend|empfehl|raccomand|conseil|consej|consigl|priori|next step|prochaine/i, "action"],
  [/strat/i, "strategy"],
  [/secte|sector|sektor|settor/i, "sector"],
  [/force|fort|strength|strong|fuerte|st[aä]rk|forza|positi/i, "good"],
];

function toneOf(title: string): Tone {
  return TONE_RULES.find(([re]) => re.test(title))?.[1] ?? "neutral";
}

type MdBlock = { kind: "p"; text: string } | { kind: "ul"; items: string[] };
interface MdSection {
  /** Titre de rubrique ; absent pour le texte qui précède la première rubrique. */
  title?: string;
  blocks: MdBlock[];
}

/** Titre explicite : `## Titre`, ligne entièrement en gras, ou `1. **Titre**`. */
function headingOf(line: string): string | null {
  const h = /^#{1,6}\s+(.*)$/.exec(line);
  if (h) return h[1].replace(/\*\*/g, "").trim();
  const b = /^\s*((?:\d+[.)]\s*)?)\*\*([^*]+)\*\*\s*:?\s*$/.exec(line);
  return b ? `${b[1]}${b[2]}`.trim() : null;
}

interface MdLine {
  kind: "h" | "li" | "p";
  text: string;
  indent: number;
  /** Numéro d'un élément de liste numérotée (« 1. »). */
  num?: string;
}

function tokenize(text: string): MdLine[] {
  const out: MdLine[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    const title = headingOf(line);
    if (title !== null) {
      out.push({ kind: "h", text: title, indent });
      continue;
    }
    const li = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
    out.push(li ? { kind: "li", text: li[2], indent, num: li[1] } : { kind: "p", text: line.trim(), indent });
  }
  return out;
}

/**
 * Titre implicite : les modèles écrivent souvent leurs rubriques sans gras ni
 * `#` (« 1. Forces » suivi de puces). Une ligne courte qui introduit une liste
 * est donc promue en titre : élément suivi de puces plus indentées, élément
 * numéroté suivi de puces simples, ou ligne seule suivie d'une liste.
 */
function impliedHeading(cur: MdLine, next: MdLine | undefined): string | null {
  if (!next || next.kind !== "li" || cur.kind === "h") return null;
  const bare = cur.text.replace(/\*\*/g, "").replace(/\s*:\s*$/, "").trim();
  if (bare.length > 70 || /[.!?]$/.test(bare)) return null;
  const numbered = cur.num ? `${cur.num}. ${bare}` : bare;
  if (cur.kind === "p") return numbered;
  if (next.indent > cur.indent) return numbered;
  return cur.num && !next.num ? numbered : null;
}

/** « Libellé : texte » sans gras → libellé mis en gras (comme le font la plupart des modèles). */
function boldLabel(item: string): string {
  if (item.includes("**")) return item;
  const m = /^([^:.!?—–]{2,40}?)\s?(?::|—|–)\s+(\S.*)$/.exec(item);
  return m ? `**${m[1]} :** ${m[2]}` : item;
}

/** Découpe la réponse en rubriques (titres) contenant paragraphes et listes. */
function parseSections(text: string): MdSection[] {
  const lines = tokenize(text);
  const sections: MdSection[] = [{ blocks: [] }];
  let list: string[] | null = null;
  const cur = () => sections[sections.length - 1];
  lines.forEach((ln, i) => {
    const title = ln.kind === "h" ? ln.text : impliedHeading(ln, lines[i + 1]);
    if (title !== null) {
      list = null;
      sections.push({ title, blocks: [] });
    } else if (ln.kind === "li") {
      if (!list) {
        list = [];
        cur().blocks.push({ kind: "ul", items: list });
      }
      list.push(boldLabel(ln.text));
    } else {
      list = null;
      cur().blocks.push({ kind: "p", text: ln.text });
    }
  });
  return sections.filter((s) => s.title !== undefined || s.blocks.length > 0);
}

/** Paragraphes et listes d'une rubrique ; puces à la couleur de la rubrique. */
function SectionBody({ blocks, tone, links }: { blocks: MdBlock[]; tone: Tone; links?: LapLinks }) {
  return (
    <div className="space-y-2">
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>{renderInline(b.text, links)}</p>
        ) : (
          <ul key={i} className="space-y-2">
            {b.items.map((it, j) => {
              // Libellé reconnu (« Point faible : … ») : la puce prend sa couleur.
              const label = /^\*\*([^*]+)\*\*/.exec(it)?.[1];
              const own = label ? toneOf(label) : "neutral";
              return (
                <li key={j} className="flex gap-2.5">
                  <span
                    className={cn("mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full", TONES[own !== "neutral" ? own : tone].dot)}
                  />
                  <span className="min-w-0">{renderInline(it, links)}</span>
                </li>
              );
            })}
          </ul>
        ),
      )}
    </div>
  );
}

/** Carte d'une rubrique : pastille numérotée, titre et icône à la couleur du sujet. */
function SectionCard({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: (tone: Tone) => ReactNode;
}) {
  const num = /^(\d+)[.)]\s*(.*)$/.exec(title);
  const label = num ? num[2] : title;
  const tone = toneOf(label);
  const T = TONES[tone];
  const Icon = T.icon;
  return (
    <section className={cn("rounded-lg border p-3 sm:p-4", T.card, className)}>
      <header className="mb-3 flex items-center gap-2">
        {num && (
          <span
            className={cn(
              "flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold tabular-nums",
              T.badge,
            )}
          >
            {num[1]}
          </span>
        )}
        <h3 className={cn("text-sm font-semibold tracking-wide", T.accent)}>{label}</h3>
        {Icon && <Icon className={cn("ml-auto h-4 w-4 shrink-0 opacity-70", T.accent)} />}
      </header>
      {children(tone)}
    </section>
  );
}

/**
 * Réponse sans rubrique mais faite de quelques points à libellé (analyse rapide :
 * point fort / point faible / priorité) → un point par carte. Seulement si au
 * moins un libellé est reconnu (`toneOf`), pour ne pas transformer en cartes
 * n'importe quelle liste d'une réponse de conversation.
 */
function labelledPoints(
  sections: MdSection[],
): { lead: string[]; points: { title: string; text: string }[] } | null {
  const entries = sections.flatMap((s) =>
    s.blocks.flatMap((b) => (b.kind === "ul" ? b.items : [boldLabel(b.text)])),
  );
  const lead: string[] = [];
  const points: { title: string; text: string }[] = [];
  for (const e of entries) {
    const m = /^\*\*([^*]+?)\s*:?\s*\*\*\s*(?::|—|–)?\s*(\S.*)$/.exec(e);
    if (m) points.push({ title: m[1].trim(), text: m[2] });
    else if (points.length === 0 && lead.length === 0) lead.push(e); // phrase d'accroche
    else return null;
  }
  if (points.length < 2 || points.length > 6) return null;
  return points.some((pt) => toneOf(pt.title) !== "neutral") ? { lead, points } : null;
}

/**
 * Rendu de la réponse du coach, sans dépendance : chaque rubrique titrée devient
 * une carte colorée selon son sujet (forces, axes de progrès, secteurs, stratégie,
 * recommandations), sur deux colonnes quand la fenêtre est assez large. L'analyse
 * rapide (trois points à libellé) a une carte par point. Toute autre réponse sans
 * titre (question de suivi) reste un texte simple.
 */
export function CoachMarkdown({ text, links, streaming }: { text: string; links?: LapLinks; streaming?: boolean }) {
  const sections = parseSections(text);
  const intro = sections.filter((s) => s.title === undefined);
  const cards = sections.filter((s) => s.title !== undefined);
  const points = cards.length === 0 ? labelledPoints(intro) : null;
  if (points) {
    return (
      <div className="@container space-y-3 text-sm leading-relaxed text-foreground/85">
        {points.lead.map((l, i) => (
          <p key={i}>{renderInline(l, links)}</p>
        ))}
        <div className={cn("grid gap-3", points.points.length === 3 ? "@3xl:grid-cols-3" : "@2xl:grid-cols-2")}>
          {points.points.map((pt, i) => (
            <SectionCard key={i} title={pt.title}>
              {() => <p>{renderInline(pt.text, links)}</p>}
            </SectionCard>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="@container space-y-3 text-sm leading-relaxed text-foreground/85">
      {cards.length === 0 && intro.length > 0 ? (
        // Réponse libre : une carte discrète à la couleur du coach, repères colorés dedans.
        <div className="space-y-2 rounded-lg border border-primary/25 bg-primary/[0.04] p-3 sm:p-4">
          {intro.map((s, i) => (
            <SectionBody key={`i${i}`} blocks={s.blocks} tone="action" links={links} />
          ))}
        </div>
      ) : (
        intro.map((s, i) => <SectionBody key={`i${i}`} blocks={s.blocks} tone="neutral" links={links} />)
      )}
      {cards.length > 0 && (
        <div className="grid items-start gap-3 @2xl:grid-cols-2">
          {cards.map((s, i) => {
            // Rubrique seule sur sa ligne : pleine largeur — sauf pendant l'écriture,
            // où la suivante arrive (évite un saut de mise en page à chaque rubrique).
            const alone = i === cards.length - 1 && cards.length % 2 === 1 && !streaming;
            return (
              <SectionCard key={i} title={s.title ?? ""} className={alone ? "@2xl:col-span-2" : undefined}>
                {(tone) => <SectionBody blocks={s.blocks} tone={tone} links={links} />}
              </SectionCard>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Tour assistant : corps markdown + cartes d'objectifs mesurables (épinglables). */
function AssistantTurn({
  text,
  canPin,
  onPin,
  pinLabel,
  header,
  links,
  streaming,
}: {
  text: string;
  /** Réponse en cours d'écriture (mise en page figée tant qu'elle arrive). */
  streaming?: boolean;
  links?: LapLinks;
  canPin: boolean;
  onPin: (o: CoachObjective) => Promise<void>;
  pinLabel: string;
  header: string;
}) {
  // Graphiques retirés d'abord : sinon leur bloc ``` masquerait celui des objectifs.
  const charted = splitCharts(text);
  const split = splitObjectives(charted.body);
  const objectives = split.objectives;
  // Rien de lisible hors d'un bloc JSON non refermé (réponse coupée, modèle qui
  // ouvre ses objectifs d'emblée) : on montre le texte brut plutôt qu'un vide.
  const body = !streaming && !objectives.length && !split.body.trim() ? charted.body : split.body;
  const [done, setDone] = useState<number[]>([]);
  const pin = async (o: CoachObjective, i: number) => {
    await onPin(o);
    setDone((d) => (d.includes(i) ? d : [...d, i]));
  };
  return (
    <div>
      <CoachMarkdown text={body} links={links} streaming={streaming} />
      {charted.charts.map((c, i) => (
        <CoachChart key={i} chart={c} />
      ))}
      {objectives.length > 0 && (
        <div className="@container mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
            <Target className="h-3.5 w-3.5" />
            {header}
          </div>
          <div className="grid gap-2 @md:grid-cols-2 @3xl:grid-cols-3">
          {objectives.map((o, i) => (
            <div
              key={i}
              className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs"
            >
              <div className="flex-1">
                <div className="font-medium">{o.title}</div>
                {(o.metric || o.target) && (
                  <div className="text-muted-foreground">
                    {[o.metric, o.current && o.target ? `${o.current} → ${o.target}` : o.target]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
              </div>
              {canPin && (
                <button
                  type="button"
                  className="shrink-0 text-muted-foreground hover:text-primary disabled:text-emerald-500"
                  disabled={done.includes(i)}
                  onClick={() => void pin(o, i)}
                  aria-label={pinLabel}
                  title={pinLabel}
                >
                  {done.includes(i) ? <Check className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Panneau Coach IA générique : prend un **contexte de données** déjà construit
 * (`contextText`) et tient une **conversation continue** (analyse + questions de
 * suivi) dans une modale, avec lecture audio (TTS) et copie. Le contexte n'est
 * injecté qu'une fois (1er message) pour économiser les tokens.
 */
/** Fil de conversation par cible (`resetKey`), le temps de la session de l'app. */
const threadCache = new Map<string, Turn[]>();

/** Analyse préréglée affichée en tuile dans CoachPanel. */
export interface CoachPreset {
  label: string;
  desc: string;
  /** Consigne envoyée au modèle (le fil affiche `label`). */
  prompt: string;
  maxTokens: number;
  /** Données propres à cette analyse, jointes à la consigne. */
  extraContext?: () => Promise<string>;
}

export function CoachPanel({
  getContext,
  resetKey,
  combo,
  showVideoGuide = true,
  lapLinks,
  modes = true,
  title,
  followUpContext,
  inline = false,
  presets,
}: {
  /** Analyses préréglées (page Coach : « Bilan complet ») : une tuile chacune. */
  presets?: CoachPreset[];
  /** Fil affiché dans la carte (page Coach) au lieu d'une fenêtre. */
  inline?: boolean;
  /** Données à joindre à une question de suivi (ex. page Coach : circuits nouvellement cités) ; "" = rien. */
  followUpContext?: (question: string) => Promise<string>;
  /** Tuiles « Analyse rapide / complète » (analyse d'une séance) ; faux sur la page Coach. */
  modes?: boolean;
  /** Titre de la carte et de la fenêtre ; par défaut « Coach IA — analyse post-course ». */
  title?: string;
  /** Construit le contexte de données AU MOMENT de l'envoi (live = snapshot frais).
   *  `question` permet d'adapter le contexte (ex. joindre l'historique seulement
   *  si la question vocale/live est historique). Ignoré par le post-course. */
  getContext: (question?: string) => string | Promise<string>;
  /** Identifiant stable de la cible (session/fichier/"live") : son changement réinitialise le fil. */
  resetKey: string;
  /** Combo circuit/voiture — clé des objectifs épinglés ; absent = épinglage désactivé. */
  combo?: { track: string; trackCourse: string; car: string; carClass: string };
  /** Lien vers le guide vidéo du combo. Faux quand la page lui donne son propre onglet. */
  showVideoGuide?: boolean;
  /** Temps au tour du contexte → session d'origine (rendus cliquables). */
  lapLinks?: LapLinks;
}) {
  const { t, i18n } = useTranslation();
  const aiProvider = useAppStore((s) => s.aiProvider);
  const aiModel = useAppStore((s) => s.aiModel);
  const aiProviderKeys = useAppStore((s) => s.aiProviderKeys);
  const aiSystemPromptByLang = useAppStore((s) => s.aiSystemPromptByLang);
  const aiSystemPrompt = aiSystemPromptByLang[i18n.language.slice(0, 2).toLowerCase()] ?? "";

  const provider = getProvider(aiProvider);
  // La clé est propre au fournisseur (intégré comme custom).
  const aiApiKey = aiProviderKeys[aiProvider] ?? "";
  const needsKey = provider?.needsKey ?? true;
  const ready = !!provider && !!aiModel && (!needsKey || !!aiApiKey);

  // Fournisseur local sans clé (Ollama…) : « configuré » ne prouve pas qu'il
  // tourne. On interroge sa liste de modèles pour dire tout de suite s'il est
  // éteint/absent ou si le modèle choisi n'y est pas installé.
  const [reach, setReach] = useState<"ok" | "checking" | "down" | "noModel">("ok");
  const [reachTry, setReachTry] = useState(0);
  useEffect(() => {
    const p = getProvider(aiProvider);
    if (!p || p.needsKey || !aiModel) {
      setReach("ok");
      return;
    }
    let alive = true;
    setReach("checking");
    ai.listModels(p.modelsUrl(""), p.buildHeaders(""))
      .then((raw) => {
        if (!alive) return;
        const ids = p.parseModels(raw).map((m) => m.id);
        const has = ids.length === 0 || ids.some((id) => id === aiModel || id === `${aiModel}:latest`);
        setReach(has ? "ok" : "noModel");
      })
      .catch(() => {
        if (alive) setReach("down");
      });
    return () => {
      alive = false;
    };
  }, [aiProvider, aiModel, reachTry]);

  // Ollama : modèle installé ≠ modèle en mémoire. Pas chargé, la première réponse
  // attend son chargement (plusieurs secondes, parfois plus d'une minute) : on le
  // dit et on propose de le charger tout de suite. Revérifié toutes les 30 s
  // (Ollama décharge un modèle inactif au bout de 5 min).
  const isOllama = aiProvider === "ollama";
  const [loaded, setLoaded] = useState<"yes" | "no" | "loading" | null>(null);
  const checkLoaded = useCallback(() => {
    if (!isOllama || !aiModel) return;
    ai.listModels(ollamaLoadedUrl(), [])
      .then((raw) => setLoaded((s) => (s === "loading" && !ollamaIsLoaded(raw, aiModel) ? s : ollamaIsLoaded(raw, aiModel) ? "yes" : "no")))
      .catch(() => setLoaded(null));
  }, [isOllama, aiModel]);
  useEffect(() => {
    setLoaded(null);
    if (!isOllama || reach !== "ok") return;
    checkLoaded();
    const id = window.setInterval(checkLoaded, 30_000);
    return () => window.clearInterval(id);
  }, [isOllama, reach, checkLoaded]);
  const loadModel = () => {
    setLoaded("loading");
    ai.chat(ollamaLoadUrl(), [["Content-Type", "application/json"]], { model: aiModel, keep_alive: "10m" })
      .then(() => setLoaded("yes"))
      .catch(() => setLoaded("no"));
  };

  const [open, setOpen] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [previewText, setPreviewText] = useState("");
  const [busy, setBusy] = useState(false);
  // Réponse terminée : le modèle vient d'être chargé (ou déchargé entre-temps).
  useEffect(() => {
    if (!busy) checkLoaded();
  }, [busy, checkLoaded]);
  const [thread, setThread] = useState<Turn[]>(() => threadCache.get(resetKey) ?? []);
  const threadRef = useRef(thread);
  threadRef.current = thread;
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [question, setQuestion] = useState("");
  const [autoRead, setAutoRead] = useState(false); // B2 : lecture phrase-par-phrase en stream
  const [sttOk, setSttOk] = useState(false); // B1 : reconnaissance vocale dispo
  const [recording, setRecording] = useState(false);
  const [notes, setNotes] = useState<CoachNote[]>([]); // objectifs épinglés du combo
  const [pinned, setPinned] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  // Dernière question du fil : la fenêtre défile jusqu'à elle à chaque envoi, sinon
  // elle se rouvre en haut (sur l'analyse) et la réponse s'écrit hors de l'écran.
  const lastUserRef = useRef<HTMLDivElement>(null);
  const [scrollTick, setScrollTick] = useState(0);
  const cancelRef = useRef(false); // A2 : stop génération
  // Envoi en préparation (contexte en cours de construction, avant `busy`) : un
  // 2ᵉ envoi pendant cette attente empilait la même question dans le fil.
  const sendingRef = useRef(false);
  const spokenRef = useRef(0); // B2 : offset déjà lu à voix haute

  const lastAnswer = [...thread].reverse().find((x) => x.role === "assistant")?.content ?? null;

  /** Contexte effectif : données + objectifs épinglés (le coach vérifie leur progression). */
  const resolveContext = async (question?: string) => {
    const base = await Promise.resolve(getContext(question));
    if (notes.length === 0) return base;
    const noteLines = notes.map(
      (nt) => `[${new Date(nt.created_at * 1000).toISOString().slice(0, 10)}]\n${nt.note}`,
    );
    return (
      base +
      "\n\n## Pinned coaching objectives (saved by the driver after past sessions)\n" +
      noteLines.join("\n---\n") +
      "\n\nCompare this session's data against these objectives and explicitly call out progress or regression on each."
    );
  };

  // Réinitialise tout au changement de cible (session/fichier).
  useEffect(() => () => cancelSpeech(), []);
  useEffect(() => {
    cancelSpeech();
    setReading(false);
    setThread(threadCache.get(resetKey) ?? []);
    setError(null);
    setOpen(false);
    setShowContext(false);
    // Au départ de la cible : on mémorise son fil (sans réponse en cours vide).
    return () => {
      const kept = threadRef.current.filter((x) => x.role === "user" || x.content.trim());
      if (kept.length) threadCache.set(resetKey, kept);
      else threadCache.delete(resetKey);
    };
  }, [resetKey]);

  // Objectifs épinglés du combo — rechargés au changement de cible.
  const comboTrack = combo?.track ?? "";
  const comboCar = combo?.car ?? "";
  useEffect(() => {
    if (!comboTrack || !comboCar) {
      setNotes([]);
      return;
    }
    let cancelled = false;
    ai.notesForCombo(comboTrack, comboCar)
      .then((n) => {
        if (!cancelled) setNotes(n);
      })
      .catch(() => {
        if (!cancelled) setNotes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [resetKey, comboTrack, comboCar]);

  /** Épingle la dernière réponse comme objectif (réinjecté à la prochaine session du combo). */
  const pinNote = async () => {
    if (!combo || !lastAnswer) return;
    try {
      await ai.addNote({
        track: combo.track,
        trackCourse: combo.trackCourse,
        car: combo.car,
        carClass: combo.carClass,
        note: lastAnswer.slice(0, 1500),
      });
      setPinned(true);
      setTimeout(() => setPinned(false), 1500);
      setNotes(await ai.notesForCombo(combo.track, combo.car));
    } catch {
      /* persistance indisponible — non bloquant */
    }
  };

  const removeNote = async (id: number) => {
    try {
      await ai.deleteNote(id);
      setNotes((ns) => ns.filter((n) => n.id !== id));
    } catch {
      /* non bloquant */
    }
  };

  /** Épingle un objectif structuré (note compacte, vérifiable à la prochaine session). */
  const pinObjective = async (o: CoachObjective) => {
    if (!combo) return;
    const detail = [o.metric, o.current && o.target ? `${o.current} → ${o.target}` : o.target]
      .filter(Boolean)
      .join(" : ");
    const note = detail ? `${o.title} — ${detail}` : o.title;
    try {
      await ai.addNote({
        track: combo.track,
        trackCourse: combo.trackCourse,
        car: combo.car,
        carClass: combo.carClass,
        note,
      });
      setNotes(await ai.notesForCombo(combo.track, combo.car));
    } catch {
      /* non bloquant */
    }
  };

  /** B2 : lit à voix haute les phrases complètes apparues depuis le dernier appel. */
  const speakNewSentences = (acc: string) => {
    const ready = acc.slice(spokenRef.current);
    const m = /^[\s\S]*[.!?\n]/.exec(ready); // jusqu'à la dernière ponctuation forte
    if (!m) return;
    const chunk = stripMarkdown(m[0]).trim();
    spokenRef.current += m[0].length;
    if (chunk) speak(chunk, i18n.language, "chatty");
  };

  useEffect(() => {
    if (!open || scrollTick === 0) return;
    // Après le rendu de la fenêtre (elle peut s'ouvrir à l'instant même).
    const id = requestAnimationFrame(() =>
      lastUserRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
    return () => cancelAnimationFrame(id);
  }, [scrollTick, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const closeModal = () => {
    cancelSpeech();
    setReading(false);
    setOpen(false);
  };

  /** Envoie un fil et ajoute la réponse de l'assistant (en streaming). */
  const runTurn = async (nextThread: Turn[], maxTokens: number) => {
    if (!provider || !ready || busy) return;
    cancelSpeech();
    setReading(false);
    setOpen(true);
    setBusy(true);
    setError(null);
    cancelRef.current = false;
    spokenRef.current = 0;
    setThread([...nextThread, { role: "assistant", content: "" }]); // user + réponse en cours
    setScrollTick((n) => n + 1);
    try {
      // Cap : on garde toujours le 1er message (qui porte le contexte) + la queue.
      const sent =
        nextThread.length > HISTORY_TAIL + 1
          ? [nextThread[0], ...nextThread.slice(-HISTORY_TAIL)]
          : nextThread;
      let acc = "";
      let cutReason: string | null = null;
      const full = await converseStream({
        provider,
        model: aiModel,
        apiKey: aiApiKey,
        lang: i18n.language,
        history: sent.map(({ role, content }) => ({ role, content })),
        maxTokens,
        systemOverride: aiSystemPrompt,
        onToken: (chunk) => {
          if (cancelRef.current) return; // A2 : stop demandé → on ignore la suite
          acc += chunk;
          setThread([...nextThread, { role: "assistant", content: acc }]);
          if (autoRead) speakNewSentences(acc); // B2 : lecture progressive
        },
        // Réponse interrompue (budget de sortie, filtre, coupure réseau) : on
        // garde le texte reçu mais on le dit, au lieu de présenter un texte
        // tronqué comme s'il était complet.
        onTruncated: (reason) => {
          cutReason = reason;
        },
      });
      const answer = full || acc;
      if (!cancelRef.current) {
        // Une réponse VIDE ne doit pas rester dans le fil : côté Anthropic, un
        // tour assistant vide fait échouer en 400 toutes les questions suivantes.
        if (answer.trim()) {
          setThread([...nextThread, { role: "assistant", content: answer }]);
          if (cutReason) {
            setError(t("coach.warnTruncated"));
            // Diagnostic : début et fin du texte reçu (boucle, bloc JSON ouvert…).
            console.warn(`[coach] réponse coupée (${cutReason}), ${answer.length} car.`, answer.slice(0, 300), "…", answer.slice(-300));
          }
        } else {
          setThread(nextThread);
          // Coupé sans un mot : budget épuisé avant la réponse (modèle qui « réfléchit »).
          setError((prev) => prev ?? (cutReason ? t("coach.warnEmptyCut") : t("coach.errServer", { code: "vide" })));
        }
      }
    } catch (e) {
      setError(friendlyError(e, t, provider, aiModel));
      setThread(nextThread); // retire la réponse vide en cas d'échec
    } finally {
      setBusy(false);
    }
  };

  /** A2 : arrête la génération en cours (le flux backend se termine seul, ignoré). */
  const stopGeneration = () => {
    cancelRef.current = true;
    cancelSpeech();
    setBusy(false);
  };

  /** Démarre une nouvelle analyse (réinitialise le fil). */
  const analyze = async (mode: PostRaceMode) => {
    if (busy || sendingRef.current) return;
    sendingRef.current = true;
    try {
      const context = await resolveContext();
      const first: Turn = {
        role: "user",
        content: `${postRacePrompt(mode, i18n.language)}\n\n---\n${context}`,
        display: mode === "quick" ? t("coach.quick") : t("coach.full"),
      };
      void runTurn([first], POST_RACE_MAX_TOKENS[mode]);
    } finally {
      sendingRef.current = false;
    }
  };

  /** Analyse préréglée : consigne + données propres (`extraContext`), budget dédié. */
  const runPreset = async (preset: CoachPreset) => {
    if (busy || sendingRef.current) return;
    sendingRef.current = true;
    try {
      const isFirst = thread.length === 0;
      const [context, extra] = await Promise.all([
        isFirst ? resolveContext() : Promise.resolve(""),
        preset.extraContext ? preset.extraContext().catch(() => "") : Promise.resolve(""),
      ]);
      const data = [context, extra].filter(Boolean).join("\n\n");
      const user: Turn = {
        role: "user",
        content: data ? `${preset.prompt}\n\n--- ${isFirst ? "Session data" : "Additional data"} ---\n${data}` : preset.prompt,
        display: preset.label,
      };
      void runTurn([...thread, user], preset.maxTokens);
    } finally {
      sendingRef.current = false;
    }
  };

  /** Question libre (continue le fil ; injecte le contexte si c'est le 1er message). */
  const ask = async (override?: string) => {
    const q = (override ?? question).trim();
    if (!q || busy || sendingRef.current) return;
    sendingRef.current = true;
    setQuestion(""); // vidé tout de suite : la question est partie
    try {
      const isFirst = thread.length === 0;
      const context = isFirst ? await resolveContext(q) : "";
      const extra = !isFirst && followUpContext ? await followUpContext(q).catch(() => "") : "";
      const user: Turn = {
        role: "user",
        content: isFirst
          ? `${q}\n\n--- Session data ---\n${context}`
          : extra
            ? `${q}\n\n--- Additional data ---\n${extra}`
            : q,
        display: q,
      };
      void runTurn([...thread, user], ASK_MAX_TOKENS);
    } finally {
      sendingRef.current = false;
    }
  };

  const togglePreview = async () => {
    if (!showContext) setPreviewText(await resolveContext());
    setShowContext((v) => !v);
  };

  // B1 : dispo de la reconnaissance vocale (Vosk) pour la langue — nécessite le
  // modèle téléchargé (Config → Audio / Voix).
  useEffect(() => {
    invoke<boolean>("stt_available", { lang: i18n.language })
      .then(setSttOk)
      .catch(() => setSttOk(false));
  }, [i18n.language]);

  /** B1 : push-to-talk → dictée libre transcrite dans le champ question. */
  // Dictée au volant (push-to-talk) : hors séance, ce fil reçoit la question tant qu'il est affiché.
  const dictateRef = useRef<(q: string) => void>(() => {});
  dictateRef.current = (q) => {
    if (busy || sendingRef.current) setQuestion(q); // réponse en cours : la question attend dans le champ
    else void ask(q);
  };
  useEffect(() => {
    if (!inline && !open) return;
    return registerCoachDictation((q) => dictateRef.current(q));
  }, [inline, open]);

  const toggleMic = async () => {
    if (recording) {
      const pcm = stopCapture();
      setRecording(false);
      try {
        const text = await invoke<string>("stt_recognize_free", {
          pcmBase64: pcmToBase64(pcm),
          lang: i18n.language,
        });
        if (text) setQuestion((q) => (q ? `${q} ${text}` : text));
      } catch {
        /* reco indisponible / échec → on ne remplit rien */
      }
      return;
    }
    try {
      await startCapture();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  };

  const toggleRead = () => {
    if (reading) {
      cancelSpeech();
      setReading(false);
      return;
    }
    if (!lastAnswer) return;
    setReading(true);
    announceAnswer(stripMarkdown(lastAnswer), i18n.language, () => setReading(false));
  };

  const copy = async () => {
    if (!lastAnswer) return;
    try {
      await navigator.clipboard.writeText(lastAnswer);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers indisponible — non bloquant */
    }
  };

  const hasThread = thread.length > 0;

  // Guide vidéo (lap guide) correspondant au combo — proposé en lien visible.
  const videoGuide = useMemo(
    () => (combo ? getVideoGuide(combo.track, combo.trackCourse, combo.carClass) : null),
    [combo],
  );

  // Zone de question : plusieurs lignes, micro et envoi dans sa barre du bas.
  // Entrée envoie, Maj+Entrée va à la ligne (une question détaillée tient à l'aise).
  const askBox = (
    <div className="rounded-lg border border-input bg-background focus-within:ring-1 focus-within:ring-ring">
      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void ask();
          }
        }}
        rows={3}
        placeholder={t("coach.ask")}
        aria-label={t("coach.ask")}
        className="block max-h-60 min-h-[76px] w-full resize-y bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground"
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-2 py-1.5">
        <span className="min-w-0 flex-1 basis-40 pl-1 text-[11px] text-muted-foreground/70">{t("coach.askHint")}</span>
        <div className="ml-auto flex items-center gap-1.5">
          {sttOk && (
            <Button
              size="icon"
              variant={recording ? "secondary" : "ghost"}
              className="h-8 w-8 shrink-0"
              onClick={() => void toggleMic()}
              aria-label={t("coach.speak")}
              title={t("coach.speak")}
            >
              <Mic className={cn("h-4 w-4", recording && "text-primary animate-pulse")} />
            </Button>
          )}
          <Button
            size="sm"
            className="h-8 gap-1.5"
            disabled={busy || !question.trim()}
            onClick={() => void ask()}
          >
            <Send className="h-3.5 w-3.5" />
            {t("coach.send")}
          </Button>
        </div>
      </div>
    </div>
  );

  /** Tuile d'analyse : libellé + ce qu'elle produit (le choix se fait en connaissance). */
  const modeTile = (mode: PostRaceMode) => {
    const quick = mode === "quick";
    const Icon = quick ? Sparkles : Brain;
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void analyze(mode)}
        className={cn(
          "group flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:pointer-events-none disabled:opacity-50",
          quick
            ? "border-primary/40 bg-primary/5 hover:border-primary hover:bg-primary/10"
            : "border-border bg-muted/30 hover:border-primary/40 hover:bg-muted/60",
        )}
      >
        <span
          className={cn(
            "mt-0.5 rounded-md p-1.5",
            quick ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{t(quick ? "coach.quick" : "coach.full")}</span>
          <span className="block text-xs text-muted-foreground">
            {t(quick ? "coach.quickDesc" : "coach.fullDesc")}
          </span>
        </span>
      </button>
    );
  };

  /** Nouvelle discussion : vide le fil (la prochaine question renvoie tout le contexte). */
  const newChat = () => {
    cancelSpeech();
    setReading(false);
    setThread([]);
    threadCache.delete(resetKey);
    setError(null);
    setOpen(false);
    setShowContext(false);
  };

  /** Boutons du fil (arrêt, lecture auto, écouter, copier, épingler) : fenêtre et page Coach. */
  const toolbar = (
    <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5"
                  disabled={busy || thread.length === 0}
                  onClick={newChat}
                  title={t("coach.newChat")}
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t("coach.newChat")}</span>
                </Button>
                {busy && (
                  <Button variant="secondary" size="sm" className="h-7 gap-1.5" onClick={stopGeneration}>
                    <CircleStop className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">{t("coach.stopGen")}</span>
                  </Button>
                )}
                <Button
                  variant={autoRead ? "secondary" : "ghost"}
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setAutoRead((v) => !v)}
                  aria-label={t("coach.autoRead")}
                  title={t("coach.autoRead")}
                >
                  <Headphones className="h-3.5 w-3.5" />
                </Button>
                <Button variant={reading ? "secondary" : "ghost"} size="sm" className="h-7 gap-1.5" disabled={!lastAnswer} onClick={toggleRead} title={reading ? t("coach.stop") : t("coach.listen")}>
                  {reading ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  <span className="hidden md:inline">{reading ? t("coach.stop") : t("coach.listen")}</span>
                </Button>
                <Button variant="ghost" size="sm" className="h-7 gap-1.5" disabled={!lastAnswer} onClick={() => void copy()} title={t("coach.copy")}>
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span className="hidden md:inline">{t("coach.copy")}</span>
                </Button>
                {combo && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1.5"
                    disabled={!lastAnswer || busy}
                    onClick={() => void pinNote()}
                    title={t("coach.pinTip")}
                  >
                    {pinned ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Pin className="h-3.5 w-3.5" />}
                    <span className="hidden md:inline">{t("coach.pin")}</span>
                  </Button>
                )}
    </>
  );

  /** Fil de la conversation : fenêtre, ou directement la carte en mode `inline`. */
  const threadBody = (
    <>
              {thread.map((turn, i) =>
                turn.role === "user" ? (
                  <div
                    key={i}
                    ref={i === thread.map((x) => x.role).lastIndexOf("user") ? lastUserRef : undefined}
                    className="flex scroll-mt-2 justify-end"
                  >
                    <div className="max-w-[80%] rounded-lg bg-primary/10 px-3 py-1.5 text-sm text-foreground">
                      {turn.display ?? turn.content}
                    </div>
                  </div>
                ) : (
                  <AssistantTurn
                    key={i}
                    text={turn.content}
                    links={lapLinks}
                    canPin={!!combo}
                    onPin={pinObjective}
                    pinLabel={t("coach.pin")}
                    header={t("coach.objectives")}
                    streaming={busy && i === thread.length - 1}
                  />
                ),
              )}
              {/* Rien d'écrit encore : message en grand au centre ; dès que la réponse arrive, discret. */}
              {busy &&
                // Dans la page (inline) : toujours l'indicateur discret, le grand est fait pour la fenêtre.
                (inline || (thread[thread.length - 1]?.role === "assistant" && thread[thread.length - 1].content.trim()) ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("coach.analyzing")}
                  </div>
                ) : (
                  <div
                    className="flex flex-col items-center justify-center gap-4 py-16 text-center sm:py-24"
                    role="status"
                    aria-live="polite"
                  >
                    <Loader2 className="h-12 w-12 animate-spin text-primary" />
                    <span className="text-2xl font-semibold text-foreground">{t("coach.analyzing")}</span>
                  </div>
                ))}
              {error && <div className="text-sm text-destructive">{error}</div>}
              {lastAnswer && !busy && (
                <p className="text-[11px] text-muted-foreground/70">{t("coach.disclaimer")}</p>
              )}
              {/* Repères de freinage et guides vidéo : sources de l'analyse d'une séance, pas des questions générales. */}
              {!inline && (
                <p className="text-[10px] leading-snug text-muted-foreground/50">
                  {t("coach.sources")}
                </p>
              )}
    </>
  );

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        {/* En-tête orange comme les autres cartes ; modèle utilisé (lien réglages) à droite. */}
        <TableTitle
          title={
            <span className="inline-flex items-center gap-2">
              <Brain className="h-3.5 w-3.5" />
              {title ?? t("coach.title")}
            </span>
          }
        >
          {ready && (
            <Link
              to="/config?cat=ai"
              title={t("coach.settings")}
              className="inline-flex max-w-[50vw] items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] text-primary-foreground hover:bg-white/25"
            >
              {!needsKey && (
                <span
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    reach === "ok" ? (loaded === "no" ? "bg-sky-300" : "bg-emerald-300") : reach === "checking" ? "bg-white/50" : "bg-amber-300",
                  )}
                />
              )}
              <span className="truncate">
                {provider?.name} · {aiModel}
              </span>
            </Link>
          )}
        </TableTitle>

        <div className="space-y-3 p-4">
          {!ready ? (
            <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              <p>{t("coach.notConfigured")}</p>
              <Button asChild variant="outline" size="sm" className="mt-2 gap-1.5">
                <Link to="/config?cat=ai">
                  {t("coach.goConfig")}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          ) : (
            <>
              {/* Ollama : modèle installé mais pas encore en mémoire → première réponse lente. */}
              {isOllama && reach === "ok" && (loaded === "no" || loaded === "loading") && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-sky-500/40 bg-sky-500/5 p-3 text-sm text-sky-800 dark:text-sky-300">
                  <span className="min-w-0 flex-1 basis-60">
                    {loaded === "loading" ? t("coach.modelLoading", { model: aiModel }) : t("coach.modelCold", { model: aiModel })}
                  </span>
                  <Button size="sm" variant="outline" disabled={loaded === "loading"} onClick={loadModel} className="gap-1.5">
                    {loaded === "loading" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {t("coach.loadModel")}
                  </Button>
                </div>
              )}
              {(reach === "down" || reach === "noModel") && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-700 dark:text-amber-400">
                  <p>
                    {reach === "down"
                      ? t("coach.providerDown", { name: provider?.name ?? aiProvider })
                      : t("coach.modelMissing", { name: provider?.name ?? aiProvider, model: aiModel })}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setReachTry((n) => n + 1)}>
                      {t("coach.recheck")}
                    </Button>
                    <Button asChild variant="outline" size="sm" className="gap-1.5">
                      <Link to="/config?cat=ai">
                        {t("coach.goConfig")}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              )}
              {/* Analyse déjà faite (modale fermée) : on la rouvre sans la relancer. */}
              {hasThread && !open && !inline && (
                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  className="flex w-full items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-left text-sm hover:bg-primary/10"
                >
                  <FileText className="h-4 w-4 text-primary" />
                  <span className="font-medium">{t("coach.reopen")}</span>
                  <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                </button>
              )}
              {/* Côte à côte seulement si le panneau est assez large (colonne étroite de la
                  page Télémétrie : tuiles empilées). */}
              <div className="@container">
                <div className="grid gap-2 @md:grid-cols-2">
                  {modes && modeTile("quick")}
                  {modes && modeTile("full")}
                  {presets?.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={busy}
                      onClick={() => void runPreset(preset)}
                      className="group flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-left transition-colors hover:border-primary hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-50"
                    >
                      <span className="mt-0.5 rounded-md bg-primary p-1.5 text-primary-foreground">
                        <Brain className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{preset.label}</span>
                        <span className="block text-xs text-muted-foreground">{preset.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              {inline && (hasThread || busy || error) && (
                <div className="space-y-3 rounded-lg border border-border bg-background/40">
                  <div className="flex flex-wrap items-center justify-end gap-1 border-b border-border px-2 py-1.5 sm:gap-1.5">
                    {toolbar}
                  </div>
                  <div className="space-y-5 px-3 pb-4 sm:px-4">{threadBody}</div>
                </div>
              )}
              {askBox}
            </>
          )}
        </div>

        {/* Pied : guide vidéo (si la page ne lui donne pas d'onglet) et données envoyées. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border px-4 py-2">
          {showVideoGuide && videoGuide && (
            <a
              href={videoGuide.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              title={videoGuide.title}
            >
              <Youtube className="h-3.5 w-3.5 shrink-0 text-red-500" />
              {t("coach.videoGuide")}
              <span className="max-w-[220px] truncate text-muted-foreground/70">· {videoGuide.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
            </a>
          )}
          <button
            type="button"
            onClick={() => void togglePreview()}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <FileText className="h-3.5 w-3.5" />
            {showContext ? t("coach.hideContext") : t("coach.showContext")}
          </button>
        </div>
        {showContext && (
          <pre className="mx-4 mb-4 max-h-72 overflow-auto rounded-md border bg-muted/40 p-3 text-[11px] leading-snug">
            {previewText}
          </pre>
        )}
      </Card>

      {/* ── Objectifs épinglés du combo (mémoire longitudinale) ── */}
      {combo && notes.length > 0 && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Pin className="h-3.5 w-3.5" />
            {t("coach.notes")} ({notes.length})
          </div>
          {notes.map((nt) => (
            <div
              key={nt.id}
              className="flex items-start gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs"
            >
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {new Date(nt.created_at * 1000).toLocaleDateString()}
              </span>
              <span className="flex-1 line-clamp-2 text-foreground/80">{nt.note}</span>
              <button
                type="button"
                className="shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => void removeNote(nt.id)}
                aria-label={t("coach.deleteNote")}
                title={t("coach.deleteNote")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Modale : fil de conversation ── */}
      {open && !inline && (
        <div
          ref={overlayRef}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 backdrop-blur-sm sm:p-4"
          onClick={(e) => {
            if (e.target === overlayRef.current) closeModal();
          }}
        >
          <div className="relative flex max-h-[94vh] min-h-[min(60vh,100%)] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2.5 sm:px-5 sm:py-3">
              <div className="rounded-lg bg-primary/10 p-2">
                <Brain className="h-4 w-4 text-primary" />
              </div>
              <div className="min-w-0 truncate font-semibold text-sm">{title ?? t("coach.title")}</div>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
                {toolbar}
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={closeModal} aria-label={t("coach.close")}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="flex-1 space-y-5 overflow-auto px-3 py-4 sm:px-6 sm:py-5">
              {threadBody}
            </div>

            <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2.5 sm:px-5 sm:py-3">
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void ask();
                }}
                placeholder={t("coach.ask")}
                disabled={busy}
                className="h-9 text-sm"
              />
              {sttOk && (
                <Button
                  size="icon"
                  variant={recording ? "secondary" : "outline"}
                  className="h-9 w-9 shrink-0"
                  onClick={() => void toggleMic()}
                  aria-label={t("coach.speak")}
                  title={t("coach.speak")}
                >
                  <Mic className={cn("h-3.5 w-3.5", recording && "text-primary animate-pulse")} />
                </Button>
              )}
              <Button className="h-9 gap-1.5 shrink-0" disabled={busy || !question.trim()} onClick={() => void ask()} title={t("coach.send")}>
                <Send className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t("coach.send")}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Coach IA pour le détail d'une session (analyse post-course depuis SQLite). */
export function AICoachPanel({
  detail,
  showVideoGuide = true,
}: {
  detail: SessionDetail;
  /** Faux quand la page affiche le guide vidéo dans son propre onglet. */
  showVideoGuide?: boolean;
}) {
  // Style de pilotage déclaré (Atelier, opt-in) → joint à la mémoire du pilote.
  const [styleText, setStyleText] = useState("");
  useEffect(() => {
    let alive = true;
    void driverStyleContext()
      .then((v) => alive && setStyleText(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  // Setup `.svm` lié à la session (Garage) → réglage réel injecté dans le contexte.
  const [setupText, setSetupText] = useState("");
  useEffect(() => {
    let cancelled = false;
    setSetupText("");
    setups
      .getForSession(detail.session.id)
      .then(async (linked) => {
        if (cancelled || linked.length === 0) return;
        const svm = await setups.getContent(linked[0].id);
        if (!cancelled) setSetupText(buildSetupSummary(svm, linked[0].name));
      })
      .catch(() => {
        /* pas de setup lié / erreur → contexte sans setup */
      });
    return () => {
      cancelled = true;
    };
  }, [detail.session.id]);

  // Référence « alien » ohne_speed (temps au tour communautaire) — base macro.
  const showOhneSpeed = useAppStore((s) => s.showOhneSpeed);
  const [alienText, setAlienText] = useState("");
  useEffect(() => {
    const player = detail.results.find((r) => r.is_player);
    if (!showOhneSpeed || !player || !player.best_lap || player.best_lap <= 0) {
      setAlienText("");
      return;
    }
    let cancelled = false;
    fetchBenchmarks()
      .then((benchmarks) => {
        if (cancelled) return;
        const bm = findBenchmark(
          benchmarks,
          detail.session.track,
          player.car_class,
          detail.session.track_course,
        );
        if (!bm) {
          setAlienText("");
          return;
        }
        const bestMs = player.best_lap! * 1000;
        const { tier, percent, deltaMs } = computeTier(bestMs, bm);
        setAlienText(
          [
            "## Alien reference (ohne_speed, community — lap-time level only)",
            `Class ${player.car_class} · alien hotlap ${formatTime(bm.hotlapTimeMs / 1000)}`,
            `Your best ${formatTime(player.best_lap!)} → ${deltaMs >= 0 ? "+" : ""}${(deltaMs / 1000).toFixed(3)}s (${percent.toFixed(1)}% of alien, tier: ${tier === "Offline" ? "Offline = slower than the tail-ender band" : tier})`,
          ].join("\n"),
        );
      })
      .catch(() => {
        if (!cancelled) setAlienText("");
      });
    return () => {
      cancelled = true;
    };
  }, [detail, showOhneSpeed]);

  // Mémoire longitudinale : historique du combo (PB, tendance secteurs) depuis SQLite.
  const [historyText, setHistoryText] = useState("");
  // Temps cités dans cet historique → leur session (liens dans les réponses).
  const lapLinks = useMemo<LapLinks>(() => new Map(), [detail]);
  useEffect(() => {
    let cancelled = false;
    setHistoryText("");
    buildDriverHistoryText(detail, lapLinks)
      .then((txt) => {
        if (!cancelled) setHistoryText(txt);
      })
      .catch(() => {
        if (!cancelled) setHistoryText("");
      });
    return () => {
      cancelled = true;
    };
  }, [detail, lapLinks]);

  // Télémétrie de la session (fichier .duckdb du jeu retrouvé) : virages, entrées,
  // électronique, météo. Absente si la télémétrie du jeu n'était pas activée.
  const [telemetryText, setTelemetryText] = useState("");
  useEffect(() => {
    let cancelled = false;
    setTelemetryText("");
    buildSessionTelemetryText(detail)
      .then((txt) => !cancelled && setTelemetryText(txt))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail]);

  // Situe limites de piste et contacts dans le tour (tracé connu, télémétrie éventuelle).
  const [locate, setLocate] = useState<EventLocator | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setLocate(undefined);
    loadEventLocator(detail)
      .then((fn) => !cancelled && setLocate(() => fn))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail]);

  // Références de la communauté (lecture publique) : rang, palier au-dessus, secteurs.
  const [communityText, setCommunityText] = useState("");
  const communityPending = useRef<Promise<string>>(Promise.resolve(""));
  useEffect(() => {
    let cancelled = false;
    setCommunityText("");
    // Promesse gardée : une analyse lancée avant la réponse l'attend (cf. `getContext`).
    const pending = buildCommunityReferenceText(detail).catch(() => "");
    communityPending.current = pending;
    pending.then((txt) => !cancelled && setCommunityText(txt));
    return () => {
      cancelled = true;
    };
  }, [detail]);

  // Connaissance circuit (référence statique) : freinages ApexPoints + guide
  // vidéo/transcription Unleashed Drivers, couplés en une seule rubrique.
  const lang = i18nGlobal.language;
  const knowledgeText = useMemo(() => {
    const pl = detail.results.find((r) => r.is_player);
    return buildTrackKnowledgeText({
      track: detail.session.track,
      trackCourse: detail.session.track_course,
      carClass: pl?.car_class ?? "",
      lang,
    });
  }, [detail, lang]);

  const ctx = useMemo(
    () =>
      buildPostRaceContext(
        detail,
        setupText,
        alienText,
        [historyText, styleText].filter(Boolean).join("\n\n"),
        knowledgeText,
        telemetryText,
        communityText,
        locate,
      ),
    [detail, setupText, alienText, historyText, styleText, knowledgeText, telemetryText, communityText, locate],
  );
  // Débrief calculé (sans IA) + défaut qui revient : seule source de ces chiffres pour le coach.
  const debriefText = useMemo(() => {
    const d = computeDebrief(detail);
    return d ? debriefContextText(d) : "";
  }, [detail]);
  const [recurringText, setRecurringText] = useState("");
  useEffect(() => {
    let cancelled = false;
    setRecurringText("");
    loadRecurring()
      .then((r) => !cancelled && setRecurringText(recurringContextText(r.defect)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail]);

  const player = detail.results.find((r) => r.is_player);
  const combo = player
    ? {
        track: detail.session.track,
        trackCourse: detail.session.track_course,
        car: player.unique_car_name || player.car_type,
        carClass: player.car_class,
      }
    : undefined;
  return (
    <CoachPanel
      getContext={async () => {
        // Référence communautaire encore en route : on l'attend (8 s au plus) pour
        // que l'analyse ne parte pas sans elle.
        let text = ctx.text;
        if (!communityText) {
          const late = await Promise.race([
            communityPending.current,
            new Promise<string>((res) => setTimeout(() => res(""), 8000)),
          ]);
          if (late) {
            text = buildPostRaceContext(
              detail,
              setupText,
              alienText,
              [historyText, styleText].filter(Boolean).join("\n\n"),
              knowledgeText,
              telemetryText,
              late,
              locate,
            ).text;
          }
        }
        return [text, debriefText, recurringText].filter(Boolean).join("\n\n");
      }}
      resetKey={`session-${detail.session.id}`}
      combo={combo}
      showVideoGuide={showVideoGuide}
      lapLinks={lapLinks}
    />
  );
}

/** Coach IA pour une session de télémétrie (`.duckdb`). `analysis` = comparaison
 *  par virage vs référence (calculée par la page si un tour de réf. est choisi). */
export function TelemetryCoachPanel({
  meta,
  analysis,
}: {
  meta: TelemetryMeta;
  analysis?: LapAnalysis | null;
}) {
  // Électronique (ABS/TC/map/brake bias), virages + métriques du tour le plus rapide,
  // meilleur théorique « self » : chargeurs partagés avec le post-course
  // (`session-telemetry.ts`).
  const [elecText, setElecText] = useState("");
  const [cornersText, setCornersText] = useState("");
  const [metricsText, setMetricsText] = useState("");
  const [bestApexText, setBestApexText] = useState("");
  // Setup de la session rattachée à l'enregistrement, et repérage officiel des virages.
  const [setupText, setSetupText] = useState("");
  const [namer, setNamer] = useState<CornerNamer | null>(null);
  useEffect(() => {
    let cancelled = false;
    setElecText("");
    setCornersText("");
    setMetricsText("");
    setBestApexText("");
    setSetupText("");
    setNamer(null);
    loadLinkedSetupText(meta)
      .then((txt) => !cancelled && setSetupText(txt))
      .catch(() => {
        /* pas de session rattachée / pas de setup lié → contexte sans setup */
      });
    loadCornerNamer(meta.info.track, meta.info.track_layout)
      .then((n) => !cancelled && setNamer(() => n))
      .catch(() => {});
    loadElectronicsText(meta)
      .then((txt) => !cancelled && setElecText(txt))
      .catch(() => {});
    loadFastestLapTexts(meta)
      .then((r) => {
        if (cancelled) return;
        setCornersText(r.corners);
        setMetricsText(r.metrics);
      })
      .catch(() => {});
    loadTheoreticalBestText(meta)
      .then((txt) => !cancelled && setBestApexText(txt))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [meta]);

  // Mémoire longitudinale : historique du combo et records du circuit, toutes
  // voitures, depuis les résultats indexés (voiture sans correspondance : ces
  // records seuls). Sans filtre layout (nomenclature télémétrie ≠ résultats sur
  // certains circuits).
  const [historyText, setHistoryText] = useState("");
  useEffect(() => {
    setHistoryText("");
    let cancelled = false;
    const laps = meta.laps.filter((l) => l.duration > 0);
    const fastest = laps.length ? Math.min(...laps.map((l) => l.duration)) : null;
    buildTrackHistoryText({
      track: meta.info.track,
      car: meta.info.car_model,
      currentBest: fastest,
    })
      .then((txt) => {
        if (!cancelled) setHistoryText(txt);
      })
      .catch(() => {
        if (!cancelled) setHistoryText("");
      });
    return () => {
      cancelled = true;
    };
  }, [meta]);

  const comparisonText = analysis ? summarizeLapAnalysis(analysis, namer) : "";
  // Connaissance circuit : freinages ApexPoints + guide vidéo/transcription, couplés.
  const knowledgeText = useMemo(
    () =>
      buildTrackKnowledgeText({
        track: meta.info.track,
        trackCourse: meta.info.track_layout,
        carClass: meta.info.car_class ?? "",
        lang: i18nGlobal.language,
      }),
    [meta],
  );
  const ctx = useMemo(
    () =>
      buildTelemetryContext(
        meta,
        elecText,
        cornersText,
        comparisonText,
        metricsText,
        bestApexText,
        historyText,
        knowledgeText,
        setupText,
      ),
    [meta, elecText, cornersText, comparisonText, metricsText, bestApexText, historyText, knowledgeText, setupText],
  );
  // Objectifs épinglés : même clé de combo que le post-race — `car_model` est déjà
  // résolu par le backend en `unique_car_name` (via veh_name, correspondance exacte)
  // et `TrackName` télémétrie = `sessions.track` (vérifié sur données réelles).
  // Sans correspondance (voiture jamais vue dans les résultats) → épinglage désactivé.
  const combo = meta.info.car_model
    ? {
        track: meta.info.track,
        trackCourse: meta.info.track_layout,
        car: meta.info.car_model,
        carClass: meta.info.car_class,
      }
    : undefined;
  return <CoachPanel getContext={() => ctx.text} resetKey={meta.info.path} combo={combo} />;
}

/**
 * Coach IA en **live** : le contexte est un snapshot frais de la shared memory
 * (`live.getData()`) capturé au moment de l'envoi — pas réactif (sinon le fil se
 * réinitialiserait à chaque tick). Conversation continue pendant le relais.
 */
export function LiveCoachPanel() {
  return (
    <CoachPanel
      getContext={async (q) => buildLiveCoachContext(await live.getData(), q)}
      resetKey="live"
    />
  );
}
