/**
 * Navigation rapide (pilote design 2026-12-13) :
 * - Ctrl+K (ou la loupe de la fenêtre d'aide) : fenêtre « Aller à » — pages, réglages,
 *   dernières sessions, au clavier (↑ ↓ Entrée) ;
 * - Alt+1…9 puis Alt+0 : dix premières pages du menu principal, dans l'ordre affiché ;
 * - position de défilement retenue par page : « retour » retrouve la ligne quittée,
 *   une nouvelle page s'ouvre en haut.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { useTranslation } from "react-i18next";
import { History, Search, Settings } from "lucide-react";
import { Modal, ModalCard } from "@/components/ui/modal";
import { useAppStore } from "@/stores/app";
import { headerMenu, visibleMainMenu } from "@/lib/mainMenu";
import { clearPageSelections } from "@/lib/usePageState";
import { CONFIG_SEARCH } from "@/lib/configSearchIndex";
import { isTauri, queries, type SessionListRow } from "@/lib/api";
import { sessionTypeLabel } from "@/lib/sessionLabels";
import { formatDateShort } from "@/lib/utils";
import { cn } from "@/lib/utils";

/** Texte sans accents ni casse, pour une recherche tolérante. */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

let openPalette: (() => void) | null = null;
/** Ouvre la fenêtre « Aller à » (loupe de la fenêtre d'aide). */
export const showQuickNav = () => openPalette?.();

interface Entry {
  id: string;
  group: "pages" | "sessions" | "settings";
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  go: () => void;
}

export function QuickNav() {
  const navigate = useNavigate();
  const menuModules = useAppStore((s) => s.menuModules);
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const menu = headerMenu(menuModules, aiCoachEnabled);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    openPalette = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      // Alt+1…9 : pages du menu (pas dans un champ de saisie).
      // Touche physique (`code`) : sur un clavier AZERTY, Alt+1 donne `key` = « & ».
      const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)?.[1];
      if (e.altKey && !e.ctrlKey && !e.metaKey && digit) {
        const el = e.target as HTMLElement | null;
        if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
        const item = menu[digit === "0" ? 9 : Number(digit) - 1];
        if (!item) return;
        e.preventDefault();
        clearPageSelections();
        navigate(item.to);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      openPalette = null;
    };
  }, [menu, navigate]);

  return (
    <>
      <ScrollMemory />
      {open && <Palette onClose={() => setOpen(false)} />}
    </>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const menuModules = useAppStore((s) => s.menuModules);
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<SessionListRow[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isTauri()) return;
    queries
      .getSessionsList({}, "Date", "desc", 1, 30)
      .then((p) => setRecent(p.rows))
      .catch(() => {});
  }, []);

  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };

  const entries = useMemo<Entry[]>(() => {
    const tabs = headerMenu(menuModules, aiCoachEnabled);
    const pages: Entry[] = visibleMainMenu(menuModules, aiCoachEnabled).map((m) => {
      const i = tabs.findIndex((x) => x.key === m.key);
      return {
        id: `p-${m.to}`,
        group: "pages",
        label: t(`nav.${m.key}`),
        hint: i >= 0 && i < 10 ? `Alt+${(i + 1) % 10}` : undefined,
        icon: m.icon,
        go: go(() => {
          clearPageSelections();
          navigate(m.to);
        }),
      };
    });
    const sessions: Entry[] = recent.map((r) => ({
      id: `s-${r.session_id}`,
      group: "sessions",
      label: `${r.track}${r.track_course && r.track_course !== r.track ? ` — ${r.track_course}` : ""} · ${sessionTypeLabel(r.session_type, t)}`,
      hint: `${r.car} · ${formatDateShort(r.timestamp)}`,
      icon: History,
      go: go(() => navigate(`/sessions/${r.session_id}`)),
    }));
    const settings: Entry[] = CONFIG_SEARCH.map((c) => {
      const label = t(c.k);
      return {
        id: `c-${c.k}`,
        group: "settings",
        label,
        hint: t("nav.config"),
        icon: Settings,
        go: go(() => navigate(`/config?cat=${c.cat}&label=${encodeURIComponent(label)}`)),
      };
    });
    return [...pages, ...sessions, ...settings];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, menuModules, aiCoachEnabled, recent]);

  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      // Sans recherche : les pages et les 6 dernières sessions.
      return [...entries.filter((e) => e.group === "pages"), ...entries.filter((e) => e.group === "sessions").slice(0, 6)];
    }
    return entries
      .filter((e) => {
        const hay = fold(`${e.label} ${e.hint ?? ""}`);
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 40);
  }, [entries, q]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const groupLabel: Record<Entry["group"], string> = {
    pages: t("quickNav.pages"),
    sessions: t("quickNav.sessions"),
    settings: t("quickNav.settings"),
  };

  return (
    <Modal label={t("quickNav.title")} onClose={onClose} speech={false} className="items-start p-4 pt-[12vh]">
      <ModalCard size="md">
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, shown.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                shown[active]?.go();
              }
            }}
            placeholder={t("quickNav.placeholder")}
            aria-label={t("quickNav.title")}
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">{t("quickNav.esc")}</kbd>
        </div>
        <div ref={listRef} role="listbox" className="max-h-[55vh] overflow-y-auto py-1">
          {shown.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("quickNav.empty")}</p>}
          {shown.map((e, i) => {
            const Icon = e.icon;
            const newGroup = i === 0 || shown[i - 1].group !== e.group;
            return (
              <div key={e.id}>
                {newGroup && <p className="px-4 pb-1 pt-2 text-xs text-muted-foreground">{groupLabel[e.group]}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  data-i={i}
                  onMouseMove={() => setActive(i)}
                  onClick={e.go}
                  className={cn(
                    "flex w-full items-center gap-3 px-4 py-2 text-left text-sm",
                    i === active ? "bg-accent text-accent-foreground" : "text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{e.label}</span>
                  {e.hint && <span className="shrink-0 truncate text-xs text-muted-foreground max-w-[45%]">{e.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </ModalCard>
    </Modal>
  );
}

/** Défilement retenu par adresse : retour = même position, nouvelle page = en haut. */
const scrollByKey = new Map<string, number>();

function ScrollMemory() {
  const location = useLocation();
  const navType = useNavigationType();
  const key = location.pathname + location.search;

  useEffect(() => {
    const save = () => scrollByKey.set(key, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [key]);

  useLayoutEffect(() => {
    if (navType !== "POP") {
      window.scrollTo(0, 0);
      return;
    }
    const y = scrollByKey.get(key) ?? 0;
    // La page charge ses données après coup : on réessaie tant qu'elle n'est pas assez haute.
    let tries = 0;
    const tick = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.min(y, Math.max(max, 0)));
      if (max < y && tries++ < 30) timer = window.setTimeout(tick, 100);
    };
    let timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [key, navType]);

  return null;
}
