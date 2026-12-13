import { Fragment, useEffect, useState } from "react";
import { Link, matchPath, NavLink, useLocation, useNavigate } from "react-router";
import { Globe, User, Check, HelpCircle, Moon, Sun } from "lucide-react";

import { HelpModal } from "@/components/HelpModal";
import { LmuWordmark } from "@/components/layout/LmuWordmark";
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
import { useTranslation } from "react-i18next";
import { dictLang, langLabel } from "@/i18n/dicts";

const languages = [
  { code: "fr", flag: "fr" },
  { code: "en", flag: "gb" },
  { code: "es", flag: "es" },
  { code: "de", flag: "de" },
  { code: "it", flag: "it" },
  { code: "pt", flag: "br" },
  { code: "pt-PT", flag: "pt" },
];

/** Page quittée pour ouvrir le Profil (bascule du nom du joueur). */
let lastPageBeforeProfile = "/";

export function Header() {
  const { nextTheme, toggle } = useTheme();
  const { t, i18n } = useTranslation();
  const [helpOpen, setHelpOpen] = useState(false);
  const playerName = useAppStore((s) => s.playerName);
  const menuModules = useAppStore((s) => s.menuModules);
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const headerTarget = useTourStore((s) => s.headerTarget);
  const { pathname } = useLocation();
  const lmuRunning = useLmuRunning();

  const currentLang =
    languages.find((l) => l.code === dictLang(i18n.language ?? "")) ?? languages[0];

  const visibleNav = headerMenu(menuModules, aiCoachEnabled);
  const profileActive = headerTarget ? headerTarget === "profile" : Boolean(matchPath("/profile", pathname));
  const navigate = useNavigate();
  const { search } = useLocation();
  // Dernière page hors Profil : un second clic sur le nom y ramène.
  useEffect(() => {
    if (!matchPath("/profile", pathname)) lastPageBeforeProfile = pathname + search;
  }, [pathname, search]);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/60 contrast:border-border contrast:bg-rail">
      <div className="mx-auto flex h-14 max-w-[1800px] items-center gap-2 px-4 lg:gap-6">
        <NavLink
          to="/"
          onClick={clearPageSelections}
          aria-label={t("header.home")}
          className="flex h-11 shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <LmuWordmark />
        </NavLink>

        <nav className="flex min-w-0 items-center gap-1 overflow-x-auto px-px py-1 [scrollbar-width:none] lg:ml-4">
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
                  "relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium transition-colors",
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
                  <Icon className={cn("h-4 w-4 shrink-0", active ? "text-brand-mark" : "opacity-80")} aria-hidden />
                )}
                <span>{t(`nav.${item.key}`)}</span>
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
            onClick={() => setHelpOpen(true)}
            aria-label={t("help.title")}
            data-tour="help"
          >
            <HelpCircle className="h-4 w-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-label={t("header.toggleTheme")}
          >
            {COLOR_SCHEMES[nextTheme] === "light" ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1.5">
                {currentLang ? (
                  <img
                    src={`/flags/${currentLang.flag}.png`}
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
              {languages.map((l) => (
                <DropdownMenuItem
                  key={l.code}
                  onSelect={() => i18n.changeLanguage(l.code)}
                  className="gap-2"
                >
                  <img
                    src={`/flags/${l.flag}.png`}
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
            <span className="text-sm font-medium">{playerName || t("nav.profile")}</span>
          </Link>
        </div>
      </div>
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </header>
  );
}
