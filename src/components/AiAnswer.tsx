/**
 * Mise en forme commune des réponses d'IA (coach post-course, télémétrie, live,
 * comparaison de réglages, test de l'IA…) — décision du mainteneur, 2026-12-05 : toute
 * réponse d'IA, quelle qu'elle soit, passe par ce rendu.
 *
 * Sans dépendance markdown : la réponse est découpée en rubriques titrées, chacune dans
 * une carte colorée selon son sujet ; le texte sans titre tient dans une carte teintée ;
 * tableaux dessinés, temps et dates mis en valeur, secteurs en pastille, écarts colorés.
 */
import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import { AlertTriangle, Fuel, ListChecks, Timer, TrendingUp, type Brain } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitAnswer, type LapLinks } from "@/lib/ai/lapLinks";
import { TrackMentionChip } from "@/components/TrackMentionChip";
import { ClassBadge } from "@/components/ClassBadge";
import { markDriverNames, NAME_CLOSE, NAME_OPEN } from "@/lib/ai/driverNames";
import i18nGlobal from "@/i18n";

/** Écart chiffré en secondes (« +0.357s », « -0.082 s ») : temps perdu / gagné. */
const DELTA_RE = /([+\-−]\d+(?:[.,]\d+)?\s?s)(?![\wÀ-ÿ])/g;

/**
 * Repères d'une phrase du coach, mis en forme pour que l'œil les retrouve — même dans une
 * réponse d'une ligne, qui n'a ni rubrique ni carte colorée :
 *  - temps au tour « 1:42.739 » et temps de secteur « 39.390 » ;
 *  - secteur nommé « S1 », « secteur 1 », « sector 1 », « Sektor 1 », « settore 1 » ;
 *  - date « 2026-07-21 ».
 */
const MARK_RE =
  /((?<![\d.,:+\-−])\d{1,2}:\d{2}\.\d{3}(?![\d:])|(?<![\d.,:+\-−\wÀ-ÿ])\d{1,3}[.,]\d{1,3}\s?s(?![\wÀ-ÿ])|(?<![\d.,:+\-−\wÀ-ÿ])\d{2,3}\.\d{3}(?![\d:%])|(?<![\wÀ-ÿ])(?:S|secteur |sector |sektor |settore )[1-3](?![\wÀ-ÿ])|(?<![\d-])\d{4}-\d{2}-\d{2}(?![\d-])|(?<![\wÀ-ÿ.,/])P\d{1,3}(?![\wÀ-ÿ])|(?<![\d.,:/\wÀ-ÿ])\d{1,3}\s?\/\s?\d{1,3}(?![\d/.,:])|(?<![\d.,:\wÀ-ÿ])\d{1,3}(?:[.,]\d+)?\s?%|(?<![\wÀ-ÿ])[CT]\d{1,2}(?:\s\[[^\]\n]{1,48}\])?(?![\wÀ-ÿ])|(?<![\wÀ-ÿ.,])\d{2,3}(?:[.,]\d)?\s?km\/h|(?<![\wÀ-ÿ-])(?:Hypercar|Hyper|LMP2 WEC|LMP2 ELMS|LMP2|LMP3|GT3|GTE)(?![\wÀ-ÿ-]|\s(?:R|Evo)\b))/gi;
/** Classe de voiture citée dans une réponse (même pastille que dans le reste de l'app). */
const CLASS_RE = /^(?:Hypercar|Hyper|LMP2 WEC|LMP2 ELMS|LMP2|LMP3|GT3|GTE|LMGT3|LMGTE)$/i;

/** « 2026-07-21 » dans la langue de l'app (« 21 juillet 2026 ») ; date invalide → telle quelle. */
function localDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return iso;
  return date.toLocaleDateString(i18nGlobal.language, { day: "numeric", month: "long", year: "numeric" });
}

/** Temps en chiffres alignés et contrastés, secteurs en pastille bleue, dates en clair. */
function renderTimes(text: string, keyBase: string): ReactNode[] {
  return text.split(MARK_RE).map((part, i) => {
    const key = `${keyBase}-t${i}`;
    if (i % 2 === 0) {
      // Noms de pilotes marqués par `markDriverNames` : en couleur, pour les repérer.
      // Marqueur resté seul (le nom a déjà sa pastille de pilote) : retiré, jamais affiché.
      if (!part.includes(NAME_OPEN) && !part.includes(NAME_CLOSE)) return <Fragment key={key}>{part}</Fragment>;
      return (
        <Fragment key={key}>
          {part.split(NAME_SPLIT).map((bit, k) =>
            k % 2 === 0 ? (
              bit.replaceAll(NAME_OPEN, "").replaceAll(NAME_CLOSE, "")
            ) : (
              <span key={k} className="font-semibold text-violet-600 dark:text-violet-300">
                {bit}
              </span>
            ),
          )}
        </Fragment>
      );
    }
    if (/^\d{4}-/.test(part)) {
      return (
        <span key={key} className="whitespace-nowrap font-semibold text-foreground">
          {localDate(part)}
        </span>
      );
    }
    if (CLASS_RE.test(part)) return <ClassBadge key={key} carClass={part.replace(/^LM(?=GT)/i, "")} />;
    // Virage (« C3 [La Source (T1)] », « T4 ») : pastille ambre.
    if (/^[CT]\d/i.test(part)) {
      return (
        <span
          key={key}
          className="whitespace-nowrap rounded bg-amber-500/15 px-1 py-px text-[0.92em] font-semibold tabular-nums text-amber-800 dark:text-amber-300"
        >
          {part}
        </span>
      );
    }
    // Position (« P10 »), rang (« 102/109 »), pourcentage (« top 5 % »), vitesse (« 212 km/h ») :
    // en gras contrasté.
    if (/^p\d/i.test(part) || /[/%]/.test(part)) {
      return (
        <span key={key} className="whitespace-nowrap font-semibold tabular-nums text-foreground">
          {part}
        </span>
      );
    }
    // Écart sans signe (« 7.601s ») : le sens n'est pas connu, donc ni rouge ni vert.
    if (/^\d.*s$/i.test(part)) {
      return (
        <span key={key} className="whitespace-nowrap font-semibold tabular-nums text-amber-600 dark:text-amber-400">
          {part}
        </span>
      );
    }
    if (/^\D/.test(part)) {
      return (
        <span
          key={key}
          className={cn("mx-0.5 inline-block rounded px-1.5 text-[0.85em] font-bold leading-[1.5]", TONES.sector.badge)}
        >
          S{part.slice(-1)}
        </span>
      );
    }
    return (
      <span key={key} className="whitespace-nowrap font-semibold tabular-nums text-foreground">
        {part}
      </span>
    );
  });
}

/** Colore les écarts signés : perdu en rouge, gagné en vert, nul en neutre. */
function renderDeltas(text: string, keyBase: string): ReactNode[] {
  const parts = text.split(DELTA_RE);
  return parts.flatMap<ReactNode>((part, i) => {
    // Les captures sont aux indices impairs ; un signe collé à un mot ou à un
    // chiffre (« S1-0.5s », plage « 2-3s ») n'est pas un écart.
    if (i % 2 === 0 || /[\wÀ-ÿ.,]$/.test(parts[i - 1] ?? "")) {
      return renderTimes(part, `${keyBase}-${i}`);
    }
    const zero = !/[1-9]/.test(part);
    return (
      <span
        key={`${keyBase}-${i}`}
        className={cn(
          "whitespace-nowrap font-semibold tabular-nums",
          zero
            ? "text-muted-foreground"
            : part.startsWith("+")
              ? "text-red-600 dark:text-red-400"
              : "text-emerald-600 dark:text-emerald-400",
        )}
      >
        {part}
      </span>
    );
  });
}

/** Temps cliquables + écarts colorés sur un fragment de texte. */
function renderRich(text: string, links: LapLinks | undefined, keyBase: string): ReactNode[] {
  return splitAnswer(text, links).flatMap<ReactNode>((part, i) =>
    typeof part === "string"
      ? renderDeltas(part, `${keyBase}-${i}`)
      : "mention" in part
        ? // Circuit (drapeau) ou pilote du classement (pastille, pays, avatar).
          [<TrackMentionChip key={`${keyBase}-${i}`} mention={part.mention} word={part.word} />]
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

/** Une phrase d'IA hors carte (résumé, raison d'un conseil) : mêmes repères mis en forme. */
export function AiInline({ text, links }: { text: string; links?: LapLinks }) {
  return <>{renderInline(text, links)}</>;
}

/** Teinte d'une rubrique de l'analyse (déduite de son titre, 5 langues). */
type Tone = "good" | "warn" | "sector" | "strategy" | "action" | "info" | "neutral";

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
  // Rubrique titrée dont le sujet n'est pas reconnu : colorée quand même, pour qu'une
  // réponse en rubriques ne mêle pas cartes vives et cartes grises.
  info: {
    card: "border-indigo-500/25 bg-indigo-500/5",
    accent: "text-indigo-700 dark:text-indigo-300",
    badge: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
    dot: "bg-indigo-500",
    icon: null,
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
 *  d'amélioration » doit gagner sur « points forts ».
 *  Les rubriques de la méthode d'analyse (`ai/prompts/system.ts` : Rythme, Où se perd
 *  le temps, Cause, Action, Priorité) sont couvertes dans les cinq langues : un modèle
 *  qui reprend ces titres tels quels doit garder ses couleurs. */
const TONE_RULES: [RegExp, Tone][] = [
  [/am[ée]lior|improv|mejor|verbesser|miglior|faibl|weak|d[ée]bil|schw[aä]ch|debol|erreur|error|fehler|errore|se perd|perte|time is lost|pierde|p[ée]rdida|verlor|verlust|si perde|perdit|\bcaus|ursach/i, "warn"],
  [/recomm|recomend|empfehl|raccomand|conseil|consej|consigl|priori|next step|prochaine|\baction|acci[oó]n|ma[ßs]nahm|\bazion/i, "action"],
  [/incident|zwischenf/i, "warn"],
  [/strat|pneu|tyre|tire|neum[aá]t|reifen|gomm|carbur|fuel|combust|kraftstoff/i, "strategy"],
  [/secte|sector|sektor|settor|classement|leaderboard|ranking|clasificaci|rangliste|classifica|rythme|\bpace\b|\britmo\b|\bpasso\b/i, "sector"],
  [/force|fort|strength|strong|fuerte|st[aä]rk|forza|positi/i, "good"],
];

function toneOf(title: string): Tone {
  return TONE_RULES.find(([re]) => re.test(title))?.[1] ?? "neutral";
}

type MdBlock =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  /** Tableau markdown : première ligne = en-têtes. */
  | { kind: "table"; rows: string[][] };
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
  kind: "h" | "li" | "p" | "tr";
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
    // Ligne de tableau markdown (« | S1 | 22.812 | … | ») ; la ligne de tirets est ignorée.
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!/^[\s|:-]+$/.test(line)) out.push({ kind: "tr", text: line.trim().replace(/^\||\|$/g, ""), indent });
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
  if (!next || next.kind !== "li" || cur.kind === "h" || cur.kind === "tr") return null;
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
  const m = /^([^:.!?]{2,40}?)\s?:\s+(\S.*)$/.exec(item);
  return m ? `**${m[1]} :** ${m[2]}` : item;
}

/** Découpe la réponse en rubriques (titres) contenant paragraphes et listes. */
function parseSections(text: string): MdSection[] {
  const lines = tokenize(text);
  const sections: MdSection[] = [{ blocks: [] }];
  let list: string[] | null = null;
  let table: string[][] | null = null;
  const cur = () => sections[sections.length - 1];
  lines.forEach((ln, i) => {
    if (ln.kind === "tr") {
      list = null;
      if (!table) {
        table = [];
        cur().blocks.push({ kind: "table", rows: table });
      }
      table.push(ln.text.split("|").map((c) => c.trim()));
      return;
    }
    table = null;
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

/** Fin de phrase suivie d'une majuscule (ou d'un guillemet ouvrant) : jamais dans « 1:51.382 ». */
const SENTENCE_END = /(?<=[.!?…][)»”"]?)\s+(?=(?:\*\*)?[«“„"(⟦]?\p{Lu})/u;
/** Découpe autour des noms marqués (`NAME_OPEN` … `NAME_CLOSE`). */
const NAME_SPLIT = new RegExp(`${NAME_OPEN}([^${NAME_CLOSE}]*)${NAME_CLOSE}`);
/** À partir de combien de phrases un paragraphe est ventilé. */
const DENSE_SENTENCES = 3;
/** Longueur à partir de laquelle deux phrases sont séparées en deux paragraphes. */
const DENSE_CHARS = 200;

/**
 * Paragraphe compact (trois phrases ou plus, typique d'un petit modèle qui ignore les
 * rubriques) → la première phrase en tête, les suivantes en points. Fait à l'affichage
 * pour que la réponse soit aérée quel que soit le modèle (demande du mainteneur, 2026-12-05).
 */
function ventilate(text: string): MdBlock[] {
  // Un point-virgule sépare deux idées comme un point : la suite devient un point à part.
  const parts = text
    .split(SENTENCE_END)
    .flatMap((s) => s.split(/\s*;\s+/))
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1));
  // Gras ou parenthèse à cheval sur deux morceaux : on ne coupe pas, le texte serait cassé.
  const broken = (s: string) =>
    (s.match(/\*\*/g)?.length ?? 0) % 2 === 1 || (s.match(/\(/g)?.length ?? 0) !== (s.match(/\)/g)?.length ?? 0);
  if (parts.length < 2 || parts.some(broken)) return [{ kind: "p", text }];
  // Deux phrases : deux paragraphes si le bloc est long, sinon tel quel.
  if (parts.length < DENSE_SENTENCES)
    return text.length > DENSE_CHARS ? parts.map((p) => ({ kind: "p", text: p })) : [{ kind: "p", text }];
  return [
    { kind: "p", text: parts[0] },
    { kind: "ul", items: parts.slice(1) },
  ];
}

/** Paragraphes et listes d'une rubrique ; puces à la couleur de la rubrique. */
function SectionBody({ blocks: raw, tone, links }: { blocks: MdBlock[]; tone: Tone; links?: LapLinks }) {
  const blocks = raw.flatMap((b) => (b.kind === "p" ? ventilate(b.text) : [b]));
  return (
    <div className="space-y-2">
      {blocks.map((b, i) =>
        b.kind === "table" ? (
          <div key={i} className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px] tabular-nums">
              <thead>
                <tr>
                  {b.rows[0].map((c, k) => (
                    <th
                      key={k}
                      className={cn(
                        "border-b border-border px-2 py-1.5 text-xs font-semibold text-muted-foreground",
                        k === 0 ? "text-left" : "text-right",
                      )}
                    >
                      {renderInline(c, links)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.slice(1).map((row, r) => (
                  <tr key={r} className="border-b border-border/50 last:border-b-0">
                    {row.map((c, k) => (
                      <td
                        key={k}
                        className={cn("px-2 py-1.5", k === 0 ? "text-left font-semibold text-foreground" : "text-right")}
                      >
                        {renderInline(c, links)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : b.kind === "p" ? (
          // Largeur de ligne bornée : dans une carte pleine largeur, une ligne de 150
          // caractères se relit mal.
          <p key={i} className="max-w-[92ch]">
            {renderInline(b.text, links)}
          </p>
        ) : (
          <ul key={i} className="space-y-2">
            {b.items.map((it, j) => {
              // « 1. Nom, voiture, temps » (classement) : le rang en pastille, pas en puce.
              const rank = /^(\d{1,2})[.)]\s+(\S.*)$/.exec(it);
              const label = /^\*\*([^*]+)\*\*/.exec(it)?.[1];
              const own = label ? toneOf(label) : "neutral";
              return (
                <li key={j} className="flex max-w-[92ch] gap-2.5">
                  {rank ? (
                    <span
                      className={cn(
                        "mt-[0.15em] flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[11px] font-bold tabular-nums",
                        TONES[tone].badge,
                      )}
                    >
                      {rank[1]}
                    </span>
                  ) : (
                    // Libellé reconnu (« Point faible : … ») : la puce prend sa couleur.
                    <span className={cn("mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full", TONES[own !== "neutral" ? own : tone].dot)} />
                  )}
                  <span className="min-w-0">{renderInline(rank ? rank[2] : it, links)}</span>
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
  const known = toneOf(label);
  const tone: Tone = known === "neutral" ? "info" : known;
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
function labelledPoints(sections: MdSection[]): { lead: string[]; points: { title: string; text: string }[] } | null {
  const entries = sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === "ul" ? b.items : b.kind === "p" ? [boldLabel(b.text)] : [""])));
  const lead: string[] = [];
  const points: { title: string; text: string }[] = [];
  for (const e of entries) {
    const m = /^\*\*([^*]+?)\s*:?\s*\*\*\s*(?::|—|–)?\s*(\S.*)$/.exec(e);
    if (m) points.push({ title: m[1].trim(), text: m[2] });
    else if (e && points.length === 0 && lead.length === 0) lead.push(e); // phrase d'accroche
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
 * titre (question de suivi) tient dans une carte neutre.
 */
export function AiAnswer({
  text,
  links,
  streaming,
  names,
}: {
  text: string;
  links?: LapLinks;
  streaming?: boolean;
  /** Noms de pilotes à mettre en valeur (ceux du contexte envoyé au coach). */
  names?: readonly string[];
}) {
  const sections = parseSections(markDriverNames(text, names));
  const intro = sections.filter((s) => s.title === undefined);
  const cards = sections.filter((s) => s.title !== undefined);
  const points = cards.length === 0 ? labelledPoints(intro) : null;
  if (points) {
    return (
      <div className="@container space-y-3 text-sm leading-relaxed text-foreground/85">
        {points.lead.map((l, i) => (
          <p key={i} className="max-w-[92ch]">
            {renderInline(l, links)}
          </p>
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
      {/* Texte sans titre (réponse de conversation, lignes d'introduction) : toujours dans
          une carte neutre, pour qu'aucune réponse ne s'affiche « nue » — y compris pendant
          l'écriture, afin que la mise en page ne saute pas quand une rubrique arrive. */}
      {intro.some((s) => s.blocks.length > 0) && (
        <section
          className={cn(
            "space-y-3 rounded-lg border p-3 sm:p-4",
            // Réponse directe à la question : teintée à la couleur de l'app (sans filet à gauche,
            // retiré à la demande du mainteneur), un peu plus grande et plus contrastée que le détail — une réponse
            // d'une ligne a ainsi sa couleur, comme les rubriques.
            "border-primary/30 bg-primary/5 text-[15px] text-foreground",
          )}
        >
          {intro.map((s, i) => (
            <SectionBody key={`i${i}`} blocks={s.blocks} tone={cards.length ? "neutral" : "action"} links={links} />
          ))}
        </section>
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
