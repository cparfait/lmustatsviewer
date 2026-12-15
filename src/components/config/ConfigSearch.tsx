/**
 * Recherche dans la Config (refonte du 2026-12-03) : tape « micro », « pneus »… et les
 * réglages dont le titre ou l'explication contient ces mots s'affichent ; un clic ouvre
 * le bon menu et montre le réglage.
 *
 * Sur la ligne du titre de la page, repliée en simple loupe ; un clic l'élargit vers
 * la gauche en champ de recherche, elle se replie quand on en sort vide.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Brain,
  ClipboardList,
  CornerDownLeft,
  Heart,
  Search,
  Settings2,
  Tablet,
  User,
  Users,
  Volume2,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { CONFIG_SEARCH } from "@/lib/configSearchIndex";
import type { CatId } from "@/lib/configNav";

const NAV_KEY: Record<Exclude<CatId, "home">, string> = {
  me: "config.navMe",
  radio: "config.navRadio",
  coach: "config.navCoach",
  display: "config.navDisplay",
  share: "config.navShare",
  regie: "config.regieNav",
  setups: "nav.setups",
  advanced: "config.navAdvanced",
  credits: "config.navCredits",
};

/** Icône de chaque menu, comme la barre latérale (`SIDEBAR` de ConfigV2). */
const NAV_ICON: Record<Exclude<CatId, "home">, LucideIcon> = {
  me: User,
  radio: Volume2,
  coach: Brain,
  display: Settings2,
  share: Users,
  regie: Tablet,
  setups: ClipboardList,
  advanced: Wrench,
  credits: Heart,
};

/** Minuscules sans accents, pour comparer « réglage » et « reglage ». */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Met en couleur les mots cherchés dans le libellé (comparaison sans accents), seulement
 *  en début de mot : « ia » colore « IA », pas le milieu de « diagnostic ». */
function highlight(label: string, words: string[]): ReactNode {
  const chars = Array.from(label);
  const folded = chars.map((c) => fold(c));
  // Un caractère qui change de longueur une fois replié : pas de surlignage.
  if (folded.some((c) => c.length !== 1)) return label;
  const flat = folded.join("");
  const hit = new Array<boolean>(chars.length).fill(false);
  for (const w of words) {
    for (let i = flat.indexOf(w); i >= 0; i = flat.indexOf(w, i + 1)) {
      if (i > 0 && /[\p{L}\p{N}]/u.test(flat[i - 1])) continue;
      for (let k = i; k < i + w.length; k++) hit[k] = true;
    }
  }
  const out: ReactNode[] = [];
  let i = 0;
  while (i < chars.length) {
    let j = i;
    while (j < chars.length && hit[j] === hit[i]) j++;
    const part = chars.slice(i, j).join("");
    out.push(hit[i] ? <span key={i} className="text-primary">{part}</span> : part);
    i = j;
  }
  return out;
}

export function ConfigSearch({
  onPick,
}: {
  onPick: (r: { cat: Exclude<CatId, "home">; label: string; expert: boolean }) => void;
}) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  // Ligne choisie au clavier (↑ ↓, Entrée l'ouvre).
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const close = () => {
    setQ("");
    setOpen(false);
  };

  // Titres et explications traduits une fois par langue.
  const entries = useMemo(
    () =>
      CONFIG_SEARCH.map((e) => {
        const label = t(e.k);
        const tip = e.tip ? t(e.tip) : "";
        return { ...e, label, hay: fold(`${label} ${tip}`) };
      }).filter((e) => e.label && e.label !== e.k && !e.label.includes("{{")),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recalculé au changement de langue
    [i18n.language],
  );

  const words = fold(q).split(/\s+/).filter((w) => w.length >= 2);
  const results = words.length
    ? entries
        .filter((e) => words.every((w) => e.hay.includes(w)))
        // le titre qui contient les mots passe avant l'explication qui les contient
        .sort((a, b) => Number(words.every((w) => fold(b.label).includes(w))) - Number(words.every((w) => fold(a.label).includes(w))))
        .slice(0, 12)
    : [];
  // Regroupés par menu (ordre du premier résultat de chaque menu) : le nom du menu
  // devient un en-tête au lieu d'être répété sous chaque ligne.
  const cats: Exclude<CatId, "home">[] = [];
  for (const r of results) if (!cats.includes(r.cat)) cats.push(r.cat);
  const list = cats.flatMap((c) => results.filter((r) => r.cat === c));

  return (
    <div
      className={`relative z-40 shrink-0 transition-[width] duration-200 ease-out motion-reduce:transition-none ${
        open ? "w-64" : "w-9"
      }`}
    >
      <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      {!open && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            // Focus après l'affichage du champ.
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          aria-label={t("config.searchPlaceholder")}
          title={t("config.searchPlaceholder")}
          className="absolute inset-0 rounded-md border border-input bg-background transition-colors hover:border-ring hover:bg-accent/60"
        />
      )}
      <input
        ref={inputRef}
        type="text"
        value={q}
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onBlur={() => {
          if (!q) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (q) setQ("");
            else {
              close();
              inputRef.current?.blur();
            }
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (list.length) {
              const n = (active + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
              setActive(n);
              document.getElementById(`cfg-search-${n}`)?.scrollIntoView({ block: "nearest" });
            }
          }
          const r = list[active] ?? list[0];
          if (e.key === "Enter" && r) {
            onPick({ cat: r.cat, label: r.label, expert: !!r.expert });
            close();
          }
        }}
        placeholder={t("config.searchPlaceholder")}
        aria-label={t("config.searchPlaceholder")}
        className={`h-9 w-full rounded-md border border-input bg-background pl-8 pr-7 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring contrast:text-sm contrast:placeholder:text-muted-foreground ${
          open ? "" : "pointer-events-none opacity-0"
        }`}
      />
      {q && (
        <button
          type="button"
          onClick={() => setQ("")}
          aria-label={t("config.searchClear")}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {/* Voile flouté derrière les résultats : la liste se lit sans le fond chargé
          de la page ; un clic dessus referme la recherche. */}
      {words.length > 0 && (
        <div
          aria-hidden
          onMouseDown={close}
          className="fixed inset-0 -z-10 bg-background/60 backdrop-blur-sm"
        />
      )}
      {words.length > 0 && (
        <div className="absolute right-0 top-10 z-30 max-h-[26rem] w-96 overflow-auto rounded-lg border border-border bg-popover p-1.5 shadow-2xl">
          {results.length === 0 ? (
            <p className="px-2.5 py-2 text-sm text-muted-foreground">{t("config.searchNone")}</p>
          ) : (
            cats.map((c) => {
              const Icon = NAV_ICON[c];
              return (
                <div key={c} className="mb-1 last:mb-0">
                  <div className="flex items-center gap-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <Icon className="h-3.5 w-3.5" />
                    {t(NAV_KEY[c])}
                  </div>
                  {list.map((r, i) => {
                    if (r.cat !== c) return null;
                    const on = i === active;
                    return (
                      <button
                        key={`${r.cat}-${r.k}`}
                        id={`cfg-search-${i}`}
                        type="button"
                        onMouseEnter={() => setActive(i)}
                        onClick={() => {
                          onPick({ cat: r.cat, label: r.label, expert: !!r.expert });
                          close();
                        }}
                        className={`mt-0.5 flex w-full items-center gap-2 rounded-md border-l-2 py-1.5 pl-7 pr-2.5 text-left text-sm transition-colors ${
                          on ? "border-primary bg-primary/10" : "border-transparent"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">{highlight(r.label, words)}</span>
                        {on && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
