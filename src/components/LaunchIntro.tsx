import { useEffect } from "react";
import { IntroVideo } from "@/components/IntroVideo";
import { useLaunchIntroPlaying, useLaunchIntroStore } from "@/stores/launchIntro";

/** Fin de l'animation de lancement (plan du titre, 7,8 → 10,4 s du rendu), désactivable dans
 *  Configuration → Préférences → « Animation au lancement ». Monté une fois la config chargée.
 *  Une seule fois par lancement de l'app (pas à chaque changement de page). */
export function LaunchIntro() {
  const playing = useLaunchIntroPlaying();
  const finish = useLaunchIntroStore((s) => s.finish);
  // Coupée dans les réglages : finie d'office (la rallumer ne la joue qu'au lancement suivant).
  useEffect(() => {
    if (!playing) finish();
  }, [playing, finish]);
  if (!playing) return null;
  return <IntroVideo src="/easter/lmu-intro.mp4" onClose={finish} showClose={false} />;
}
