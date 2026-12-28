import { flushSync } from "react-dom";
import { Fragment, useEffect } from "react";
import { Link, matchPath, NavLink, useLocation, useNavigate } from "react-router";
import { Globe, User, Check, Moon, Sun } from "lucide-react";

import { LmuWordmark } from "@/components/layout/LmuWordmark";
import { dragWindowOnMove } from "@/components/layout/WindowControls";
import { PlayLmuButton } from "@/components/layout/PlayLmuButton";
import { COLOR_SCHEMES, useTheme } from "@/stores/theme";
import { useAppStore } from "@/stores/app";
import { useTourStore } from "@/stores/tour";
import { useLmuRunning } from "@/stores/lmuRunning";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { headerMenu, MENU_GROUP } from "@/lib/mainMenu";
import { clearPageSelections } from "@/lib/usePageState";
import { useFitNav } from "@/lib/useFitNav";
import { useGameCarImagePrefetch } from "@/components/CarImage";
import { useTranslation } from "react-i18next";
import { byLangLabel, dictLang, langLabel } from "@/i18n/dicts";
import { APP_LANGUAGES } from "@/components/LanguageSelect";

/** Page quittée pour ouvrir le Profil (bascule du nom du joueur). */
let lastPageBeforeProfile = "/";

export function Header() {
  const { nextTheme, toggle } = useTheme();
  // Bascule clair / sombre : le nouveau thème s'ouvre en cercle depuis le bouton
  // (View Transitions de WebView2) ; sans prise en charge ou « réduire les animations » : direct.
  const toggleAnimated = (e: React.MouseEvent<HTMLButtonElement>) => {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      toggle();
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const vt = doc.startViewTransition(() => flushSync(toggle));
    void vt.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 450, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {});
  };
  const { t, i18n } = useTranslation();
  const playerName = useAppStore((s) => s.playerName);
  const menuModules = useAppStore((s) => s.menuModules);
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const headerTarget = useTourStore((s) => s.headerTarget);
  const { pathname } = useLocation();
  const lmuRunning = useLmuRunning();
  // Jeu lancé : images du jeu de toutes les voitures mises en cache d'avance.
  useGameCarImagePrefetch(lmuRunning);

  const currentLang =
    APP_LANGUAGES.find((l) => l.code === dictLang(i18n.language ?? "")) ?? APP_LANGUAGES[0];

  const navRef = useFitNav();
  const visibleNav = headerMenu(menuModules, aiCoachEnabled);
  const profileActive = headerTarget ? headerTarget === "profile" : Boolean(matchPath("/profile", pathname));
  const navigate = useNavigate();
  const { search } = useLocation();
  // Dernière page hors Profil : un second clic sur le nom y ramène.
  useEffect(() => {
    if (!matchPath("/profile", pathname)) lastPageBeforeProfile = pathname + search;
  }, [pathname, search]);

  return (
    <header data-tauri-drag-region="deep" className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/60 contrast:border-border contrast:bg-rail">
      {/* Marge droite : place des boutons de la fenêtre (`WindowControls`), sauf si l'écran large la laisse déjà. */}
      <div className="mx-auto flex h-14 max-w-[1800px] items-center gap-2 pl-4 pr-[max(1rem,calc(146px-max(0px,(100vw-1800px)/2)))] lg:gap-6">
        <NavLink
          to="/"
          onClick={clearPageSelections}
          // Clic : accueil. Cliquer-glisser : déplace la fenêtre (pas le lien ni l'image).
          draggable={false}
          onDragStart={(e) => e.preventDefault()}
          onMouseDown={dragWindowOnMove}
          aria-label={t("header.home")}
          className="flex h-11 shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <LmuWordmark />
        </NavLink>

        <nav ref={navRef} className="group/nav flex min-w-0 items-center gap-1 overflow-x-auto px-px py-1 [scrollbar-width:none] lg:ml-4">
          {visibleNav.map((item, idx) => {
            const active = headerTarget
              ? item.key === headerTarget
              : Boolean(matchPath({ path: item.to, end: "end" in item && item.end }, pathname));
            const Icon = item.icon;
            // Onglet Live mis en avant quand le jeu tourne (point pulsé + liseré rouge),
            // mais seulement une fois l'onglet ouvert : rien ne s'allume tant qu'on n'a pas cliqué.
            const liveOn = item.key === "live" && lmuRunning && active;
            const newGroup = idx > 0 && MENU_GROUP[visibleNav[idx - 1].key] !== MENU_GROUP[item.key];
            return (
              <Fragment key={item.to}>
              {newGroup && <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />}
              <Link
                to={item.to}
                onClick={clearPageSelections}
                aria-current={active ? "page" : undefined}
                title={liveOn ? t("header.lmuRunning") : idx < 10 ? `${t(`nav.${item.key}`)} (Alt+${(idx + 1) % 10})` : undefined}
                data-tour={`nav-${item.key}`}
                className={cn(
                  "relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 font-garage text-base font-semibold uppercase leading-none tracking-wide transition-colors",
                  // Place insuffisante : paliers de `useFitNav`.
                  "group-data-[fit]/nav:gap-1 group-data-[fit]/nav:px-1.5 group-data-[fit]/nav:text-sm group-data-[fit=2]/nav:px-1 group-data-[fit=2]/nav:tracking-normal",
                  // Soulignement rouge de l'onglet actif (couleur de marque du thème).
                  "after:pointer-events-none after:absolute after:inset-x-2 after:-bottom-1 after:h-0.5 after:rounded-full after:bg-brand-mark after:transition-opacity",
                  active
                    ? "text-foreground after:opacity-100"
                    : "text-muted-foreground after:opacity-0 hover:bg-accent/60 hover:text-foreground",
                  liveOn && "text-brand-mark ring-1 ring-inset ring-brand-mark/50 hover:text-brand-mark",
                )}
              >
                {liveOn ? (
                  <span className="relative flex h-2 w-2" aria-hidden>
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-mark opacity-60 motion-reduce:animate-none" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-mark" />
                  </span>
                ) : (
                  <Icon className={cn("h-4 w-4 shrink-0 group-data-[fit=2]/nav:hidden", active ? "text-brand-mark" : "opacity-80")} aria-hidden />
                )}
                <span className={cn(!active && "group-data-[fit=3]/nav:sr-only")}>{t(`nav.${item.key}`)}</span>
                {item.key === "coach" && (
                  <span className="rounded border border-current/40 px-1 py-px text-[10px] font-semibold leading-none">
                    {t("nav.aiBadge")}
                  </span>
                )}
              </Link>
              </Fragment>
            );
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <PlayLmuButton />
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleAnimated}
            aria-label={t("header.toggleTheme")}
          >
            {COLOR_SCHEMES[nextTheme] === "light" ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1.5">
                {currentLang ? (
                  <img
                    src={currentLang.flag}
                    alt={langLabel(currentLang.code, i18n.language ?? "")}
                    className="h-3.5 w-auto rounded-[2px]"
                  />
                ) : (
                  <Globe className="h-4 w-4" />
                )}
                <span className="uppercase text-xs">
                  {currentLang?.code ?? i18n.language}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("header.language")}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {byLangLabel(APP_LANGUAGES, i18n.language ?? "").map((l) => (
                <DropdownMenuItem
                  key={l.code}
                  onSelect={() => i18n.changeLanguage(l.code)}
                  className="gap-2"
                >
                  <img
                    src={l.flag}
                    alt={langLabel(l.code, i18n.language ?? "")}
                    className="h-3.5 w-auto rounded-[2px]"
                  />
                  {langLabel(l.code, i18n.language ?? "")}
                  {currentLang?.code === l.code && (
                    <Check className="h-3.5 w-3.5 ml-auto text-primary" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Nom du joueur : ouvre le Profil (l'onglet Profil n'est plus dans le menu). */}
          <Link
            to="/profile"
            onClick={(e) => {
              if (matchPath("/profile", pathname)) {
                // Déjà sur le Profil : retour à la page d'où on venait.
                e.preventDefault();
                navigate(lastPageBeforeProfile);
                return;
              }
              clearPageSelections();
            }}
            aria-current={profileActive ? "page" : undefined}
            title={t("nav.profile")}
            data-tour="nav-profile"
            className={cn(
              "ml-1 flex items-center gap-1.5 rounded-md border-l border-border/60 py-1 pl-2 pr-2 transition-colors hover:bg-accent/60",
              profileActive && "bg-accent/60",
            )}
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20 text-primary text-xs font-bold">
              {playerName ? playerName.charAt(0).toUpperCase() : <User className="h-3.5 w-3.5" />}
            </div>
            <span title={playerName || undefined} className="max-w-60 truncate text-sm font-medium max-[1560px]:max-w-28">{playerName || t("nav.profile")}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
