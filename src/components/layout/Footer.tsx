import { useState } from "react";
import { Link } from "react-router";
import { Coffee, Heart, HelpCircle, ScrollText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { APP_VERSION } from "@/lib/appVersion";
import { DiscordIcon } from "@/components/DiscordIcon";
import { DISCORD_URL } from "@/lib/links";
import { IntroVideo } from "@/components/IntroVideo";
import { HelpModal } from "@/components/HelpModal";

export function Footer() {
  const { t } = useTranslation();
  // Easter egg : un clic sur le pilote rejoue l'animation complète.
  const [easterEgg, setEasterEgg] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    // Collé au bas de la fenêtre : toujours visible, quelle que soit la longueur de la page.
    <footer className="sticky bottom-0 z-40 mt-12 border-t border-border/60 bg-background/95 backdrop-blur">
      <div className="mx-auto max-w-[1800px] px-4 py-2 flex items-center justify-between flex-wrap gap-x-4 gap-y-1">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="font-mono">v{APP_VERSION}</span>
          <span className="text-muted-foreground/40">·</span>
          <Link
            to="/changelog"
            className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
          >
            <ScrollText className="h-3 w-3" />
            {t("changelog.title")}
          </Link>
          <span className="text-muted-foreground/40">·</span>
          {/* Aide (raccourcis, prérequis, visite guidée) : ici plutôt que dans le menu, pour lui laisser la place. */}
          <button
            type="button"
            data-tour="help"
            onClick={() => setHelpOpen(true)}
            className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
          >
            <HelpCircle className="h-3 w-3" />
            {t("help.title")}
          </button>
          <span className="text-muted-foreground/40">·</span>
          <span className="flex items-center gap-1">
            {t("footer.madeWith")}{" "}
            <Heart
              className="h-3 w-3 text-destructive"
              fill="currentColor"
            />{" "}
            {t("footer.forCommunity")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-[#5865F2] hover:bg-[#5865F2]/10 transition-colors"
          >
            <DiscordIcon className="h-3.5 w-3.5" />
            Discord
          </a>

          {/* Le pilote (easter egg : un clic rejoue l'animation). Même hauteur que le
              bouton « Buy me a coffee » (h-7 = py-1.5 + text-xs), sans grossir au survol. */}
          <button
            type="button"
            onClick={() => setEasterEgg(true)}
            aria-label={t("footer.easterEggLabel")}
            className="h-7 w-7 shrink-0 overflow-hidden rounded-full transition-transform hover:rotate-[-6deg] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img src="/logos/avatar.png" alt="" className="h-full w-full object-cover" />
          </button>

          <a
            href="https://buymeacoffee.com/cristof"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[#FFDD00] text-[#0A0E1A] hover:bg-[#FFCC00] transition-colors font-semibold text-xs shadow-sm hover:shadow-md"
            title={t("footer.bmcTitle")}
          >
            <Coffee className="h-3.5 w-3.5" />
            Buy me a coffee
          </a>
        </div>
      </div>
      {easterEgg && <IntroVideo src="/easter/lmu-splash.mp4" onClose={() => setEasterEgg(false)} />}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </footer>
  );
}
