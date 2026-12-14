/**
 * Recherche dans la Config (refonte du 2026-12-03) : tape « micro », « pneus »… et les
 * réglages dont le titre ou l'explication contient ces mots s'affichent ; un clic ouvre
 * le bon menu et montre le réglage.
 *
 * Repliée en simple loupe (sinon on la prend pour une entrée du menu) ; un clic
 * l'élargit en champ de recherche, elle se replie quand on en sort vide.
 */
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";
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

/** Minuscules sans accents, pour comparer « réglage » et « reglage ». */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function ConfigSearch({
  onPick,
}: {
  onPick: (r: { cat: Exclude<CatId, "home">; label: string; expert: boolean }) => void;
}) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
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

  return (
    <div
      className={`relative mb-1 transition-[width,min-width] duration-200 ease-out motion-reduce:transition-none ${
        open ? "w-full min-w-[12rem] sm:min-w-0" : "w-8 min-w-0 contrast:w-9"
      }`}
    >
      <Search className="pointer-events-none absolute left-2 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground contrast:left-2.5" />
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
        type="search"
        value={q}
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        onChange={(e) => setQ(e.target.value)}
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
          if (e.key === "Enter" && results[0]) {
            onPick({ cat: results[0].cat, label: results[0].label, expert: !!results[0].expert });
            close();
          }
        }}
        placeholder={t("config.searchPlaceholder")}
        aria-label={t("config.searchPlaceholder")}
        className={`h-8 w-full rounded-md border border-input bg-background pl-7 pr-7 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring contrast:h-9 contrast:text-sm contrast:placeholder:text-muted-foreground ${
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
      {words.length > 0 && (
        <div className="absolute left-0 right-0 top-9 z-30 max-h-80 overflow-auto rounded-md border border-border bg-popover p-1 shadow-lg sm:w-80">
          {results.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("config.searchNone")}</p>
          ) : (
            results.map((r) => (
              <button
                key={`${r.cat}-${r.k}`}
                type="button"
                onClick={() => {
                  onPick({ cat: r.cat, label: r.label, expert: !!r.expert });
                  close();
                }}
                className="flex w-full flex-col items-start rounded px-2 py-1.5 text-left hover:bg-accent"
              >
                <span className="text-xs font-medium">{r.label}</span>
                <span className="text-mini text-muted-foreground">{t(NAV_KEY[r.cat])}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
