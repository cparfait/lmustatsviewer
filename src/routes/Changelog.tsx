import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/card";
import { ArrowLeft, ChevronDown, Languages, Sparkles } from "lucide-react";
import {
  APP_VERSION,
  CHANGELOG,
  type ChangelogEntry,
  type ChangelogItem,
  type ChangelogSectionKind,
  normalizeItem,
  pickLang,
} from "@/lib/changelog";
import { CHANGELOG_LIMITS, KIND_ORDER, SECTION_META, groupByTheme, shortDetail, splitItem, type ThemeGroup } from "@/lib/changelogView";
import { useWhatsNewStore } from "@/stores/whatsNew";
import { useAppStore } from "@/stores/app";
import { pendingEntries } from "@/lib/whatsNew";
import { cn } from "@/lib/utils";
import { TITLE_PANEL } from "@/lib/titles";

const LANG_MAP: Record<string, string> = {
  fr: "fr",
  en: "en",
  es: "es",
  de: "de",
  it: "it",
  pt: "pt",
  nl: "nl",
  pl: "pl",
  ru: "ru",
};

/** Langues de l'app sans texte dans le journal (elles lisent l'anglais) : « Traduire » toujours proposé. */
const NO_TEXT = new Set(["nl", "pl", "ru"]);

/**
 * Dev seulement : rejoue le premier lancement après une mise à jour. La dernière
 * version vue recule d'une version du journal ; `WhatsNewHost` ouvre alors la vraie
 * fenêtre (nouveautés + téléchargements à mettre à jour), qui la remet à jour en se fermant.
 */
function simulateUpdate() {
  const previous = pendingEntries("0.0.0")[1]?.version ?? "0.0.0";
  void useAppStore.getState().setLastSeenVersion(previous);
}

async function translateEntry(entry: ChangelogEntry, targetLang: string) {
  const text = entry.sections
    .flatMap((s) => s.items.map((it) => pickLang(normalizeItem(it).text, "en")))
    .join("\n");
  if (!text.trim()) return;
  const lang = LANG_MAP[targetLang] ?? "en";
  const url = `https://translate.google.com/?sl=en&tl=${lang}&text=${encodeURIComponent(text)}&op=translate`;
  // `window.open` est bloqué dans la webview Tauri → on passe par le plugin opener.
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } catch {
    window.open(url, "_blank");
  }
}

/** Jusqu'à ce nombre de nouveautés, les thèmes d'une version s'affichent dépliés. */
const THEMES_OPEN_MAX = CHANGELOG_LIMITS.perVersion;

/** Jusqu'à cette longueur, une nouveauté s'affiche en entier, sans détail à déplier. */
const ITEM_INLINE_MAX = 240;

/**
 * Journal des versions, pensé pour être parcouru : colonne large (une nouveauté par ligne), une
 * version dépliée à la fois (la plus récente et celle installée au départ), les
 * nouveautés rangées par thème (ingénieur, voix, coach, télémétrie…), et pour
 * chacune un titre court ; le détail s'ouvre au clic.
 */
export function Changelog() {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Set<string>>(
    () => new Set([CHANGELOG[0]?.version, APP_VERSION].filter(Boolean) as string[]),
  );
  const toggle = (version: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(version)) next.delete(version);
      else next.add(version);
      return next;
    });

  return (
    <div className="flex w-full flex-col gap-6">
      <div>
        <Link
          to="/config"
          className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 mb-2"
        >
          <ArrowLeft className="h-3 w-3" /> {t("changelog.back")}
        </Link>
        <h1 className="font-garage text-3xl font-semibold uppercase tracking-wide">
          {t("changelog.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("changelog.subtitle")}
        </p>
        {import.meta.env.DEV && (
          <button
            type="button"
            onClick={simulateUpdate}
            className="mt-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 px-2.5 py-1 text-xs font-medium text-yellow-500 hover:bg-yellow-500/20"
          >
            DEV · Simuler une mise à jour de l'app
          </button>
        )}
      </div>

      {CHANGELOG.map((entry, index) => (
        <VersionCard
          key={entry.version}
          entry={entry}
          open={open.has(entry.version)}
          onToggle={() => toggle(entry.version)}
          canPreview={index === 0 || entry.version === APP_VERSION}
        />
      ))}
    </div>
  );
}

function VersionCard({
  entry,
  open,
  onToggle,
  canPreview,
}: {
  entry: ChangelogEntry;
  open: boolean;
  onToggle: () => void;
  canPreview: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const groups = groupByTheme(entry);
  const total = entry.sections.reduce((n, sct) => n + sct.items.length, 0);
  const counts = entry.sections
    .filter((s) => s.items.length > 0)
    .map((s) => t(`whatsNew.rest_${s.kind}`, { count: s.items.length }));

  return (
    <Card className="overflow-hidden">
      <div className={cn("flex items-center gap-2 px-4 py-3", open && "border-b border-border/60 bg-primary/5")}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span
            className={cn(
              "shrink-0 rounded-md px-2.5 py-1 text-sm font-bold",
              entry.dev ? "bg-yellow-500/20 text-yellow-500" : "bg-primary/20 text-primary",
            )}
          >
            v{entry.version}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">
              {entry.headline ? pickLang(entry.headline, lang) : entry.date}
              {entry.dev && (
                <span className="text-xs text-muted-foreground ml-2 font-normal">
                  {t("changelog.dev")}
                </span>
              )}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {entry.headline && <span className="font-mono">{entry.date} · </span>}
              {counts.join(" · ")}
            </span>
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        {/* Aperçu de la fenêtre « Mise à jour installée » : version installée et
            dernière version du journal. */}
        {canPreview && (
          <button
            onClick={() => useWhatsNewStore.getState().show(true, entry.version)}
            className="flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            title={t("whatsNew.previewTip")}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t("whatsNew.preview")}
          </button>
        )}
        {(!entry.localized || NO_TEXT.has(lang)) && (
          <button
            onClick={() => translateEntry(entry, lang)}
            className="flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            title={t("changelog.translate")}
          >
            <Languages className="h-3.5 w-3.5" />
            {t("changelog.translate")}
          </button>
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-2 p-4">
          {entry.intro && (
            <p className="mb-2 text-sm leading-relaxed text-muted-foreground">{pickLang(entry.intro, lang)}</p>
          )}
          {groups.map((g) => (
            <ThemeBlock key={g.theme} group={g} lang={lang} defaultOpen={total <= THEMES_OPEN_MAX} />
          ))}
        </div>
      )}
    </Card>
  );
}

/**
 * Un thème d'une version : un gros bloc replié, avec son nombre de nouveautés. Déplié,
 * il range ses nouveautés par type (ajouts, améliorations, corrections), mises en
 * avant d'abord.
 */
function ThemeBlock({ group, lang, defaultOpen }: { group: ThemeGroup; lang: string; defaultOpen: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  const kinds = KIND_ORDER.filter((k) => group.items.some((x) => x.kind === k));
  const counts = kinds.map((k) => t(`whatsNew.rest_${k}`, { count: group.items.filter((x) => x.kind === k).length }));

  return (
    <section className={cn("rounded-lg border", open ? "border-primary/40" : "border-border/60")}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">{t(`changelog.theme_${group.theme}`)}</span>
          <span className="block truncate text-xs text-muted-foreground">{counts.join(" · ")}</span>
        </span>
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-sm font-semibold tabular-nums">
          {group.items.length}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-border/60 px-4 py-3">
          {kinds.map((k) => (
            <KindList
              key={k}
              kind={k}
              lang={lang}
              items={group.items.filter((x) => x.kind === k).map((x) => x.item)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** Toutes les nouveautés d'un type dans un thème. */
function KindList({ kind, items, lang }: { kind: ChangelogSectionKind; items: ChangelogItem[]; lang: string }) {
  const { t } = useTranslation();
  const meta = SECTION_META[kind];
  // Mises en avant d'abord, sans changer l'ordre du reste.
  const sorted = [...items].sort((x, y) => Number(normalizeItem(y).featured) - Number(normalizeItem(x).featured));

  return (
    <div>
      <h3 className={TITLE_PANEL}>
        {meta.icon} {t(`changelog.${kind}`)} · {items.length}
      </h3>
      <ul className="flex flex-col divide-y divide-border/40">
        {sorted.map((item, i) => (
          <ItemRow key={i} item={item} kind={kind} lang={lang} />
        ))}
      </ul>
    </div>
  );
}

/** Une nouveauté : type, titre toujours visible, détail au clic (déplié d'office si mise en avant). */
function ItemRow({ item, kind, lang }: { item: ChangelogItem; kind: ChangelogSectionKind; lang: string }) {
  const { t } = useTranslation();
  const norm = normalizeItem(item);
  const text = pickLang(norm.text, lang);
  const { lead, title, body } = splitItem(text);
  const [open, setOpen] = useState(norm.featured);
  // Détail : l'essentiel d'abord (une phrase), le reste sur demande.
  const [full, setFull] = useState(false);
  const { short, rest } = shortDetail(body);
  const meta = SECTION_META[kind];
  const head = (
    <>
      <span className="select-none text-xs leading-5" title={t(`changelog.${kind}`)}>
        {norm.featured ? "★" : meta.icon}
      </span>
      <span className={cn("flex-1 text-sm leading-snug", norm.featured ? "text-primary" : "text-foreground")}>
        {lead && <span className="text-muted-foreground">{lead} · </span>}
        <span className="font-semibold">{title}</span>
      </span>
    </>
  );

  // Texte court (la règle depuis la 1.0.10) : tout se lit d'un coup, sans clic.
  if (text.length <= ITEM_INLINE_MAX) {
    const colon = lead ? text.indexOf(":") : -1;
    const rest = colon >= 0 ? text.slice(colon + 1).trim() : text;
    if (!body && !lead) return <li className="flex items-start gap-2 py-2">{head}</li>;
  return (
      <li className="flex items-start gap-2 py-2">
        <span className="select-none text-xs leading-5" title={t(`changelog.${kind}`)}>
          {norm.featured ? "★" : meta.icon}
        </span>
        <span className="flex-1 text-sm leading-snug text-foreground">
          {lead && <span className={cn("font-semibold", norm.featured && "text-primary")}>{lead} · </span>}
          {rest.charAt(0).toUpperCase() + rest.slice(1)}
        </span>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-2 py-2 text-left"
      >
        {head}
        <ChevronDown
          className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <p className="pb-3 pl-6 pr-6 text-sm leading-relaxed text-muted-foreground">
          {full ? body : short}
          {rest && (
            <button
              type="button"
              onClick={() => setFull((v) => !v)}
              className="ml-1.5 text-xs font-medium text-primary hover:underline"
            >
              {t(full ? "changelog.readLess" : "changelog.readMore")}
            </button>
          )}
        </p>
      )}
    </li>
  );
}
