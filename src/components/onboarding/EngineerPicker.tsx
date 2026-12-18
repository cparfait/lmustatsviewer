/**
 * Premier lancement : Derek ou Nina, en deux grands blocs face à face (D-83, point 9).
 * De haut en bas : le nom, « Écouter » (extrait livré avec l'app, rien à télécharger), le
 * personnage, « Sélectionner ». Style du site (`community/site/assets/css/vitrine.css`) : surtitre,
 * trait dégradé, halo, choix actif dans la couleur du thème. Allan se choisit dans Configuration (`VoiceChooser`).
 */
import { useTranslation } from "react-i18next";
import { Check, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import derekAvatar from "@/assets/voices/derek-face.webp";
// Dessin retourné pour regarder Derek, logo du polo à l'endroit.
import ninaAvatar from "@/assets/voices/nina-face.webp";
import { useVoiceChoice } from "@/lib/useVoiceChoice";
import { VOICE_NAMES } from "@/lib/voiceNames";
import { ninaSpeaks, setVoicePersona } from "@/lib/voicePersona";
import { cardVoiceFor, playVoiceSample, voiceSampleUrl } from "@/lib/voiceSamples";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app";

const ENGINEERS = [
  { id: "pc", persona: "derek", avatar: derekAvatar },
  { id: "nina", persona: "nina", avatar: ninaAvatar },
] as const;

export function EngineerPicker() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const { choice } = useVoiceChoice();
  const engineerOn = useAppStore((s) => s.voiceAnnouncements);
  const title = t("onboarding.prefsEngineerTitle");

  return (
    <div className="space-y-5 pb-1 pt-2 fit:space-y-3 fit:pt-0 short:pb-0">
      {/* Titre du site : centré, souligné d'un trait dégradé. */}
      {/* Fenêtre basse : le titre du cadre suffit. */}
      <div className="text-center short:hidden">
        <h3 className="text-2xl font-extrabold leading-tight tracking-tight">{title}</h3>
        <div className="mx-auto mt-3 fit:mt-2 h-1 w-[74px] rounded-full bg-gradient-to-r from-[#FF1D43] to-primary" />
      </div>
      <div role="group" aria-label={title} className="grid grid-cols-2 gap-4">
        {ENGINEERS.filter((e) => e.id === "pc" || ninaSpeaks(lang)).map(({ id, persona, avatar }) => {
          // Ingénieur éteint : aucun des deux n'est choisi.
          const on = engineerOn && choice === id;
          const name = VOICE_NAMES[id];
          const sample = voiceSampleUrl(cardVoiceFor(id, lang));
          // Le choisir l'allume (Cris) ; l'interrupteur dessous sert à l'éteindre.
          const select = () => {
            void setVoicePersona(persona);
            if (!engineerOn) void useAppStore.getState().setVoiceAnnouncements(true);
          };
          return (
            // Tout le bloc se clique ; au clavier, c'est le bouton du bas.
            <div
              key={id}
              onClick={select}
              className={cn(
                "relative flex cursor-pointer flex-col items-center overflow-hidden rounded-[14px] border bg-card px-5 pb-5 pt-5 text-center fit:pb-4 fit:pt-4",
                // Fenêtre basse : le personnage à gauche, le reste à droite.
                "short:grid short:grid-cols-[auto_1fr] short:gap-x-3 short:px-4 short:py-3",
                "transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 motion-reduce:transform-none",
                on ? "border-primary shadow-lg ring-[3px] ring-primary/20" : "border-border hover:border-primary/45 hover:shadow-lg",
              )}
            >
              {/* Halo du site, plus fort sur l'ingénieur choisi. */}
              <div
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute inset-x-0 top-16 h-72 bg-[radial-gradient(closest-side,var(--color-primary),transparent)] transition-opacity duration-200",
                  on ? "opacity-25" : "opacity-[0.07]",
                )}
              />
              <p className="relative short:col-start-2 text-mini font-bold uppercase tracking-[0.14em] text-primary">
                {t("config.voiceChipLocal")} · {t("config.voiceChipOffline")}
              </p>
              <div className="relative short:col-start-2 short:text-2xl mt-1 text-3xl font-extrabold leading-none tracking-tight">{name}</div>
              {sample && (
                <Button
                  variant="outline"
                  className="relative short:col-start-2 short:mt-2 short:h-8 short:justify-self-center mt-3 h-9 gap-2 rounded-xl bg-card px-5 hover:border-primary"
                  aria-label={`${t("config.voiceSample")} : ${name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void playVoiceSample(sample, lang);
                  }}
                >
                  <Volume2 className="h-4 w-4 text-primary" />
                  {t("config.voiceSample")}
                </Button>
              )}
              <img src={avatar} alt="" draggable={false} className="relative mt-4 h-48 w-auto select-none drop-shadow-xl fit:mt-3 fit:h-36 short:col-start-1 short:row-span-4 short:row-start-1 short:mt-0 short:self-center" />
              <Button
                variant="outline"
                className={cn(
                  "relative short:col-start-2 short:mt-2 short:h-9 short:px-2 mt-4 fit:mt-3 h-10 w-full gap-2 rounded-xl bg-card hover:border-primary",
                  on && "border-primary bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary",
                )}
                aria-pressed={on}
                aria-label={`${name} : ${t(on ? "onboarding.prefsEngineerPicked" : "onboarding.prefsEngineerPick")}`}
                onClick={(e) => {
                  e.stopPropagation();
                  select();
                }}
              >
                {on && <Check className="h-4 w-4" strokeWidth={3} />}
                {t(on ? "onboarding.prefsEngineerPicked" : "onboarding.prefsEngineerPick")}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
