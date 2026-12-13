/**
 * Point d'entrée des tests coach (COACH-LIVE-SPEC.md §14). Exécuté par
 * `scripts/run-coach-tests.mjs` (esbuild + node). Ajouter une suite = l'importer
 * ici et appeler son `run()` avant `report()`. Les suites asynchrones (faux
 * environnement Tauri) passent en dernier.
 */

import { report } from "./assert";
import { run as runPure } from "./suites/pure.suite";
import { run as runCoach } from "./suites/coach.suite";
import { run as runLine } from "./suites/line.suite";
import { run as runSpotter } from "./suites/spotter.suite";
import { run as runEngineer } from "./suites/engineer.suite";
import { run as runOhne } from "./suites/ohne.suite";
import { run as runFeedback } from "./suites/feedback.suite";
import { run as runRadio } from "./suites/radio.suite";
import { run as runRest } from "./suites/rest.suite";
import { run as runMaps } from "./suites/maps.suite";
import { run as runStrategy } from "./suites/strategy.suite";
import { run as runPlan } from "./suites/plan.suite";
import { run as runVoice } from "./suites/voice.suite";
import { run as runVeille } from "./suites/veille.suite";
import { run as runRace } from "./suites/race.suite";
import { run as runPostRace } from "./suites/postrace.suite";
import { run as runWhatsNew } from "./suites/whatsnew.suite";
import { run as runCoachVoice } from "./suites/coachvoice.suite";
import { run as runAnalysis } from "./suites/analysis.suite";
import { run as runSharing } from "./suites/sharing.suite";
import { run as runFreeAi } from "./suites/freeai.suite";
import { run as runAtelier } from "./suites/atelier.suite";
import { run as runPredict } from "./suites/predict.suite";
import { run as runMic } from "./suites/mic.suite";
import { run as runAdvice } from "./suites/advice.suite";
import { run as runRules } from "./suites/rules.suite";
import { run as runPageState } from "./suites/pagestate.suite";
import { run as runNumbering } from "./suites/numbering.suite";
import { run as runCoachSetup } from "./suites/coachsetup.suite";
import { run as runGarage } from "./suites/garage.suite";
import { run as runRecordingSetup } from "./suites/recordingSetup.suite";
import { run as runChassis } from "./suites/chassis.suite";
import { run as runInsights } from "./suites/insights.suite";
import { run as runRadioGaps } from "./suites/radioGaps.suite";
import { run as runPitOrders } from "./suites/pitOrders.suite";
import { run as runOverlayPresets } from "./suites/overlayPresets.suite";
import { run as runRadioFlow } from "./suites/radioFlow.suite";
import { run as runInnovative } from "./suites/innovative.suite";
import { run as runFreeCommands } from "./suites/freeCommands.suite";
import { run as runAskReplay } from "./suites/askReplay.suite";
import { run as runContactsRisk } from "./suites/contactsRisk.suite";
import { run as runFieldPitStops } from "./suites/fieldPitStops.suite";
import { run as runStints } from "./suites/stints.suite";
import { run as runOverlayPit } from "./suites/overlayPit.suite";
import { run as runGameReplay } from "./suites/gameReplay.suite";

runPure();
runCoach();
runLine();
runSpotter();
runEngineer();
runOhne();
runFeedback();
runRadio();
runRest();
runMaps();
runStrategy();
runPlan();
runRace();
runPostRace();
runWhatsNew();
runCoachVoice();
runAnalysis();
runSharing();
runAtelier();
runPredict();
runMic();
runAdvice();
runRules();
runPageState();
runNumbering();
runCoachSetup();
runGarage();
runRecordingSetup();
runChassis();
runInsights();
runRadioGaps();
runPitOrders();
runOverlayPresets();
runInnovative();
runFreeCommands();
runFieldPitStops();
runStints();
runOverlayPit();
runGameReplay();
runContactsRisk();
void (async () => {
  await runVoice();
  await runFreeAi();
  await runRadioFlow();
  await runAskReplay();
  runVeille();
  report();
  // Minuteries de fond des modules (compteur de la voix en ligne) : inutile d'attendre.
  process.exit(0);
})();
