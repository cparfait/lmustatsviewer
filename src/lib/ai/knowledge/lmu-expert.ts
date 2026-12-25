/**
 * Savoir d'expert LMU pour le Coach IA : la CLASSE de la voiture, le CIRCUIT
 * (vu sous l'angle du réglage) et le JEU (conventions du garage).
 *
 * Contenu maison, qualitatif : aucun chiffre propre à une voiture ou à une
 * version de la BoP (ils changent à chaque mise à jour et l'IA les recracherait
 * comme des vérités). Les blocs sont en anglais compact, injectés dans les
 * prompts (audit de setup d'abord ; réutilisables par les autres flux).
 */

import { matchBrakingClass, matchBrakingTrackId } from "./braking-guide";

export type ClassId = "hypercar" | "lmp2" | "lmp3" | "gte" | "gt3";

/** Classe LMU d'une voiture (classe DB, `VehicleClassSetting` ou nom). */
export function lmuClassOf(raw: string): ClassId | null {
  // LMP3 et GTE d'abord : le guide de freinage n'a pas de fiche à elles et range la GTE avec
  // la GT3, alors qu'elle n'a pas d'ABS (audit 2026-12-22, C-08).
  if (/p3/i.test(raw)) return "lmp3";
  if (/gte/i.test(raw)) return "gte";
  const id = matchBrakingClass(raw)?.id;
  return id === "hypercar" || id === "lmp2" || id === "gt3" ? id : null;
}

const CLASS_TEXT: Record<ClassId, string> = {
  hypercar:
    "Class: Hypercar (LMH / LMDh prototypes). High downforce and heavy cars, so the aero platform matters: ride height, rake and " +
    "packers decide how much downforce the floor makes, and bottoming or pitch under braking costs a lot. Carbon brakes need " +
    "temperature (do not over-cool them). LMH hybrids with a front-axle motor deploy it only above a speed threshold set by the " +
    "rules (low-speed traction stays rear-only); LMDh hybrid power goes to the rear axle. Regen and motor maps change balance under " +
    "braking and on exit. Performance is balanced (BoP): " +
    "work on balance and driveability, not raw speed. TC, and on some cars ABS, are available and can be changed from the cockpit.",
  lmp2:
    "Class: LMP2 (spec prototype, no hybrid). Real downforce on a lighter car than a Hypercar: very sensitive to ride height, rake " +
    "and wing; stable aero platform first. No ABS: lock-ups are managed with brake bias and brake pressure, so a rearward bias " +
    "is risky. Mechanical balance (bars, springs, dampers) fine-tunes low-speed corners.",
  lmp3:
    "Class: LMP3 (entry-level closed prototype, no hybrid). Light car with a flat-floor style aero package: less downforce than an LMP2, " +
    "so mechanical balance counts as much as wing and ride height. No ABS: lock-ups are managed with brake bias, brake pressure " +
    "and a progressive release. Modest power: carrying speed through corners matters more than traction. If traction control is not in the " +
    "setup given, do not advise it.",
  gte:
    "Class: LMGTE (previous-generation GT, replaced by LMGT3 after 2023). NO ABS, unlike LMGT3: never advise an ABS map; lock-ups are " +
    "managed with brake bias, brake pressure and trail-braking release. Traction control is available. More downforce and a bigger " +
    "diffuser than a GT3, so rake and rear ride height count more; mechanical grip (bars, springs, dampers, camber) sets the " +
    "low-speed balance. Differential and dampers are usually adjustable: use only what the setup shows.",
  gt3:
    "Class: LMGT3 (production-based GT, BoP). Less downforce than prototypes and more weight: mechanical grip (anti-roll bars, " +
    "springs, dampers, camber, pressures) matters more than aero, but rear wing still trims high-speed balance. ABS and TC are " +
    "always present and adjustable from the cockpit: they are part of the setup (more TC = safer exit but slower and heavier on " +
    "tyres; ABS map trades braking stability against rotation). Steel brakes: watch temperatures with brake ducts. Many cars have " +
    "fixed gears and fixed differential power/coast; preload is then the main differential lever.",
};

export function classExpertText(raw: string): string {
  const id = lmuClassOf(raw);
  return id ? CLASS_TEXT[id] : "";
}

/** Circuits du jeu sous l'angle du réglage (caractère, compromis, pièges). */
const TRACK_TEXT: Record<string, string> = {
  "le-mans":
    "Circuit de la Sarthe (Le Mans): very long straights (Hunaudières with two chicanes, run to Indianapolis and to the Ford chicanes), " +
    "so drag matters most: low wing compromise. Very fast Porsche Curves need high-speed stability and a stable aero platform; " +
    "heavy braking from top speed (Mulsanne, Indianapolis, Arnage, chicanes) needs stability under braking. Bumpy public-road " +
    "sections: do not run the car too low or too stiff. Chicane kerbs need compliance.",
  spa:
    "Spa-Francorchamps: long lap, Eau Rouge/Raidillon compression at high speed (ride height/packers must survive it), long " +
    "Kemmel straight then Les Combes braking; fast Pouhon and Blanchimont need aero stability; slow La Source and Bus Stop " +
    "chicane need traction and braking stability. Medium-low downforce compromise. Weather often changes.",
  monza:
    "Monza: lowest-downforce track; long straights and heavy braking into chicanes (Rettifilo, Roggia, Ascari): stability under " +
    "braking and kerb compliance (cars ride the chicane kerbs). Lesmo corners and Parabolica (Alboreto) reward traction and a " +
    "car that rotates without lifting. Top speed vs braking stability is the main compromise.",
  imola:
    "Imola (Enzo e Dino Ferrari): anti-clockwise, narrow, elevation changes; many chicanes with high kerbs (Tamburello, " +
    "Villeneuve, Acque Minerali, Variante Alta): kerb riding needs compliance (softer fast bump, not too low), and a car " +
    "stable over kerbs. Traction out of Rivazza and Tosa; medium-high downforce.",
  fuji:
    "Fuji: one of the longest main straights, heavy braking into Turn 1; the last sector is slow and technical. Compromise " +
    "between drag on the straight and grip for the final sector; traction out of slow corners matters.",
  bahrain:
    "Bahrain (Sakhir): abrasive surface, high tyre wear and temperatures (rear tyres suffer on traction); several heavy braking " +
    "zones into slow corners, traction-limited exits. Protect the rear tyres (TC, differential, not too stiff a rear). Track " +
    "is much cooler at night; sand on the surface lowers grip.",
  sebring:
    "Sebring: extremely bumpy (old airfield concrete, Turn 17), the car must absorb bumps: softer springs and dampers (fast bump), " +
    "enough ride height and packers that do not bottom; stability over bumps under braking. Hot, hard on tyres.",
  portimao:
    "Portimão (Algarve): big elevation changes, blind crests and compressions; the car must stay stable over crests and under " +
    "braking downhill. Medium downforce; flowing medium/high-speed corners and a long main straight.",
  cota:
    "COTA (Circuit of the Americas): fast esses in sector 1 need direction changes and aero; long back straight then heavy braking " +
    "(Turn 12); uphill Turn 1 braking; slow stadium section needs traction. Medium-high downforce; some bumpy braking zones.",
  interlagos:
    "Interlagos (José Carlos Pace): anti-clockwise, short lap, elevation; Senna S braking downhill; the long uphill run from " +
    "Junção to the line rewards exit traction out of Junção. Bumpy in places; medium-high downforce.",
  lusail:
    "Lusail: smooth, fast and flowing with long loaded medium/high-speed corners: high downforce and a stable aero platform; " +
    "tyre wear and temperatures build in the long corners. Few heavy braking zones.",
  "road-atlanta":
    "Road Atlanta: elevation, fast esses and blind crests, long back straight into the Turn 10 chicane; the car must be stable " +
    "over crests and kerbs; bumpy in places.",
  "long-beach":
    "Long Beach: street circuit between walls, bumpy, slow corners and a hairpin: mechanical grip, braking stability and traction " +
    "first; softer and a bit higher to ride bumps; downforce more useful than top speed. Mistakes end in the wall: a forgiving car wins.",
  silverstone:
    "Silverstone: fast and flowing, long high-load corners (Copse, Maggotts-Becketts-Chapel, Stowe): aero stability and quick direction " +
    "changes first, high-medium downforce. Slow Village-Loop, Brooklands-Luffield and Vale need front bite and traction. Mostly " +
    "right-handers at speed: the front-left tyre works hardest. Wind changes the balance.",
  barcelona:
    "Barcelona-Catalunya: long loaded right-handers (Turn 3, Turn 9, the last corners) that punish the front-left tyre; high downforce, a car " +
    "without mid-corner understeer. Long main straight then heavy braking into Turn 1; Turn 10 braking. Abrasive: protect the tyres.",
  "paul-ricard":
    "Paul Ricard (Le Castellet): smooth and flat with wide run-off, long Mistral straight (one or two parts depending on the layout), fast Signes then the long " +
    "Beausset right-hander that loads the front-left. Compromise between top speed and high-speed stability; the slow last sector needs rotation. Hot and windy.",
  daytona:
    "Daytona road course: two long flat-out stretches on the banking, so drag matters most: low wing. Banking compresses the car: ride " +
    "height, packers and springs must hold it. Heavy braking from top speed into Turn 1 and the Bus Stop chicane (kerbs); two slow " +
    "infield horseshoes need rotation and traction. Low mechanical load on the tyres, cold at night.",
  "laguna-seca":
    "Laguna Seca: short, hilly, low-grip and dusty surface; medium-speed corners, few straights: downforce and mechanical grip over top speed. Double-apex " +
    "Andretti Hairpin after a downhill braking zone, uphill braking into the Corkscrew then a blind drop: braking stability and a compliant car. Rear tyres slide on exit.",
  "watkins-glen":
    "Watkins Glen: fast and flowing with barriers close; uphill Esses at very high speed then a long straight into the Inner Loop chicane (kerbs), long loaded " +
    "Outer Loop and the Boot. High-speed stability and medium downforce; kerb compliance in the chicane.",
};

function trackId(track: string): string | null {
  const id = matchBrakingTrackId(track);
  if (id) return id;
  if (/lusail|losail|qatar/i.test(track)) return "lusail";
  if (/silverstone/i.test(track)) return "silverstone";
  return /barcelon|catalun/i.test(track) ? "barcelona" : null;
}

export function trackSetupText(track: string): string {
  const id = trackId(track);
  return id && TRACK_TEXT[id] ? `Track: ${TRACK_TEXT[id]}` : "";
}

/** Conventions du garage LMU (rFactor 2) utiles pour raisonner en crans. */
export const LMU_GARAGE_TEXT =
  "Game: Le Mans Ultimate (rFactor 2 engine). Each garage setting is an index (notch); for numeric values the shown value is " +
  "min + index × step, so +1 raises the shown number by one step (camber -1.5 deg → -1.4 deg = LESS negative camber; " +
  "toe 0.000 → a little more toe-in). Brake bias shows front:rear, and +1 on the rear brake setting moves it rearward. Index 0 is the minimum the " +
  "rules allow (for example the lowest legal tyre pressure or ride height): it cannot go lower. Garage tyre pressures are cold " +
  "pressures; they rise when the tyre heats. TC, ABS, brake bias and engine map can also be changed from the cockpit, the rest only in the garage.";

/**
 * Doctrine de réglage reconnue (sens des effets), pour que l'IA raisonne comme
 * un ingénieur. Directions générales, pas de valeurs.
 */
export const SETUP_DOCTRINE_TEXT = [
  "Setup doctrine (directions, one effect per lever):",
  "- Balance: softer front (anti-roll bar, springs) or stiffer rear = less understeer / more rotation; the reverse calms the rear.",
  "- Low-speed balance comes from mechanical settings (bars, springs, differential, dampers); high-speed balance from aero (wings, ride height, rake).",
  "- Rake: lower front or higher rear = more front aero grip at speed and less stability; less rake = more stable, more high-speed understeer. Raising the front ride height adds understeer at speed.",
  "- Rear wing: more = more rear grip and high-speed stability, more drag (slower on straights). Less = faster on straights, looser at speed.",
  "- Brake bias: forward = stable braking but front lock-ups and entry understeer; rearward = better rotation on entry but rear instability under braking.",
  "- Differential: more preload / coast locking = stability on entry and lift-off, more understeer; less = more rotation. More power locking = better traction in a straight line, more exit understeer.",
  "- Traction control: more = less wheelspin and safer exits, but slower and heats the tyres differently; reduce only if exits are clean.",
  "- Dampers: slow bump/rebound shape the weight transfer (response, pitch, roll); fast bump/rebound handle kerbs and bumps (softer fast bump = rides kerbs better).",
  "- Packers: thicker = earlier travel limit, holds the aero platform, harsher on kerbs and bumps.",
  "- Camber: more negative = more cornering grip, less braking/traction contact and more inner wear. Toe-in at the rear = stability; toe-out at the front = sharper turn-in.",
  "- Tyre pressure: higher = smaller contact patch, quicker response, less carcass flex; lower = larger contact patch, more grip up to a point, slower response, more carcass flex. Do NOT claim it warms or cools the tyre: check the measured carcass and surface temperatures. Index 0 is often already the minimum.",
  "- Cooling (radiators, brake ducts): more open = cooler, more drag. Change them only for temperatures (hot race, overheating brakes or engine) or cold brakes.",
  "- Tyre pressures and cooling need data: change them only when the driver talks about tyres, temperatures or wear.",
  "- Change the fewest settings that address the complaint; never push two settings against each other.",
].join("\n");

/** Symptôme → leviers, dans l'ordre où un ingénieur les essaie. */
export const SYMPTOM_GUIDE_TEXT = [
  "Symptom guide (try levers in this order, skip those not adjustable on this car):",
  "- Exit oversteer / wheelspin in slow corners: more TC (if the car has it) → softer rear anti-roll bar → less differential power locking → softer rear springs. Preload: more calms lift-off but can snap on power, change it with care.",
  "- Entry oversteer / rear unstable under braking: brake bias forward → more coast locking or preload → softer rear anti-roll bar → on GT3, ABS map.",
  "- Entry understeer: softer front anti-roll bar → brake bias slightly rearward if braking is stable → less preload / coast locking.",
  "- Mid-corner understeer: slow corners: softer front or stiffer rear anti-roll bar; fast corners: less rear wing or more rake.",
  "- Exit understeer: less differential power locking or preload, softer front anti-roll bar.",
  "- High-speed instability: more rear wing, less rake (front up or rear down), stiffer slow bump.",
  "- Hits the kerbs hard / unsettled on kerbs or bumps: softer fast bump (and fast rebound), softer anti-roll bars, a little more ride height.",
  "- Bottoming / scraping: more ride height, thicker packers, stiffer springs.",
  "- Lock-ups (above all without ABS): less brake pressure, bias away from the axle that locks; with ABS, a higher-intervention ABS map.",
].join("\n");
