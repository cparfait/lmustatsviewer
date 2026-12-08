import { useState } from "react";
import { Link, matchPath, NavLink, useLocation } from "react-router";
import { Globe, User, Check, HelpCircle } from "lucide-react";
import { ThemeIcon } from "@/components/ThemePicker";
import { HelpModal } from "@/components/HelpModal";
import { LmuWordmark } from "@/components/layout/LmuWordmark";
import { PlayLmuButton } from "@/components/layout/PlayLmuButton";
import { useTheme } from "@/stores/theme";
import { useAppStore } from "@/stores/app";
import { useTourStore } from "@/stores/tour";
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
import { visibleMainMenu } from "@/lib/mainMenu";
import { clearPageSelections } from "@/lib/usePageState";
import { useTranslation } from "react-i18next";

const languages = [
  { code: "fr", label: "Français", flag: "fr" },
  { code: "en", label: "English", flag: "gb" },
  { code: "es", label: "Español", flag: "es" },
  { code: "de", label: "Deutsch", flag: "de" },
  { code: "it", label: "Italiano", flag: "it" },
];

export function Header() {
  const { nextTheme, toggle } = useTheme();
  const { t, i18n } = useTranslation();
  const [helpOpen, setHelpOpen] = useState(false);
  const playerName = useAppStore((s) => s.playerName);
  const menuModules = useAppStore((s) => s.menuModules);
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const headerTarget = useTourStore((s) => s.headerTarget);
  const { pathname } = useLocation();

  const currentLang =
    languages.find((l) => i18n.language?.startsWith(l.code)) ?? languages[0];

  const visibleNav = visibleMainMenu(menuModules, aiCoachEnabled);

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
          {visibleNav.map((item) => {
            const active = headerTarget
              ? item.key === headerTarget
              : Boolean(matchPath({ path: item.to, end: "end" in item && item.end }, pathname));
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={clearPageSelections}
                aria-current={active ? "page" : undefined}
                data-tour={`nav-${item.key}`}
                className={cn(
                  "relative shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-accent text-foreground contrast:bg-selection contrast:ring-1 contrast:ring-inset contrast:ring-selection-border"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                )}
              >
                {t(`nav.${item.key}`)}
              </Link>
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
            <ThemeIcon theme={nextTheme} className="h-4 w-4" />
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1.5">
                {currentLang ? (
                  <img
                    src={`/flags/${currentLang.flag}.png`}
                    alt={currentLang.label}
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
                    alt={l.label}
                    className="h-3.5 w-auto rounded-[2px]"
                  />
                  {l.label}
                  {currentLang?.code === l.code && (
                    <Check className="h-3.5 w-3.5 ml-auto text-primary" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Nom du joueur (mono-profil, lecture seule) */}
          {playerName && (
            <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-border/60">
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20 text-primary text-xs font-bold">
                {playerName.charAt(0).toUpperCase()}
              </div>
              <span className="text-sm font-medium">{playerName}</span>
              <User className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
          )}
        </div>
      </div>
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </header>
  );
}
