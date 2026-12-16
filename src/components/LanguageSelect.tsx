import { Check, ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { byLangLabel, dictLang, langLabel, langOffered } from "@/i18n/dicts";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** Langues proposées au joueur, avec leur drapeau : la seule liste (en-tête, réglages, premier lancement). */
export const APP_LANGUAGES = [
  { code: "fr", flag: "/flags/fr.png" },
  { code: "en", flag: "/flags/gb.png" },
  { code: "es", flag: "/flags/es.png" },
  { code: "de", flag: "/flags/de.png" },
  { code: "it", flag: "/flags/it.png" },
  { code: "pt", flag: "/flags/br.png" },
  { code: "pt-PT", flag: "/flags/pt.png" },
  { code: "ru", flag: "/flags/ru.png" },
  { code: "pl", flag: "/flags/pl.png" },
  { code: "nl", flag: "/flags/nl.png" },
].filter((l) => langOffered(l.code));

/**
 * Sélecteur de langue. `native` : chaque langue est écrite dans sa propre langue, son nom dans
 * la langue affichée à côté (premier lancement : le joueur ne lit pas forcément l'écran).
 */
export function LanguageSelect({ native = false, className }: { native?: boolean; className?: string }) {
  const { t, i18n } = useTranslation();
  const ui = i18n.language ?? "";
  const label = (code: string) => langLabel(code, native ? code : ui);
  const current = APP_LANGUAGES.find((l) => l.code === dictLang(ui)) ?? APP_LANGUAGES[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`${t("config.language")} : ${label(current.code)}`}
          className={cn("h-8 w-44 justify-between gap-2 font-normal", className)}
        >
          <span className="flex items-center gap-2">
            <img src={current.flag} alt="" className="h-3.5 w-auto rounded-[2px]" />
            {label(current.code)}
          </span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={native ? "center" : "end"}
        className="max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
      >
        {byLangLabel(APP_LANGUAGES, ui, native).map((l) => (
          <DropdownMenuItem
            key={l.code}
            onSelect={() => void i18n.changeLanguage(l.code)}
            className="cursor-pointer gap-2"
          >
            <img src={l.flag} alt="" className="h-3.5 w-auto rounded-[2px]" />
            <span lang={native ? l.code : undefined}>{label(l.code)}</span>
            {native && label(l.code) !== langLabel(l.code, ui) && (
              <span className="text-xs text-muted-foreground">{langLabel(l.code, ui)}</span>
            )}
            {current.code === l.code && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
