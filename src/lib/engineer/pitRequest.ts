/**
 * Ordre de stand complet tiré d'une phrase radio (module pur).
 *
 * « Le plein, quatre mediums et pas de réparation » → trois réglages ; « mets 20… non,
 * 25 litres » → 25 ; « la moitié du réservoir », « de l'essence pour 8 tours » ;
 * « tout sauf l'essence » ; « je rentre ce tour ». Une question, une condition (« si
 * ça pleut… ») ou une phrase sur un autre pilote ne donne **aucun** ordre.
 *
 * La phrase arrive normalisée (`router.normalize` : minuscules, sans accents, nombres
 * en chiffres). Dans chaque famille (carburant, pneus, réparation), la **dernière**
 * mention l'emporte : c'est ce qui règle les corrections (« garde les pneus… non,
 * change-les »).
 *
 * Russe, polonais et néerlandais : tables voisines (`pitRequest.ru.ts`, `pitRequest.pl.ts`,
 * `pitRequest.nl.ts`).
 */

import { HOURS, LAPS, QUANTITY } from "./enough";
import { takesAway } from "./fuelLess";
import { addsMore, amountFirst, carryUnit } from "./orderAmend";
import { gallonsAsLitres, spokenLitres } from "./gallons";
import { PIT_NL } from "./pitRequest.nl";
import { PIT_PL } from "./pitRequest.pl";
import { PIT_RU } from "./pitRequest.ru";
import { announcesLaterStop, withoutLapMention } from "./pitWindow";

export type FuelOrder =
  | { kind: "full" }
  | { kind: "none" }
  | { kind: "end" }
  | { kind: "litres"; value: number }
  | { kind: "pct"; value: number }
  | { kind: "laps"; value: number }
  /** « Enlève 10 litres » : à retirer de ce qui est prévu (ordre en attente, sinon menu). */
  | { kind: "less"; value: number; unit: "l" | "pct" }
  /** « Rajoute 10 litres » : en plus de l'ordre qui attend (sans lui, la quantité seule). */
  | { kind: "more"; value: number; unit: "l" | "pct" }
  /** « La moitié suffit » : la moitié de l'ordre qui attend (jamais lu sans lui). */
  | { kind: "half" };

export type Compound = "soft" | "medium" | "hard" | "wet" | "dry";

export type Wheel = "fl" | "fr" | "rl" | "rr";

export interface TyreOrder {
  kind: "change" | "keep";
  /** Essieu (avant / arrière) ou côté (gauche / droit) ; « all » = les quatre. */
  axle: "all" | "front" | "rear" | "left" | "right";
  /** Roues nommées une à une (« avant gauche ») : l'emportent sur `axle`. */
  wheels?: Wheel[];
  compound?: Compound;
  /** « Deux pneus » sans dire lesquels : on demande l'essieu plutôt que d'en changer quatre. */
  axleUnclear?: boolean;
}

/** « 2 pneus », « two tyres » : deux roues annoncées. */
const TWO_TYRES = / (2|deux|two|dos|zwei|due|dois|duas|dve|dwie|twee) (pneus?|tyres?|tires?|neumaticos?|ruedas?|gomas?|reifen|rader|gomme|pneumatici|ruote|shiny|kolesa|pokryshki|opony|gumy|kola|banden|wielen) /;

/** Réglage du menu qu'on monte ou baisse d'un cran (aileron, grille, écopes, ratio). */
export type AdjustPart = "wing" | "frontWing" | "grille" | "ducts" | "ductsFront" | "ductsRear" | "ratio" | "pressure";

/** Unité d'une pression dite (ou déduite de sa grandeur). */
export type PressUnit = "kpa" | "bar" | "psi";

export interface AdjustOrder {
  part: AdjustPart;
  /** Pressions : roues visées (absent = les quatre). */
  wheels?: Wheel[];
  /** Pressions : unité de `value` ou de `delta` (dite, sinon déduite de la grandeur). */
  unit?: PressUnit;
  /** Pressions : écart chiffré dans une unité dite (« de 0.1 bar »), avec `dir`. */
  delta?: number;
  /** +1 = cran au-dessus dans le menu, −1 = en dessous. */
  dir?: 1 | -1;
  /** Nombre de crans (défaut 1). */
  steps?: number;
  /** Valeur visée (« aileron 7 », « ratio 0.95 »). */
  value?: number;
  /** Ratio : la valeur conseillée (mesurée en piste). */
  advised?: boolean;
}

export interface PitOrder {
  fuel?: FuelOrder;
  tyres?: TyreOrder;
  repair?: "all" | "body" | "none";
  penalty?: boolean;
  /** Aileron, grille, écopes de freins, ratio d'essence. */
  adjust?: AdjustOrder[];
  /** Le pilote annonce qu'il rentre (« je rentre », « box ce tour »). */
  box?: boolean;
}

/** Nombre de réglages demandés (la seule annonce « je rentre » n'en est pas un). */
export function orderSize(o: PitOrder | null): number {
  if (!o) return 0;
  return (o.fuel ? 1 : 0) + (o.tyres ? 1 : 0) + (o.repair ? 1 : 0) + (o.penalty ? 1 : 0) + (o.adjust?.length ?? 0);
}

export interface Lex {
  /** Question, condition, constat ou tiers : pas un ordre. */
  notOrder: RegExp;
  /** Mots de correction (« 20 non 25 »). */
  correction: string;
  full: RegExp;
  end: RegExp;
  none: RegExp;
  litres: RegExp;
  pct: RegExp;
  laps: RegExp;
  /** Fractions du réservoir → %. */
  fractions: [RegExp, number][];
  change: RegExp;
  front: RegExp;
  rear: RegExp;
  left: RegExp;
  right: RegExp;
  /** Roues une à une (« avant gauche »). */
  wheels: [Wheel, RegExp][];
  keep: RegExp;
  compounds: [Compound, RegExp][];
  repairAll: RegExp;
  repairBody: RegExp;
  repairNone: RegExp;
  penalty: RegExp;
  /** « Tout sauf X » : groupe 1 = ce qui est exclu. */
  except: RegExp;
  exceptFuel: RegExp;
  exceptTyres: RegExp;
  box: RegExp;
  /** Pièces réglables (ordre : du plus précis au plus général). */
  parts: [AdjustPart, RegExp][];
  /** Monter (plus d'aileron, fermer la grille ou les écopes) / baisser. */
  up: RegExp;
  down: RegExp;
  /** « N crans ». */
  steps: RegExp;
  /** Ratio conseillé (mesuré). */
  advised: RegExp;
  /** Pressions des pneus : nom, verbe (gonfler, dégonfler) ou unité qui ouvre l'ordre. */
  press: RegExp;
  /** Pressions : essieu avant / arrière (mot seul, dans le morceau de phrase). */
  pressFront: RegExp;
  pressRear: RegExp;
  /** Pressions : préposition d'une valeur visée (« à 165 », « to 165 », « auf 165 »). */
  pressTo: RegExp;
  /** Pressions : constat ou rappel (« les pressions sont à 165 », « rappelle-moi… »), pas un ordre. */
  pressState: RegExp;
}

/** Tables d'une langue slave (et du néerlandais) : le lexique commun, plus ce qui dépend de sa grammaire. */
export interface SlavicPit {
  lex: Lex;
  /** Tournures ramenées à une forme simple (« 25 а не 20 »), avant toute lecture. */
  prep: (norm: string) => string;
  /** Mots qui coupent une phrase en morceaux (« i », « a » : pas dans les autres langues). */
  breaks: Set<string>;
  /** Limites de proposition d'une négation. */
  clause: RegExp;
  neg: RegExp;
  /** Mots qui transmettent la négation (verbe nié, « nouveaux ») : tout autre mot l'arrête. */
  carry: RegExp;
  cancel: RegExp;
  remove: RegExp;
  fuelWord: RegExp;
}

const SLAVIC: Record<string, SlavicPit> = { ru: PIT_RU, pl: PIT_PL, nl: PIT_NL };
const slavicOf = (lang: string): SlavicPit | undefined => SLAVIC[(lang || "en").slice(0, 2).toLowerCase()];

const N = "(\\d{1,3}(?:\\.\\d+)?)";

const LEX: Record<string, Lex> = {
  fr: {
    notOrder:
      /(^| )(si|s il|s ils|quand|des que|lorsque|ca depend|est ce que|tu crois|tu penses|d apres toi|tu me conseilles|faudrait il|ou pas|ou non|il a|ils ont|elle a|le leader|mon equipier|au dernier arret|tout a l heure|comment|combien|pourquoi|quels?|quelles?|tiennent|tiendront|ca tient|ca passe|je bloque|ca bloque|je patine)( |$)|^\w+( \w+)? ou |(pluie|slicks?|secs|tendres|mediums?|durs|pneus|plein|essence) ou /,
    correction: "non|pardon|euh|plutot|enfin|attends|en fait|disons|finalement",
    full: /(^| )(le plein|fais le plein|remplis( le reservoir)?|reservoir plein|plein d (essence|energie)|a ras bord)( |$)/,
    end: /(^| )(plein jusqu a la fin|de quoi (finir|aller au bout|terminer|tenir jusqu au bout)|ce qu il faut pour (finir|terminer)|jusqu a la fin|pour finir)( |$)/,
    none: /(^| )(pas d (essence|energie)|pas de (carburant|plein|ravitaillement|ravito)|sans (essence|carburant|energie)|0 (litre|litres|essence)|(on ne )?touche(s|z)? pas (a l essence|au carburant|a l energie|au plein)|pas la peine de (mettre|remettre|rajouter) (de l essence|du carburant))( |$)/,
    litres: new RegExp(`(^| )${N} (l|litre|litres)( |$)`),
    pct: new RegExp(`(^| )${N} pour ?cent( |$)`),
    laps: new RegExp(`(^| )(pour ${N} tours?|${N} tours? d (essence|energie|carburant))( |$)`),
    fractions: [
      [/(^| )(la )?moitie (du|de|d un) (reservoir|plein)|demi plein|demi reservoir( |$)/, 50],
      [/(^| )trois quarts? (du|de|d un) reservoir( |$)/, 75],
      [/(^| )(un|1) quart (du|de|d un) reservoir( |$)/, 25],
    ],
    change:
      /(^| )((change|changer|changez|mets|mettre|monte|chausse|passe|remplace) (moi )?(les |des |4 |2 |de |du |deux )*(pneus|gommes|roues|train|neufs)|(4|2|tous les|les 2) pneus|pneus neufs|nouveaux pneus|change (les |tous les )?pneus)( |$)/,
    front: /(^| )(pneus avant|l avant|a l avant|train avant|avant seulement|que l avant|(pneus|roues|gommes|pluies?|softs?|tendres?|souples?|mediums?|durs?|inters?|slicks?) (de )?devant|les 2 avant)( |$)/,
    rear: /(^| )(pneus arriere|l arriere|a l arriere|train arriere|arriere seulement|que l arriere|(pneus|roues|gommes|pluies?|softs?|tendres?|souples?|mediums?|durs?|inters?|slicks?) (de )?derriere|les 2 arriere)( |$)/,
    left: /(^| )((pneus|roues|gommes) (du cote )?gauches?|cote gauche|la gauche seulement|que la gauche|a gauche seulement)( |$)/,
    right: /(^| )((pneus|roues|gommes) (du cote )?droits?|cote droit|la droite seulement|que la droite|a droite seulement)( |$)/,
    wheels: [["fl", /(^| )avant gauche( |$)/], ["fr", /(^| )avant droite?( |$)/], ["rl", /(^| )arriere gauche( |$)/], ["rr", /(^| )arriere droite?( |$)/]],
    keep: /(^| )(pas de pneus|garde (les |mes )?pneus|on garde (les )?pneus|ne change pas (les )?pneus|(on )?laisse (les |mes )?pneus|(change|changes|changez|changer|touche|touches|touchez|toucher|mets|mettez|monte|montez|remplace|remplacez) (surtout )?pas (a |aux |de |des |les |mes |ces |4 )*(pneus|gommes|roues)|(garde|laisse) (les |mes )?gommes|pas de gommes|memes (pneus|gommes)|aucun pneu|on ne change pas les pneus)( |$)/,
    compounds: [
      ["soft", /(^| )(tendres?|softs?|souples?|mous|molles?|pneus? soft)( |$)/],
      ["medium", /(^| )(mediums?|mediuns?)( |$)/],
      ["hard", /(^| )(durs?|hards?)( |$)/],
      ["wet", /(^| )(pluies?|pneus pluie|wets?|intermediaires?|inters?|mouilles?|pneus? (de |pour la )?pluie|pneus? mouilles?|rain)( |$)/],
      ["dry", /(^| )(slicks?|secs)( |$)/],
    ],
    repairAll: /(^| )((repare|reparer|repares|reparez|repars|repart|reparons)( moi| nous| nous)? (tout|tous|toute|toutes|le tout|la voiture|l auto|la caisse|toute la voiture|les degats|tous les degats|le chassis|la suspension|les suspensions|le moteur|la boite)|repartout|tout reparer|tout repare|reparer tout|reparation (complete|totale|generale)|reparations (completes|totales)|on repare(?! pas| rien)( tout)?|fais (les|toutes les)? reparations|fais reparer|(il )?faut reparer|(tu )?peux (tu )?reparer|on peut reparer|remets (la voiture|l auto|nous)( nous)? en etat|repare (moi |nous )?(ca|tout ca|c est tout)|(repare|reparer|reparez|repars) (moi )?(la |les )?(suspensions?|direction|transmission)|remets tout en etat)( |$)/,
    repairBody: /(^| )((repare|reparer|reparez|repars)( moi)? (juste |seulement |que )?(la )?carrosserie|carrosserie (seulement|uniquement)|que la carrosserie|juste la carrosserie|uniquement la carrosserie|(repare|reparer|reparez|repars)( moi)? (juste |seulement |que )?(l )?(aero|aerodynamique)|(juste |que |seulement )(l )?aero)( |$)/,
    repairNone: /(^| )(ne repare (rien|pas)|(repare|repares|reparez|reparer) (surtout )?(pas|rien)|touche(s|z)? pas (aux reparations|aux degats|a la carrosserie)|ne reparez (rien|pas)|ne reparer (rien|pas)|repare rien|reparer rien|pas de reparations?|aucune reparation|sans reparer|sans reparation|on ne repare (pas|rien)|on repare pas|laisse (tomber )?les reparations|laisse les degats|pas la peine de reparer|ne t occupe pas des reparations)( |$)/,
    penalty: /(^| )(purge|sers|fais) (la |ma )?penalite( |$)/,
    except: /(^| )tout sauf (l |la |le |les )?(essence|carburant|plein|energie|pneus|gommes|reparations?)( |$)/,
    exceptFuel: /essence|carburant|plein|energie/,
    exceptTyres: /pneus|gommes/,
    box: /(^| )(je rentre|je box|on box|box box|box ce tour|je m arrete|je fais (mon|un) arret|je passe au stand|je rentre ce tour)( |$)/,
    parts: [["frontWing", /(^| )aileron avant( |$)/], ["wing", /(^| )(aileron|appui)( arriere)?( |$)/], ["grille", /(^| )(grille|calandre|cache radiateur|radiateur|adhesif radiateur)( |$)/], ["ductsFront", /(^| )(ecopes?|conduits?|prises?)( de freins?| des freins)?( a l)? avant( |$)/], ["ductsRear", /(^| )(ecopes?|conduits?|prises?)( de freins?| des freins)?( a l)? arriere( |$)/], ["ducts", /(^| )(ecopes?( de freins?| des freins)?|conduits? de freins?|prises? de freins?|refroidissement des freins)( |$)/], ["ratio", /(^| )(ratio|rapport (essence|carburant))( |$)/]],
    up: /(^| )(ajoute|rajoute|plus d|plus de|monte|augmente|ferme|bouche|scotche|davantage|\+)( |$)/,
    down: /(^| )(enleve|retire|moins d|moins de|baisse|diminue|ouvre|reduis|reduit|debouche)( |$)/,
    steps: /(^| )(\d{1,2}) (crans?|clics?|points?|positions?)( |$)/,
    advised: /(^| )(conseille|recommande|mesure|bon ratio|le bon)( |$)/,
    press: /(^| )(pressions?|gonfle|gonfles|gonflez|gonfler|regonfle|degonfle|degonfles|degonflez|degonfler|kpa|bars?|psi)( |$)/,
    pressFront: /(^| )(avant|devant)( |$)/,
    pressRear: /(^| )(arriere|derriere)( |$)/,
    pressTo: /^(a|au|sur|vers)$/,
    pressState: /(^| )(sont|est|etaient|etait|montent|baissent|restent|ont|font|rappelle|rappelles|previens|minutes?|secondes?|tours?)( |$)/,
  },
  en: {
    notOrder:
      /(^| )(if|when|whenever|depends|do you think|should i|would you|what if|or not|he has|she has|they have|the leader|my teammate|last stop)( |$)|^(how|what|why|will|do|does|are|is|can|could|which) |(wets?|slicks?|softs?|mediums?|hards?|tyres|tires|fuel) or /,
    correction: "no|sorry|i mean|rather|actually|make it|make that|wait",
    full: /(^| )(fill (it |her |the tank )?up|full tank|fill the tank|brim it|top it up)( |$)/,
    end: /(^| )((fuel|energy) (to|for) the (end|finish)|enough to finish|fuel to finish|to the end|to the finish)( |$)/,
    none: /(^| )(no (fuel|gas|energy|refuel(ling)?)|don t (add|put) (any )?(fuel|gas|energy)|zero fuel|skip (the )?fuel|don t touch the (fuel|gas|energy)|leave the fuel)( |$)/,
    litres: new RegExp(`(^| )${N} (l|litre|litres|liter|liters)( |$)`),
    pct: new RegExp(`(^| )${N} (percent|per cent)( |$)`),
    laps: new RegExp(`(^| )((fuel|energy)? ?for ${N} laps?|${N} laps? of (fuel|energy))( |$)`),
    fractions: [
      [/(^| )half (a |the )?tank( |$)/, 50],
      [/(^| )three quarters? (of )?(a |the )?tank( |$)/, 75],
      [/(^| )(a |one )?quarter (of )?(a |the )?tank( |$)/, 25],
    ],
    change:
      /(^| )((change|fit|put on|bolt on|give me) (the |new |fresh |4 |all )*(tyres|tires|softs?|mediums?|hards?|wets?|inters?|slicks?)|(4|four) (new |fresh )?(tyres|tires)|new (tyres|tires)|fresh (tyres|tires))( |$)/,
    front: /(^| )(front (tyres|tires)|fronts|front only|only the front)( |$)/,
    rear: /(^| )(rear (tyres|tires)|rears|rear only|only the rear)( |$)/,
    left: /(^| )(left (side|tyres|tires|ones)|left side only|lefts)( |$)/,
    right: /(^| )(right (side|tyres|tires|ones)|right side only|rights)( |$)/,
    wheels: [["fl", /(^| )(front left|left front)( |$)/], ["fr", /(^| )(front right|right front)( |$)/], ["rl", /(^| )(rear left|left rear)( |$)/], ["rr", /(^| )(rear right|right rear)( |$)/]],
    keep: /(^| )(no (tyres|tires|tyre change|tire change)|keep (the |my )?(tyres|tires)|same (tyres|tires)|don t change (the )?(tyres|tires)|leave (the |my )?(tyres|tires)|don t (touch|swap|replace|change|fit) (the |my |any |new )*(tyres|tires))( |$)/,
    compounds: [
      ["soft", /(^| )(softs?|softer)( |$)/],
      ["medium", /(^| )mediums?( |$)/],
      ["hard", /(^| )hards?( |$)/],
      ["wet", /(^| )(wets?|rains?|rain (tyres|tires)|inters?|intermediates?|full wets?)( |$)/],
      ["dry", /(^| )(slicks?|dry (tyres|tires))( |$)/],
    ],
    repairAll: /(^| )((repair|fix) (everything|all|it all|it|it up|the car|the damage|all the damage|her up)|full repairs?|do (the |all the )?repairs|repairs please|(repair|fix) (the )?suspension|suspension (repair|fix)|patch (it|her) up)( |$)/,
    repairBody: /(^| )((repair|fix) (the |just the |only the )?bodywork|bodywork only|just the bodywork|(repair|fix) (just |only )?the aero|aero only|just the aero)( |$)/,
    repairNone: /(^| )(no repairs?|don t (repair|fix)( anything| it)?|skip (the )?repairs?|leave the (damage|repairs?)|don t touch the (damage|repairs?|bodywork)|no fixing)( |$)/,
    penalty: /(^| )(serve (the |my )?penalty)( |$)/,
    except: /(^| )(everything|all) (but|except) (the )?(fuel|gas|energy|tyres|tires|repairs?)( |$)/,
    exceptFuel: /fuel|gas|energy/,
    exceptTyres: /tyres|tires/,
    box: /(^| )(box (this lap|box)|i m (boxing|pitting|coming in)|pitting this lap|coming in this lap|box now)( |$)/,
    parts: [["frontWing", /(^| )front wing( |$)/], ["wing", /(^| )(rear wing|wing|downforce)( |$)/], ["grille", /(^| )(grille|grill|radiator( cover| tape)?|rad tape)( |$)/], ["ductsFront", /(^| )front (brake )?ducts?( |$)/], ["ductsRear", /(^| )rear (brake )?ducts?( |$)/], ["ducts", /(^| )(brake ducts?|ducts|brake cooling)( |$)/], ["ratio", /(^| )(fuel )?ratio( |$)/]],
    up: /(^| )(add|more|increase|raise|up|close|tape( up)?|plus)( |$)/,
    down: /(^| )(remove|less|reduce|decrease|lower|down|open|take off|minus)( |$)/,
    steps: /(^| )(\d{1,2}) (clicks?|steps?|notches?|positions?)( |$)/,
    advised: /(^| )(recommended|advised|measured|suggested|right one|correct)( |$)/,
    press: /(^| )(pressures?|inflate|deflate|kpa|bars?|psi)( |$)/,
    pressFront: /(^| )(front|fronts)( |$)/,
    pressRear: /(^| )(rear|rears|back)( |$)/,
    pressTo: /^(to|at|on)$/,
    pressState: /(^| )(are|is|were|was|went|rising|dropping|climbing|have|remind|minutes?|seconds?|laps?)( |$)/,
  },
  es: {
    notOrder:
      /(^| )(si|cuando|depende|crees que|deberia|o no|el lider|mi companero|ha parado|tiene|como|cuanto|cuantos|cuales|aguantan|aguantaran|por que)( |$)|(lluvia|slicks?|blandos|medios|duros|neumaticos|gasolina) o /,
    correction: "no|perdon|mejor|digo|espera",
    full: /(^| )(llena(lo)?( el deposito)?|deposito lleno|el lleno|a tope|lleno de (gasolina|combustible))( |$)/,
    end: /(^| )((gasolina|combustible|energia) (hasta|para) el final|para terminar|hasta el final)( |$)/,
    none: /(^| )(sin (gasolina|combustible|energia)|no (pongas|eches|anadas) (gasolina|combustible|energia)|nada de (gasolina|combustible)|no toques (la gasolina|el combustible|la energia))( |$)/,
    litres: new RegExp(`(^| )${N} (l|litro|litros)( |$)`),
    pct: new RegExp(`(^| )${N} por ?ciento( |$)`),
    laps: new RegExp(`(^| )((gasolina|combustible|energia )?para ${N} vueltas?|${N} vueltas? de (gasolina|combustible|energia))( |$)`),
    fractions: [
      [/(^| )(medio deposito|(la )?mitad del deposito)( |$)/, 50],
      [/(^| )tres cuartos (de|del) deposito( |$)/, 75],
      [/(^| )(un|1) cuarto (de|del) deposito( |$)/, 25],
    ],
    change:
      /(^| )((cambia|pon|ponme|monta) (los |unos |4 )?(neumaticos|ruedas|gomas|blandos|medios|duros|de lluvia)|(4|cuatro) (neumaticos|ruedas|gomas)|neumaticos nuevos|ruedas nuevas)( |$)/,
    front: /(^| )(neumaticos delanteros|ruedas delanteras|solo delante|delanteros)( |$)/,
    rear: /(^| )(neumaticos traseros|ruedas traseras|solo detras|traseros)( |$)/,
    left: /(^| )((neumaticos|ruedas) (del lado )?izquierd[oa]s|lado izquierdo|solo (la )?izquierda)( |$)/,
    right: /(^| )((neumaticos|ruedas) (del lado )?derech[oa]s|lado derecho|solo (la )?derecha)( |$)/,
    wheels: [["fl", /(^| )delanter[oa] izquierd[oa]( |$)/], ["fr", /(^| )delanter[oa] derech[oa]( |$)/], ["rl", /(^| )traser[oa] izquierd[oa]( |$)/], ["rr", /(^| )traser[oa] derech[oa]( |$)/]],
    keep: /(^| )(sin neumaticos|(no (cambies|cambiar|toques|tocar|montes|pongas|quites) (los |las |mis )?(neumaticos|ruedas|gomas))|mismos neumaticos|deja (los |las |mis )?(neumaticos|ruedas|gomas)|manten (los |las )?(neumaticos|ruedas|gomas)|nada de neumaticos)( |$)/,
    compounds: [
      ["soft", /(^| )(blandos?|blandas?|suaves?|softs?)( |$)/],
      ["medium", /(^| )(medios|medianos|mediums?)( |$)/],
      ["hard", /(^| )(duros|hards?)( |$)/],
      ["wet", /(^| )(de lluvia|lluvia|de agua|mojados?|wets?|intermedios?)( |$)/],
      ["dry", /(^| )(slicks?|secos)( |$)/],
    ],
    repairAll: /(^| )((repara|reparar|reparame|arregla|arreglar|arreglame)(lo)? (todo|el coche|los danos|el auto)|reparalo todo|arreglalo todo|reparacion (completa|total)|(repara|reparar|arregla|arreglar) (la )?suspension|arreglalo todo)( |$)/,
    repairBody: /(^| )((repara|reparar|arregla) (solo )?(la )?carroceria|solo (la )?carroceria|(repara|arregla) solo (la )?aerodinamica|solo (la )?aerodinamica|solo el aero)( |$)/,
    repairNone: /(^| )(sin reparacion(es)?|no (repares|reparar|arregles|arreglar|repararemos)( nada)?|no toques los danos|nada de reparaciones|ninguna reparacion)( |$)/,
    penalty: /(^| )(cumple|sirve) (la |mi )?penalizacion( |$)/,
    except: /(^| )todo menos (la |el |los )?(gasolina|combustible|energia|neumaticos|ruedas|reparacion(es)?)( |$)/,
    exceptFuel: /gasolina|combustible|energia/,
    exceptTyres: /neumaticos|ruedas/,
    box: /(^| )(entro|paro esta vuelta|box esta vuelta|entro en boxes|voy a boxes)( |$)/,
    parts: [["frontWing", /(^| )aleron delantero( |$)/], ["wing", /(^| )(aleron( trasero)?|carga aerodinamica)( |$)/], ["grille", /(^| )(rejilla|radiador|cinta del radiador)( |$)/], ["ductsFront", /(^| )(conductos?|tomas?) de (los )?frenos? delanter[oa]s?( |$)/], ["ductsRear", /(^| )(conductos?|tomas?) de (los )?frenos? traser[oa]s?( |$)/], ["ducts", /(^| )((conductos?|tomas?) de (los )?frenos?|refrigeracion de frenos)( |$)/], ["ratio", /(^| )(ratio|relacion de combustible)( |$)/]],
    up: /(^| )(anade|agrega|pon mas|mas|sube|aumenta|cierra|tapa)( |$)/,
    down: /(^| )(quita|menos|baja|reduce|disminuye|abre)( |$)/,
    steps: /(^| )(\d{1,2}) (clics?|pasos?|puntos?|posiciones?)( |$)/,
    advised: /(^| )(recomendad[oa]|aconsejad[oa]|medid[oa]|correct[oa])( |$)/,
    press: /(^| )(presion|presiones|infla|inflar|inflame|desinfla|desinflar|kpa|bar|bares|psi)( |$)/,
    pressFront: /(^| )(delantera|delanteras|delantero|delanteros|delante)( |$)/,
    pressRear: /(^| )(trasera|traseras|trasero|traseros|detras|atras)( |$)/,
    pressTo: /^(a)$/,
    pressState: /(^| )(estan|son|suben|bajan|tienen|recuerdame|recuerda|minutos?|segundos?|vueltas?)( |$)/,
  },
  de: {
    notOrder:
      /(^| )(wenn|falls|kommt drauf an|meinst du|sollte ich|oder nicht|er hat|sie hat|der fuhrende|mein teamkollege|wie|was|warum|wieviel|wie viel|halten|reicht)( |$)| oder /,
    correction: "nein|sorry|besser|ich meine|eher|warte|lieber|doch|eigentlich",
    full: /(^| )(volltanken|voll tanken|tank voll|voller tank|auffullen|mach voll)( |$)/,
    end: /(^| )((sprit|benzin|energie) bis (zum )?(ende|schluss)|bis ins ziel|bis zum ende)( |$)/,
    none: /(^| )(kein (sprit|benzin|kraftstoff)|keine energie|nicht tanken|ohne (sprit|benzin))( |$)/,
    litres: new RegExp(`(^| )${N} (l|liter)( |$)`),
    pct: new RegExp(`(^| )${N} prozent( |$)`),
    laps: new RegExp(`(^| )((sprit|benzin|energie )?fur ${N} runden?|${N} runden? (sprit|benzin|energie))( |$)`),
    fractions: [
      [/(^| )(halber tank|halb voll|halben tank)( |$)/, 50],
      [/(^| )(dreiviertel|drei viertel) tank( |$)/, 75],
      [/(^| )(viertel tank|ein viertel tank)( |$)/, 25],
    ],
    change:
      /(^| )((wechsel|wechsle|zieh|gib mir|montier) (die |neue |4 |vier )*(reifen|softs?|mediums?|weiche|harte|regenreifen)|(4|vier) (neue )?reifen|neue reifen|reifen wechseln|frische reifen)( |$)/,
    front: /(^| )(vorderreifen|reifen vorne|nur vorne|vorne)( |$)/,
    rear: /(^| )(hinterreifen|reifen hinten|nur hinten|hinten)( |$)/,
    left: /(^| )(linke (seite|reifen)|reifen links|nur links)( |$)/,
    right: /(^| )(rechte (seite|reifen)|reifen rechts|nur rechts)( |$)/,
    wheels: [["fl", /(^| )(vorne links|links vorne)( |$)/], ["fr", /(^| )(vorne rechts|rechts vorne)( |$)/], ["rl", /(^| )(hinten links|links hinten)( |$)/], ["rr", /(^| )(hinten rechts|rechts hinten)( |$)/]],
    keep: /(^| )(keine reifen|(reifen|rader) behalten|behalt(e|en)? (die |meine )?(reifen|rader)|reifen (drauf )?lassen|gleiche reifen|reifen bleiben|keinen reifenwechsel|(die |meine )?(reifen|rader) nicht (wechseln|tauschen|anfassen|andern)|(wechsel|wechsle|tausch|tausche|andere|andre) (die |meine )?(reifen|rader) nicht|fass (die |meine )?(reifen|rader) nicht an|lass (die |meine )?(reifen|rader)( drauf| dran)?)( |$)/,
    compounds: [
      ["soft", /(^| )(weich|weiche[n]?|softreifen|softs?)( |$)/],
      ["medium", /(^| )(mittel|mittlere[n]?|mediums?)( |$)/],
      ["hard", /(^| )(hart|harte[n]?|hards?)( |$)/],
      ["wet", /(^| )(regenreifen|regen|nassreifen|wets?|intermediates?)( |$)/],
      ["dry", /(^| )(slicks?|trockenreifen)( |$)/],
    ],
    repairAll: /(^| )(alles (reparieren|flicken)|(repariere|reparier|reparieren) (alles|das auto|den schaden|die schaden)|komplett reparieren|voll reparieren|schaden reparieren|komplette reparatur|(die )?aufhangung reparieren|(repariere|reparier) die aufhangung|fahrwerk reparieren|alles flicken)( |$)/,
    repairBody: /(^| )((nur )?karosserie reparieren|nur (die )?karosserie|nur (die )?aero(dynamik)?( reparieren)?)( |$)/,
    repairNone: /(^| )(keine reparatur(en)?|nicht reparieren|nichts reparieren|ohne reparatur|(repariere|reparier|reparieren) (das auto |den wagen |den schaden |die karosserie )?(nicht|nichts))( |$)/,
    penalty: /(^| )strafe (absitzen|abbussen|antreten)( |$)/,
    except: /(^| )alles ausser (dem |den |die |der )?(sprit|benzin|energie|reifen|reparatur(en)?)( |$)/,
    exceptFuel: /sprit|benzin|energie/,
    exceptTyres: /reifen/,
    box: /(^| )(ich komme rein|box diese runde|ich gehe in die box|box box)( |$)/,
    parts: [["frontWing", /(^| )frontflugel( |$)/], ["wing", /(^| )(heckflugel|flugel|abtrieb)( |$)/], ["grille", /(^| )(kuhlergrill|kuhlerabdeckung|kuhler|grill|tape am kuhler)( |$)/], ["ductsFront", /(^| )(vordere bremsbeluftung|bremsbeluftung vorne|bremskuhlung vorne)( |$)/], ["ductsRear", /(^| )(hintere bremsbeluftung|bremsbeluftung hinten|bremskuhlung hinten)( |$)/], ["ducts", /(^| )(bremsbeluftung|bremskuhlung|bremsschachte?)( |$)/], ["ratio", /(^| )(ratio|kraftstoffverhaltnis|sprit verhaltnis)( |$)/]],
    up: /(^| )(mehr|erhohe|erhohen|hoch|zu|schliess|schliessen|zukleben|abkleben)( |$)/,
    down: /(^| )(weniger|reduziere|reduzieren|runter|weg|auf|offne|offnen|ab)( |$)/,
    steps: /(^| )(\d{1,2}) (klicks?|stufen?|raster|schritte?)( |$)/,
    advised: /(^| )(empfohlen\w*|gemessen\w*|richtig\w*)( |$)/,
    press: /(^| )(reifendruck|reifendrucke|luftdruck|druck|drucke|aufpumpen|kpa|bar|psi)( |$)/,
    pressFront: /(^| )(vorne|vorderen|vordere|vorderachse)( |$)/,
    pressRear: /(^| )(hinten|hinteren|hintere|hinterachse)( |$)/,
    pressTo: /^(auf)$/,
    pressState: /(^| )(sind|ist|waren|war|steigen|fallen|haben|erinnere|erinner|minuten?|sekunden?|runden?)( |$)/,
  },
  it: {
    notOrder:
      /(^| )(se|quando|dipende|pensi che|dovrei|o no|lui ha|lei ha|il leader|il mio compagno|come|quanto|quante|quali|reggono|durano|dureranno|perche)( |$)|(rain|slick|morbide|medie|dure|gomme|benzina) o /,
    correction: "no|scusa|anzi|cioe|meglio|aspetta",
    full: /(^| )(il pieno|fai il pieno|serbatoio pieno|riempi( il serbatoio)?)( |$)/,
    end: /(^| )((benzina|carburante|energia) fino alla fine|per finire|fino alla fine)( |$)/,
    none: /(^| )(niente (benzina|carburante|energia)|senza (benzina|carburante|energia)|non (mettere|aggiungere) (benzina|carburante)|non toccare (la benzina|il carburante|l energia))( |$)/,
    litres: new RegExp(`(^| )${N} (l|litro|litri)( |$)`),
    pct: new RegExp(`(^| )${N} per ?cento( |$)`),
    laps: new RegExp(`(^| )((benzina|carburante|energia )?per ${N} giri|${N} giri di (benzina|carburante|energia))( |$)`),
    fractions: [
      [/(^| )(mezzo serbatoio|meta serbatoio)( |$)/, 50],
      [/(^| )tre quarti di serbatoio( |$)/, 75],
      [/(^| )(un|1) quarto di serbatoio( |$)/, 25],
    ],
    change:
      /(^| )((cambia|metti|montami|monta) (le |delle |4 )?(gomme|pneumatici|morbide|medie|dure|rain)|(4|quattro) gomme|gomme nuove|pneumatici nuovi)( |$)/,
    front: /(^| )(gomme anteriori|anteriori|solo davanti)( |$)/,
    rear: /(^| )(gomme posteriori|posteriori|solo dietro)( |$)/,
    left: /(^| )((gomme|ruote) (di )?sinistr[ae]|lato sinistro|solo (a )?sinistra)( |$)/,
    right: /(^| )((gomme|ruote) (di )?destr[ae]|lato destro|solo (a )?destra)( |$)/,
    wheels: [["fl", /(^| )anteriore sinistr[ao]( |$)/], ["fr", /(^| )anteriore destr[ao]( |$)/], ["rl", /(^| )posteriore sinistr[ao]( |$)/], ["rr", /(^| )posteriore destr[ao]( |$)/]],
    keep: /(^| )(niente gomme|tieni le gomme|stesse gomme|non (cambiare|cambi|toccare|tocchi|montare|mettere|sostituire) (le |mie |i |gli )*(gomme|pneumatici|ruote)|lascia (le gomme|i pneumatici|gli pneumatici)|mantieni le gomme)( |$)/,
    compounds: [
      ["soft", /(^| )(morbide|morbida|morbidi|softs?)( |$)/],
      ["medium", /(^| )(medie|media|medi|mediums?)( |$)/],
      ["hard", /(^| )(dure|dura|duri|hards?)( |$)/],
      ["wet", /(^| )(rain|da pioggia|pioggia|da bagnato|bagnato|wets?|intermedie)( |$)/],
      ["dry", /(^| )(slick|da asciutto|asciutte)( |$)/],
    ],
    repairAll: /(^| )((ripara|riparare|riparami|aggiusta|aggiustami|sistema) (tutto|la macchina|l auto|i danni)|riparazione (completa|totale)|(ripara|riparare|aggiusta|sistema) (la sospensione|le sospensioni)|sistema tutto)( |$)/,
    repairBody: /(^| )((ripara|riparare) (solo )?(la )?carrozzeria|solo (la )?carrozzeria|(ripara|sistema) solo (l )?aero(dinamica)?|solo (l )?aero(dinamica)?)( |$)/,
    repairNone: /(^| )(niente riparazioni|non (riparare|ripari|aggiustare)( niente| nulla)?|non toccare i danni|nessuna riparazione|senza riparazioni?)( |$)/,
    penalty: /(^| )sconta (la )?penalita( |$)/,
    except: /(^| )tutto tranne (la |il |le |i )?(benzina|carburante|energia|gomme|pneumatici|riparazioni?)( |$)/,
    exceptFuel: /benzina|carburante|energia/,
    exceptTyres: /gomme|pneumatici/,
    box: /(^| )(rientro|box questo giro|mi fermo|entro ai box)( |$)/,
    parts: [["frontWing", /(^| )ala anteriore( |$)/], ["wing", /(^| )(alettone|ala posteriore|ala|carico)( |$)/], ["grille", /(^| )(griglia|radiatore|nastro (sul )?radiatore)( |$)/], ["ductsFront", /(^| )(prese|condotti) (dei )?freni anterior[ei]( |$)/], ["ductsRear", /(^| )(prese|condotti) (dei )?freni posterior[ei]( |$)/], ["ducts", /(^| )((prese|condotti) (dei )?freni|raffreddamento freni)( |$)/], ["ratio", /(^| )(ratio|rapporto (benzina|carburante))( |$)/]],
    up: /(^| )(aggiungi|piu|aumenta|alza|chiudi|tappa)( |$)/,
    down: /(^| )(togli|meno|riduci|abbassa|diminuisci|apri)( |$)/,
    steps: /(^| )(\d{1,2}) (click|scatti|punti|posizioni|passi)( |$)/,
    advised: /(^| )(consigliat[oa]|misurat[oa]|giust[oa])( |$)/,
    press: /(^| )(pressione|pressioni|gonfia|gonfiare|sgonfia|sgonfiare|kpa|bar|psi)( |$)/,
    pressFront: /(^| )(anteriore|anteriori|davanti)( |$)/,
    pressRear: /(^| )(posteriore|posteriori|dietro)( |$)/,
    pressTo: /^(a|su)$/,
    pressState: /(^| )(sono|stanno|salgono|scendono|hanno|ricordami|ricorda|minuti|minuto|secondi|giri)( |$)/,
  },
  // Portugais du Brésil (« bota », « põe » → « poe », « tô entrando » → « to entrando »).
  pt: {
    notOrder:
      /(^| )(se|quando|depende|voce acha|acha que|devo|deveria|ou nao|ele tem|ela tem|eles tem|o lider|meu companheiro|na ultima parada|como|quanto|quantos|quantas|quais|aguentam|aguenta|vao aguentar|por que|porque)( |$)|(chuva|slicks?|macios|medios|duros|pneus|combustivel|gasolina) ou /,
    correction: "nao|desculpa|perdao|quer dizer|melhor|digo|espera|alias",
    full: /(^| )(enche o (tanque|deposito)|enche|(tanque|deposito) cheio|(completa|atesta|ateste|atestar) o (tanque|deposito)|atesta|ateste|atestar|abastece tudo|enche de (gasolina|combustivel))( |$)/,
    end: /(^| )((combustivel|gasolina|energia) (ate|para|pra) o (fim|final)|pra terminar|para terminar|ate o fim|ate o final|o suficiente pra terminar)( |$)/,
    none: /(^| )(sem (combustivel|gasolina|energia)|nao (coloca|coloque|poe|bota) (combustivel|gasolina|energia)|nada de (combustivel|gasolina)|0 (litro|litros|combustivel|gasolina)|nao abastece|nao (mexe|mexa|mexas|toca|toque) (no combustivel|na gasolina|na energia))( |$)/,
    litres: new RegExp(`(^| )${N} (l|litro|litros)( |$)`),
    pct: new RegExp(`(^| )${N} por ?cento( |$)`),
    laps: new RegExp(`(^| )(((combustivel|gasolina|energia) )?(para|pra) ${N} voltas?|${N} voltas? de (combustivel|gasolina|energia))( |$)`),
    fractions: [
      [/(^| )(meio (tanque|deposito)|(a )?metade do (tanque|deposito))( |$)/, 50],
      // « três » arrive déjà en chiffre (normalisation).
      [/(^| )(3|tres) quartos (de|do) (tanque|deposito)( |$)/, 75],
      [/(^| )(um|1) quarto (de|do) (tanque|deposito)( |$)/, 25],
    ],
    change:
      /(^| )((troca|trocar|troque|muda|mudar|mude|mete|meter|meta|substitui|substituir|coloca|coloque|bota|poe|monta) (os |uns |4 |2 )?(pneus|rodas|borrachas|macios|medios|duros|de chuva|slicks?)|(4|2) pneus|pneus novos|rodas novas|jogo novo)( |$)/,
    front: /(^| )(pneus dianteiros|rodas dianteiras|dianteiros|so na frente|so os da frente|so a frente)( |$)/,
    rear: /(^| )(pneus traseiros|rodas traseiras|traseiros|so atras|so os de tras|so a traseira)( |$)/,
    left: /(^| )((pneus|rodas) (do lado )?esquerdos?|lado esquerdo|so (o lado )?esquerdo|so a esquerda)( |$)/,
    right: /(^| )((pneus|rodas) (do lado )?direitos?|lado direito|so (o lado )?direito|so a direita)( |$)/,
    wheels: [["fl", /(^| )dianteir[oa] esquerd[oa]( |$)/], ["fr", /(^| )dianteir[oa] direit[oa]( |$)/], ["rl", /(^| )traseir[oa] esquerd[oa]( |$)/], ["rr", /(^| )traseir[oa] direit[oa]( |$)/]],
    keep: /(^| )(sem pneus|nao (troca|troque|trocar|trocas|muda|mude|mudes|coloca|coloque|poe|ponhas) (os |meus )*pneus|nao (mexe|mexa|mexas|mexer|toca|toque|toques) (nos|em|aos) pneus|mesmos pneus|deixa os pneus|mantem os pneus|mantenha os pneus|sem troca de pneus|nada de pneus)( |$)/,
    compounds: [
      ["soft", /(^| )(macios?|macias?|softs?)( |$)/],
      ["medium", /(^| )(medios?|mediums?)( |$)/],
      ["hard", /(^| )(duros?|duras?|hards?)( |$)/],
      ["wet", /(^| )(de chuva|chuva|molhados?|wets?|intermediarios?|inters?)( |$)/],
      ["dry", /(^| )(slicks?|secos|de seco|pista seca)( |$)/],
    ],
    repairAll: /(^| )((conserta|consertar|conserte|repara|reparar|repare|arruma|arrumar|arrume) (tudo|o carro|os danos|todos os danos|a suspensao|o motor|o cambio)|reparo (completo|total)|reparos completos|faz os reparos|(conserta|repara|arruma) a suspensao|(conserta|repara|arruma) a suspencao|deixa (o carro )?novo)( |$)/,
    repairBody: /(^| )((conserta|consertar|repara|reparar|arruma) (so |somente |apenas )?(a )?(carroceria|lataria)|so (a )?(carroceria|lataria)|apenas (a )?(carroceria|lataria)|(conserta|repara|arruma) (so |apenas )?a aerodinamica|so a aerodinamica|so o aero)( |$)/,
    repairNone: /(^| )(sem reparos?|sem conserto|nao (conserta|repara|conserte|repare|repares|reparar|consertar|arruma|arrume)( nada)?|nao (mexe|mexa|mexas) nos danos|nenhum reparo|nada de reparos?|deixa os danos)( |$)/,
    penalty: /(^| )(cumpre|cumprir|paga|pagar) (a |minha )?(penalidade|punicao)( |$)/,
    except: /(^| )tudo menos (o |a |os )?(combustivel|gasolina|energia|pneus|rodas|reparos?)( |$)/,
    exceptFuel: /combustivel|gasolina|energia/,
    exceptTyres: /pneus|rodas/,
    box: /(^| )(to entrando|estou entrando|vou entrar|entro nessa volta|entro nesta volta|box nessa volta|box nesta volta|paro nessa volta|paro nesta volta|box box|vou pro box|vou para o box)( |$)/,
    parts: [["frontWing", /(^| )(asa dianteira|aerofolio dianteiro)( |$)/], ["wing", /(^| )(asa( traseira)?|aerofolio( traseiro)?|downforce|pressao aerodinamica)( |$)/], ["grille", /(^| )(grade|radiador|fita (no |do )?radiador)( |$)/], ["ductsFront", /(^| )(dutos?|entradas?) de (ar )?(dos )?freios? dianteir[oa]s?( |$)/], ["ductsRear", /(^| )(dutos?|entradas?) de (ar )?(dos )?freios? traseir[oa]s?( |$)/], ["ducts", /(^| )((dutos?|entradas?) de (ar )?(dos )?freios?|refrigeracao (dos )?freios?)( |$)/], ["ratio", /(^| )(ratio|relacao de combustivel|taxa de combustivel)( |$)/]],
    up: /(^| )(adiciona|acrescenta|mais|aumenta|sobe|fecha|tampa)( |$)/,
    down: /(^| )(tira|menos|reduz|reduza|baixa|abaixa|diminui|abre)( |$)/,
    steps: /(^| )(\d{1,2}) (cliques?|clicks?|passos?|pontos?|posicoes|posicao|niveis|nivel)( |$)/,
    advised: /(^| )(recomendad[oa]|aconselhad[oa]|medid[oa]|cert[oa]|corret[oa])( |$)/,
    press: /(^| )(pressao|pressoes|calibragem|calibra|calibre|calibrar|esvazia|esvaziar|kpa|bar|bares|psi)( |$)/,
    pressFront: /(^| )(dianteira|dianteiras|dianteiro|dianteiros|frente)( |$)/,
    pressRear: /(^| )(traseira|traseiras|traseiro|traseiros|tras|atras)( |$)/,
    pressTo: /^(a|para|pra|em)$/,
    pressState: /(^| )(estao|sao|sobem|caem|tem|lembra|lembre|lembrar|minutos?|segundos?|voltas?)( |$)/,
  },
};

/** Motifs d'une langue (le routeur reprend ceux des réparations). */
export const lexOf = (lang: string): Lex => slavicOf(lang)?.lex ?? LEX[lang.slice(0, 2).toLowerCase()] ?? LEX.en;

/** « 20 non 25 litres » → « 25 litres » (la dernière valeur dite l'emporte). */
export function dropCorrections(norm: string, lang: string): string {
  const w = lexOf(lang).correction;
  const re = new RegExp(`(^| )\\d{1,3}(?:\\.\\d+)?( \\w+)? (?:${w})(?: (?:${w}))* (?=\\d)`, "g");
  const keepUnit = new RegExp(`(^| )\\d{1,3}(?:\\.\\d+)? (l|litres?|liters?|litros?|liter|litri|gallons?|percent|prozent|pour cent|por ciento|por cento|per cento|tours?|laps?|vueltas?|runden?|giri|voltas?) (?:${w})(?: (?:${w}))* (\\d{1,3}(?:\\.\\d+)?)$`, "g");
  let out = slavicOf(lang)?.prep(norm) ?? norm;
  for (let i = 0; i < 3; i++) {
    // « 30 litres, non en fait 35 » : le nouveau chiffre garde l'unité du premier.
    const next = out.replace(keepUnit, "$1$3 $2").replace(re, "$1");
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Position de la dernière occurrence d'un motif (-1 si absent). */
function lastAt(norm: string, re: RegExp): number {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let at = -1;
  for (const m of norm.matchAll(g)) at = m.index ?? at;
  return at;
}

/** Refus juste avant un ordre de réparer (« don't repair the car », « non riparare la macchina »)… */
const REPAIR_NOT_BEFORE = /(^| )(don t|dont|do not|never|non|nao|niet|no (me|lo|la|el)) ?$/;
/** … ou juste après, en allemand et en néerlandais (« repariere das Auto nicht », « repareer de auto niet »). */
const REPAIR_NOT_AFTER = /^ ?(bitte |maar )?(nicht|niet)( |$)/;

/** Langues slaves : la négation des réparations est déjà dans leurs motifs. */
const ownRepairNeg = (lang: string) => !!slavicOf(lang) && !/^nl/i.test(lang);

/** L'ordre de réparer trouvé à `at` est-il nié ? Le russe et le polonais ont leur propre règle. */
function repairRefused(norm: string, re: RegExp, at: number): boolean {
  const hit = new RegExp(re.source, re.flags.replace("g", "")).exec(norm.slice(at))?.[0] ?? "";
  return REPAIR_NOT_BEFORE.test(norm.slice(0, at)) || REPAIR_NOT_AFTER.test(norm.slice(at + hit.trimEnd().length));
}

function lastMatch(norm: string, re: RegExp): RegExpExecArray | null {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let last: RegExpExecArray | null = null;
  for (const m of norm.matchAll(g)) last = m as RegExpExecArray;
  return last;
}

/** Premier nombre capturé d'une correspondance. */
function numberIn(m: RegExpExecArray | null): number | null {
  if (!m) return null;
  for (const g of m.slice(1)) if (g && /^\d/.test(g)) return Number(g);
  return null;
}

/** Mots qui coupent une phrase en morceaux (« aileron plus un et grille moins »). */
const ANY_BREAK = new Set(["et", "and", "y", "und", "e", "puis", "then", "luego", "dann", "poi", "depois", "~"]);

const breaksOf = (L: Lex): Set<string> => Object.values(SLAVIC).find((s) => s.lex === L)?.breaks ?? ANY_BREAK;

/** Ratio dit en morceaux : « 0.95 », « 0 virgule 95 », « 0 95 ». */
const RATIO_NUM = /(^| )(\d)(?:\.(\d{1,3})| (?:virgule|point|coma|komma|punto|virgola|virgula|ponto|dot|przecinek|kropka|zapyataya|tochka|tselykh) (\d{1,3})| (\d{2,3}))?( |$)/;

/**
 * Réglages « à crans » d'une phrase : pour chaque pièce nommée, le sens (monter /
 * baisser), le nombre de crans ou une valeur visée, pris dans son morceau de phrase.
 * `rest` = la phrase sans ces morceaux (pour la lecture des pneus et du carburant).
 */
export function parseAdjust(norm: string, L: Lex): { list: AdjustOrder[]; rest: string } {
  const CLAUSE_BREAK = breaksOf(L);
  const toks = norm.split(" ");
  const used = new Array<boolean>(toks.length).fill(false);
  const list: AdjustOrder[] = [];
  parsePressures(norm, toks, used, L, list);
  for (const [part, re] of L.parts) {
    const g = new RegExp(re.source, "g");
    for (const m of norm.matchAll(g)) {
      // Position en mots de la correspondance (le groupe 1 est l'espace de tête).
      const startCh = (m.index ?? 0) + (m[1] ? m[1].length : 0);
      const text = m[0].trim();
      const start = norm.slice(0, startCh).split(" ").filter(Boolean).length;
      const end = start + text.split(" ").length; // exclusif
      if (used.slice(start, end).some(Boolean)) continue;
      // Morceau de phrase autour de la pièce, jusqu'aux mots de liaison.
      let a = start;
      while (a > 0 && !CLAUSE_BREAK.has(toks[a - 1]) && !used[a - 1]) a--;
      let b = end;
      while (b < toks.length && !CLAUSE_BREAK.has(toks[b]) && !used[b]) b++;
      for (let i = a; i < b; i++) used[i] = true;
      const clause = ` ${[...toks.slice(a, start), ...toks.slice(end, b)].join(" ")} `;
      const o: AdjustOrder = { part };
      const up = L.up.test(clause);
      const down = L.down.test(clause);
      if (up !== down) o.dir = up ? 1 : -1;
      const st = L.steps.exec(clause);
      if (part === "ratio") {
        if (L.advised.test(clause)) o.advised = true;
        const r = RATIO_NUM.exec(clause);
        if (r) {
          const dec = r[3] ?? r[4] ?? r[5];
          const v = Number(dec ? `${r[2]}.${dec}` : r[2]);
          if (v >= 0.3 && v <= 3) o.value = v;
        }
      } else if (st) o.steps = Math.min(10, Math.max(1, Number(st[2])));
      else {
        const n = /(^| )(\d{1,3}(?:\.\d+)?)( |$)/.exec(clause);
        if (n) {
          if (o.dir) o.steps = Math.min(10, Math.max(1, Math.round(Number(n[2]))));
          else o.value = Number(n[2]);
        }
      }
      if (o.dir || o.value != null || o.advised) list.push(o);
    }
  }
  const rest = toks.map((w, i) => (used[i] ? "~" : w)).join(" ");
  return { list, rest };
}

// ── Pressions des pneus (« pressions avant à 165 », « monte l'arrière de 2 ») ──────

/** Unités dites, toutes langues (« 1.7 bar », « 24 psi », « 165 kilopascals »). */
const PRESS_UNITS: [PressUnit, RegExp][] = [
  ["kpa", /(^| )(kpa|kilo ?pascals?|kilopascales|chilopascal|quilopascals?|kilopaskal\w*)( |$)/],
  ["bar", /(^| )(bars?|bares|bara|bary|barov|barow|atmosfer\w*)( |$)/],
  ["psi", /(^| )(psi|p s i|livres?|pounds?|libras?|libbre|pfund)( |$)/],
];
/** Verbes qui montent / baissent une pression (toutes langues). */
const INFLATE = /(^| )(gonfle|gonfles|gonflez|gonfler|regonfle|inflate|infla|inflar|inflame|aufpumpen|gonfia|gonfiare)( |$)/;
const DEFLATE = /(^| )(degonfle|degonfles|degonflez|degonfler|deflate|desinfla|desinflar|ablassen|sgonfia|sgonfiare|esvazia|esvaziar)( |$)/;
const PLUS = /(^| )(plus|\+)( |$)/;
const MINUS = /(^| )(moins|minus)( |$)/;
/** « 1 7 bar » (virgule retirée par la normalisation), « 1 virgule 7 » → « 1.7 ». */
const DEC_WORDS = "virgule|point|coma|komma|punto|virgola|virgula|ponto|dot|przecinek|kropka|zapyataya|tochka|tselaya|tselykh";

/** Unité d'une valeur sans unité dite : < 10 → bar, < 60 → psi, sinon kPa. */
export function pressUnitOf(v: number): PressUnit {
  return v < 10 ? "bar" : v < 60 ? "psi" : "kpa";
}

/** Plage plausible d'une pression à froid ou à chaud, par unité. */
const PRESS_RANGE: Record<PressUnit, [number, number]> = { bar: [0.5, 6], psi: [10, 60], kpa: [60, 600] };

/** Un morceau de phrase sur les pressions → ordre (null si rien d'exploitable). */
function pressureClause(clause: string, L: Lex, inheritDir?: 1 | -1): AdjustOrder | null {
  let c = ` ${clause} `
    .replace(new RegExp(` (\\d{1,2}) (?:${DEC_WORDS}) (\\d{1,3}) `, "g"), " $1.$2 ")
    .replace(/ (\d) (\d{1,2}) (?=(bars?|bares|bara|barov|barow|atmosfer\w*) )/g, " $1.$2 ");
  if (L.pressState.test(c)) return null;
  const o: AdjustOrder = { part: "pressure" };
  // Roues nommées une à une, puis essieu.
  const wheels: Wheel[] = [];
  for (const [w, re] of L.wheels) {
    if (re.test(c)) wheels.push(w);
    c = c.replace(new RegExp(re.source, "g"), " ~ ");
  }
  if (!wheels.length) {
    const f = L.pressFront.test(c);
    const r = L.pressRear.test(c);
    if (f && !r) wheels.push("fl", "fr");
    else if (r && !f) wheels.push("rl", "rr");
  }
  if (wheels.length && wheels.length < 4) o.wheels = [...wheels].sort();
  const unit = PRESS_UNITS.find(([, re]) => re.test(c))?.[0];
  const up = L.up.test(c) || INFLATE.test(c) || PLUS.test(c);
  const down = (L.down.test(c) && !/ auf \d/.test(c)) || DEFLATE.test(c) || MINUS.test(c);
  let dir: 1 | -1 | undefined = up !== down ? (up ? 1 : -1) : undefined;
  // Nombres du morceau, avec le mot qui précède (« à 165 » = valeur visée).
  const words = c.trim().split(/\s+/);
  const nums = words
    .map((w, i) => ({ v: /^\d{1,3}(?:\.\d+)?$/.test(w) ? Number(w) : NaN, to: i > 0 && L.pressTo.test(words[i - 1]), prep: words[i - 1] ?? "" }))
    .filter((x) => Number.isFinite(x.v));
  const n = nums.find((x) => x.to) ?? nums[nums.length - 1];
  if (!n) {
    if (!dir) return null;
    o.dir = dir;
    o.steps = 1;
    return o;
  }
  if (!dir && !n.to && inheritDir) dir = inheritDir;
  // « aumenta em 2 » (pt) : avec un sens, « em » dit l'écart, pas la valeur visée.
  if (dir && n.to && n.prep === "em" && !unit && n.v <= 40) n.to = false;
  const stepsWord = L.steps.test(c);
  if (n.to || !dir || (!unit && !stepsWord && n.v > 40)) {
    // Valeur visée.
    const u = unit ?? pressUnitOf(n.v);
    const [lo, hi] = PRESS_RANGE[u];
    if (!(n.v >= lo && n.v <= hi)) return null;
    o.value = n.v;
    o.unit = u;
    return o;
  }
  o.dir = dir;
  if (unit && !stepsWord) {
    if (!(n.v > 0)) return null;
    o.delta = n.v;
    o.unit = unit;
  } else o.steps = Math.min(40, Math.max(1, Math.round(n.v)));
  return o;
}

/**
 * Pressions d'une phrase : chaque morceau qui nomme les pressions (ou un verbe « gonfler »,
 * une unité), puis les morceaux qui suivent sans les renommer (« pressions avant à 165 et
 * arrière à 170 »). Les mots lus sont marqués `used` (pas de « pneus avant » derrière).
 */
function parsePressures(norm: string, toks: string[], used: boolean[], L: Lex, list: AdjustOrder[]): void {
  const CLAUSE_BREAK = breaksOf(L);
  const g = new RegExp(L.press.source, "g");
  for (const m of norm.matchAll(g)) {
    const startCh = (m.index ?? 0) + (m[1] ? m[1].length : 0);
    const start = norm.slice(0, startCh).split(" ").filter(Boolean).length;
    if (used[start]) continue;
    let a = start;
    while (a > 0 && !CLAUSE_BREAK.has(toks[a - 1]) && !used[a - 1]) a--;
    let b = start + 1;
    while (b < toks.length && !CLAUSE_BREAK.has(toks[b]) && !used[b]) b++;
    const clause = toks.slice(a, b).join(" ");
    for (let i = a; i < b; i++) used[i] = true;
    const first = pressureClause(clause, L);
    if (!first) continue;
    list.push(first);
    // Suite : « … et (à) l'arrière à 170 » (essieu ou roue + nombre, sans autre réglage).
    let prev = first;
    while (b < toks.length && CLAUSE_BREAK.has(toks[b])) {
      let e = b + 1;
      while (e < toks.length && !CLAUSE_BREAK.has(toks[e]) && !used[e]) e++;
      const next = toks.slice(b + 1, e).join(" ");
      const where = ` ${next} `;
      const named = L.wheels.some(([, re]) => re.test(where)) || L.pressFront.test(where) || L.pressRear.test(where);
      if (!named || e - b - 1 > 7 || !/(^| )\d/.test(where)) break;
      if (L.parts.some(([, re]) => re.test(where)) || L.compounds.some(([, re]) => re.test(where))) break;
      const o = pressureClause(next, L, prev.dir);
      if (!o) break;
      for (let i = b; i < e; i++) used[i] = true;
      list.push(o);
      prev = o;
      b = e;
    }
  }
}

/** Avis demandé (« les softs, t'en penses quoi ? ») : jamais un ordre, quelle que soit la langue. */
export const OPINION =
  /(^| )(t en penses quoi|tu en penses quoi|qu en penses tu|qu est ce que tu (en )?penses|tu en dis quoi|t en dis quoi|ton avis|what do you think|what about|your opinion|your thoughts|any thoughts|que te parecen?|que opinas|que piensas|tu opinion|was meinst du|was haltst du|was denkst du|deine meinung|che ne pensi|cosa ne pensi|che ne dici|il tuo parere|(o )?que (voce |tu )?(acha|achas)|sua opiniao|tua opiniao|(chto|kak) (ty )?(dumaesh|schitaesh|skazhesh|posovetuesh)|tvoe mnenie|chto naschet|co (ty )?(o tym )?(myslisz|sadzisz|powiesz|radzisz)|jak (myslisz|sadzisz|uwazasz)|twoje zdanie|twoja opinia|co ty na to|wat (denk|vind) (je|jij|ge)( ervan)?|wat zou (je|jij) doen|(jouw|je) mening|wat raad (je|jij) (me )?aan|wat stel (je|jij) voor)( |$)/;
/** Usure citée sans verbe de changement (« l'usure des 4 pneus ») : une question. */
const WEAR = /(^| )(usure|uses|wear|worn|desgaste|desgastados?|gastos?|verschleiss|abnutzung|usura|usurat[ei]|consumat[ei]|iznos\w*|iznoshen\w*|zuzyci\w+|zuzyt\w+|slijtage|bandenslijtage|versleten)( |$)/;
const SWAP =
  /(^| )(change|changer|changez|mets|mettre|monte|remplace|replace|fit|put|swap|cambia|cambiar|pon|poner|monta|montar|wechsel|wechsle|wechseln|montier|montiere|aufziehen|cambiare|metti|troca|trocar|coloca|colocar|bota|poe|pomenya[yt]\w*|menya[yt]\w*|smeni|smenit|zameni|postavit?|stav|zmien|zmienic|wymien|wymienic|zaloz|zalozyc|wissel|wisselen|vervang|vervangen|monteer|zet|doe)( |$)/;

/** « … suffit pour 20 minutes ? », « enough to finish », « reichen 40 Liter ? ». */
const SUFFICE =
  "(?:suffit|suffisent|suffira|suffiront|suffirait|suffisante?s?|(?:c est|est ce|ce sera) assez|enough|sufficient|bastan?|bastara|bastano|bastera|sufficient[ei]|suficientes?|chegam?|reicht|reichen|genug|genoeg|wystarcz\\w+|starczy|khvatit)";
const ENOUGH = new RegExp(
  `(^| )${SUFFICE} (?:pour|for|to|until|till|para|pra|ate|hasta|fur|bis|um|per|fino|voor|tot|om|na|do) |^(?:is|are|will|would|sind|ist|reichen|reicht|suffit|suffisent) .*${SUFFICE}( |$)|^(?:reichen|reicht) |^(?:will|would|does|do|can) .* last( |$)`,
);
/** « 40 litres, ça suffit », « 47 Prozent, reicht das? » : une quantité et « assez », sans verbe de plein. */
const ENOUGH_WORD = new RegExp(`(^| )(?:${SUFFICE}|assez|abbastanza|bastante)( |$)`);
/** Quantité demandée : « mets 40 litres, ça suffit pour finir » reste un ordre. */
const FILL_UP =
  /(^| )(mettez|remets|ajoute|ajoutes|ajouter|rajoute|rajoutes|fais|remplis|verse|donne|je veux|add|fill|give|i want|i need|anade|echa|llena|dame|quiero|tank|tanke|tanken|nachtanken|auffullen|ich will|ich brauche|mettere|aggiungi|fai|dammi|voglio|bota|adiciona|enche|abastece|quero|gooi|vul|vullen|bijvullen|geef|ik wil|zatankuj|tankuj|tankujemy|wlej|dolej|nalej|zalej|dodaj|daj|chce|zapravl?\w*|zale[iy]\w*|dole[iy]\w*|nale[iy]\w*|dobav\w*|dai|davai|khochu)( |$)/;

/** Portée dite par le pilote (« je fais », « llego », « komme ich ») : la quantité peut suivre le verbe. */
const REACH_ME =
  "(?:(?:je|on|peux|peut) (?:fais|fait|faire|tiens|tient|tenir|roule|rouler|couvre|couvrir)|(?:i|we|can|could|will|would) (?:do|make|run|get|go|manage|cover|reach)|llego|llegamos|hago|hacemos|puedo (?:hacer|dar)|aguanto|aguantamos|halten|(?:komme|kommen|schaffe|schaffen|fahre|fahren) (?:ich|wir)|faccio|facciamo|posso fare|arrivo|arriviamo|reggo|faco|fazemos|consigo fazer|chego|aguento|(?:kom|komen|haal|halen|rijd|rijden|red|redden|kan|kunnen) (?:ik|we|wij)|przejade|przejedziemy|zrobie|zrobimy|dojade|ujade|proedu|proedem|sdelayu|sdelaem|protyanu|protyanem)";
/** Portée de la quantité (« ça fait », « dá para ») : suivi d'une quantité, ce serait un ordre (« me dá 30 litros »). */
const REACH_IT =
  "(?:ca fait|fait|font|dure|durent|tient|tiennent|lasts?|gets? (?:me|us)|good for|dan?|duran?|aguantan?|alcanzan?|halt|langt|langen|fanno|fa|durano?|dao|duram|aguentam?)";
const REACH_TO = `(?: (?!qty )[a-z]+){0,3} \\d{1,3} (?:${LAPS}|min\\w*|${HOURS})(?= |$)`;
const REACH = new RegExp(`(?:^| )(?:${REACH_ME}(?: (?!qty )[a-z]+){0,2}(?: qty)?|${REACH_IT})${REACH_TO}`);
/** Un arrêt est cité : « je fais encore 3 tours et je rentre, 30 litres » reste un ordre. */
const STOPPING =
  /(^| )(box|boxe|boxes|boxen|boks\w*|pits?|pitting|stand|stands|arret\w*|stopp?|rentre|entro|rientro|paro|fermo|parada|sosta|rein|herein|binnen|zjezdz\w*|zjade|zaezzh\w*|zaedu)( |$)/;

/** « Avec 30 litres je fais 12 tours ? », « 30 litros dá para 12 voltas? » : quantité, portée, distance. */
function asksReach(norm: string): boolean {
  if (!QUANTITY.test(norm) || STOPPING.test(norm)) return false;
  const said = norm.replace(QUANTITY, " qty").trim();
  if (!REACH.test(said)) return false;
  const rest = said.replace(REACH, " ");
  return !FILL_UP.test(rest) && !SWAP.test(rest);
}

/** « 47 pour cent, ça suffit pour 20 minutes ? » : une question sur la quantité, pas un ordre. */
export function asksEnough(norm: string): boolean {
  if (asksReach(norm)) return true;
  return (ENOUGH.test(norm) || (QUANTITY.test(norm) && ENOUGH_WORD.test(norm))) && /\d/.test(norm) && !FILL_UP.test(norm) && !SWAP.test(norm);
}

/**
 * « Les pneus vont durer jusqu'à la fin ? », « la benzina basta fino alla fine? » : un sujet qui
 * tient ou suffit, pas un plein à faire. Verbe conjugué exigé : « essence pour tenir jusqu'à la
 * fin » et « pneus durs jusqu'à la fin » restent des ordres. Les autres langues lisaient déjà bien ces phrases.
 */
const LASTING: Record<string, RegExp> = {
  fr: /(^| )((essence|carburant|energie|reservoir) ((va|peut|devrait) (durer|tenir|suffire)|dure|durera|tient|tiendra|suffit|suffira)|(pneus|gommes|softs?|tendres|mediums?|durs|inters?|slicks?|freins|plaquettes|disques)( avant| arriere| pluie| neufs| uses| gauches?| droits?){0,2} ((vont|va|peuvent|peut|devraient) (durer|tenir|suffire)|durent|dureront|tiennent|tient|tiendront|suffisent|suffiront))( |$)/,
  es: /(^| )((gasolina|combustible|energia) ((va a|puede) (durar|aguantar|llegar|alcanzar|bastar)|dura|durara|aguanta|aguantara|llega|llegara|alcanza|alcanzara|basta)|(neumaticos|gomas|ruedas|blandos|medios|duros|mediums?|softs?|slicks?|frenos|pastillas|discos)( delanteros| traseros| de lluvia| izquierdos| derechos){0,2} ((van a|pueden) (durar|aguantar|llegar|alcanzar|bastar)|duran|duraran|aguantan|aguantaran|llegan|llegaran|alcanzan|alcanzaran|bastan)|(va a (durar|aguantar|llegar|alcanzar|bastar)|dura|durara|aguanta|aguantara|llega|llegara|alcanza|alcanzara|basta) (la|el|mi) (gasolina|combustible|energia)|(van a (durar|aguantar|llegar|alcanzar|bastar)|duran|duraran|aguantan|aguantaran|llegan|llegaran|alcanzan|alcanzaran|bastan) (los|las|mis) (neumaticos|gomas|ruedas|blandos|medios|duros|mediums?|softs?|slicks?|frenos|pastillas|discos))( |$)/,
  de: /(^| )((halt|halten|reicht|reichen|geht|gehen|schafft|schaffen|wird|werden) (der|die|das|mein|meine|unser|unsere|diese)( vorderen| hinteren| linken| rechten| neuen| weichen| harten){0,2} (sprit|benzin|kraftstoff|energie|reifen|gummis|softs?|mediums?|slicks?|regenreifen|bremsen|belage)( reichen| halten| gehen)?|(sprit|benzin|kraftstoff|energie|reifen|gummis|softs?|mediums?|slicks?|regenreifen|bremsen|belage) (halt|halten|reicht|reichen|geht|gehen|schaffen|(wird|werden) .*(halten|reichen|gehen)))( |$)/,
  it: /(^| )((benzina|carburante|energia) (dura|durera|basta|bastera|tiene|terra|regge|reggera|arriva|arrivera|puo (durare|bastare))|(gomme|pneumatici|medie|morbide|dure|softs?|mediums?|slicks?|freni|pastiglie)( anteriori| posteriori| da pioggia| sinistre| destre){0,2} (durano|dureranno|bastano|basteranno|tengono|terranno|reggono|reggeranno|arrivano|arriveranno|possono (durare|bastare|tenere))|(dura|durera|basta|bastera|tiene|terra|regge|reggera|arriva|arrivera) (la|il|l) (benzina|carburante|energia)|(durano|dureranno|bastano|basteranno|tengono|terranno|reggono|reggeranno|arrivano|arriveranno) (le|i|gli) (mie |miei )?(gomme|pneumatici|medie|morbide|dure|softs?|mediums?|slicks?|freni|pastiglie))( |$)/,
  pt: /(^| )((combustivel|gasolina|energia) ((vai|pode) (durar|dar|aguentar|chegar|bastar)|dura|da(?= (ate|para|pra))|aguenta|chega|basta)|(pneus|macios|medios|duros|softs?|mediums?|slicks?|freios|travoes|pastilhas)( dianteiros| traseiros| de chuva| esquerdos| direitos){0,2} ((vao|podem) (durar|dar|aguentar|chegar|bastar)|duram|dao|aguentam|chegam|bastam))( |$)/,
};
/** « Tieni le gomme, tengono… » : le sujet appartient à un ordre, rien à retirer. */
const KEEPS = /(^| )(garde|gardez|laisse|deja|manten|lass|tieni|lascia|mantieni|mantem|deixa)( |$)/;
/** Petits mots entre le verbe et « jusqu'à la fin ». */
const LASTING_FILLER = /^( ?(encore|bien|comme ca|todavia|aun|noch|ancora|bene|ainda|bem))* ?$/;

/**
 * La phrase sans « les pneus vont tenir jusqu'à la fin », ou null si rien de tel n'y est dit.
 * Le reste commande : « les pneus vont tenir, 30 litres » met 30 litres ; vide, ce n'est pas un ordre.
 */
function withoutLasting(norm: string, lang: string): string | null {
  const m = LASTING[(lang || "en").slice(0, 2).toLowerCase()]?.exec(norm);
  if (!m) return null;
  const before = norm.slice(0, m.index).split(" ").slice(-2).join(" ");
  if (SWAP.test(before) || FILL_UP.test(before) || KEEPS.test(before)) return null;
  let after = norm.slice(m.index + m[0].length);
  // « … jusqu'à la fin, juste de l'essence » : la fin vaut aussi pour l'essence, elle reste.
  const end = (FUEL_WORD[(lang || "en").slice(0, 2)] ?? FUEL_WORD.en).test(after) ? null : lexOf(lang).end.exec(after);
  if (end && LASTING_FILLER.test(after.slice(0, end.index))) after = after.slice(end.index + end[0].length);
  return `${norm.slice(0, m.index)} ${after}`.trim();
}

/** Question d'avis, d'usure ou de quantité : les mots de pneus et d'essence n'y commandent rien. */
export function asksAbout(norm: string): boolean {
  return OPINION.test(norm) || (WEAR.test(norm) && !SWAP.test(norm)) || asksEnough(norm);
}

/** Ressenti du pilote (« le train avant flotte », « the rear is sliding »). Russe, polonais, néerlandais : `STATE`. */
const FEELING =
  /(^| )(flotte|flottent|glisse|glissent|decroche|decrochent|derape|derapent|bloque|bloquent|vibre|vibrent|sautille|rebondit|instable|nerveux|nerveuse|chasse|sous vire|survire|floats?|floating|slides?|sliding|slips?|slipping|locks?|locking|locked|loose|unstable|bounc(?:es|ing)|vibrat(?:es|ing)|washing|understeer\w*|oversteer\w*|flotan?|deslizan?|resbalan?|patinan?|bloquean?|suelt[oa]s?|inestable|vibran?|rebotan?|schwimmt|schwimmen|rutscht|rutschen|bricht|blockiert|blockieren|instabil|vibriert|vibrieren|galleggia|galleggiano|scivola|scivolano|slitta|slittano|blocca|bloccano|vibrano|saltella|instabile|flutua\w*|deslizando|escorrega\w*|trava|travam|travando|bloqueiam?|instavel|solt[oa]s?|quica\w*)( |$)/;
/** Des pneus demandés sans verbe de `SWAP` (« pneus neufs, ça glisse », « passe en durs »). */
const WANTS_TYRES = /(^| )(neufs?|nouveaux|passe|passer|chausse|new|fresh|nuev[oa]s|neue[nr]?|nuov[aeio]|nov[oa]s)( |$)/;
/** La phrase décrit le comportement de la voiture : l'essieu cité n'est pas à changer. */
const feels = (norm: string): boolean => FEELING.test(norm) && !SWAP.test(norm) && !WANTS_TYRES.test(norm);

/** La phrase n'est pas un ordre (question, condition, constat, autre pilote). */
export function notAnOrder(norm: string, lang: string): boolean {
  const said = polite(norm);
  const rest = withoutLasting(norm, lang);
  return (rest != null && !parsePitOrder(rest, lang)) || asksAbout(norm) || lexOf(lang).notOrder.test(slavicOf(lang)?.prep(said) ?? said);
}

/** « N'oublie pas (de) », « don't forget (to) »… */
const FORGET_NOT =
  /(^| )(?:(?:n )?oublie[sz]? pas(?: (?:de|d))?|(?:don t|do not) forget(?: to)?|no (?:te )?olvides(?: de)?|vergiss nicht|non (?:ti )?dimenticare(?: di)?|nao (?:te )?esque(?:ce|ca|cas)(?: de)?|ne zabud|nie zapomnij|vergeet niet(?: om)?)(?= |$)/g;

/** Formules de politesse retirées (« s'il te plaît » passait pour une condition « si »). */
function polite(norm: string): string {
  return norm
    .replace(/(^| )(s il (te|vous) plait|stp|svp|please|por favor|bitte|per favore|por favore|pozhaluysta|prosze|poprosze)( |$)/g, " ")
    // « N'oublie pas de changer les pneus » : un ordre ; le « pas » ne nie que l'oubli.
    .replace(FORGET_NOT, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Mots du carburant : exigés pour « pour N tours » (sinon « je pousse pour 3 tours »). */
const FUEL_WORD: Record<string, RegExp> = {
  fr: /(^| )(essence|carburant|energie|plein|ravito|ravitaillement|litres?)( |$)/,
  en: /(^| )(fuel|energy|gas|petrol|litres?|liters?)( |$)/,
  es: /(^| )(gasolina|combustible|energia|litros?)( |$)/,
  de: /(^| )(sprit|benzin|energie|kraftstoff|liter)( |$)/,
  it: /(^| )(benzina|carburante|energia|litri|litro)( |$)/,
  pt: /(^| )(combustivel|gasolina|energia|litros?)( |$)/,
};

/** L'essence ou l'énergie est nommée dans la phrase. */
export const namesFuel = (norm: string, lang: string): boolean =>
  (slavicOf(lang)?.fuelWord ?? FUEL_WORD[(lang || "en").slice(0, 2).toLowerCase()] ?? FUEL_WORD.en).test(norm);

/** Négations (mot seul) et limites de proposition, par langue. */
const NEG: Record<string, RegExp> = {
  fr: /^(ne|n|pas|sans|jamais|besoin)$/,
  en: /^(don|dont|not|no|never|without|t)$/,
  es: /^(no|sin|nunca)$/,
  de: /^(nicht|kein|keine|keinen|ohne|nie)$/,
  it: /^(non|senza|mai)$/,
  pt: /^(nao|sem|nunca)$/,
};
const CLAUSE = /^(et|and|y|und|e|puis|then|mais|but|pero|aber|ma|mas|essence|plein|fuel|gasolina|benzina|sprit|combustivel|carburant)$/;

/** La mention à `at` est niée par l'un des 3 mots qui la précèdent (même proposition). */
function negatedAt(norm: string, at: number, lang: string): boolean {
  if (at <= 0) return false;
  const neg = slavicOf(lang)?.neg ?? NEG[(lang || "en").slice(0, 2)] ?? NEG.en;
  const slavic = slavicOf(lang);
  const clause = slavic?.clause ?? CLAUSE;
  const before = norm.slice(0, at).trim().split(" ").filter(Boolean);
  for (let i = before.length - 1, n = 0; i >= 0 && n < (slavic ? 5 : 3); i--, n++) {
    if (clause.test(before[i])) return false;
    if (neg.test(before[i])) return true;
    // « Не трать время, меняй шины » : la négation ne vaut que pour son propre verbe.
    if (slavic && !slavic.carry.test(before[i])) return false;
  }
  return false;
}

/** « Annule les pneus pluie » : on renonce à ce changement. */
const CANCEL: Record<string, RegExp> = {
  fr: /^(annule|annules|annulez|annuler|oublie|oublies|oublier)$/,
  en: /^(cancel|forget|scrap|scratch)$/,
  es: /^(cancela|cancelar|anula|anular|olvida|olvidate)$/,
  de: /^(storniere|stornier|stornieren|streich|streiche|streichen|vergiss|abbrechen|weglassen)$/,
  it: /^(annulla|annullare|cancella|cancellare|dimentica|lascia)$/,
  pt: /^(cancela|cancelar|cancele|anula|anular|esquece|esqueca)$/,
};
/** « Enlève les pneus pluie » : on les démonte (retour aux slicks). */
const REMOVE: Record<string, RegExp> = {
  fr: /^(enleve|enleves|enlevez|enlever|retire|retires|retirez|retirer)$/,
  en: /^(remove|off)$/,
  es: /^(quita|quitar|quitame)$/,
  de: /^(entferne|entfernen|runter|abziehen)$/,
  it: /^(togli|togliere|rimuovi|rimuovere)$/,
  pt: /^(tira|tirar|tire|remove|remover)$/,
};

/** Le pneu cité à `at` est annulé ou démonté par un verbe proche (même proposition) ? */
function undoneAt(norm: string, at: number, lang: string): "cancel" | "remove" | null {
  if (at < 0) return null;
  const l = (lang || "en").slice(0, 2);
  const slavic = slavicOf(lang);
  const cancel = slavic?.cancel ?? CANCEL[l] ?? CANCEL.en;
  const remove = slavic?.remove ?? REMOVE[l] ?? REMOVE.en;
  const clause = slavic?.clause ?? CLAUSE;
  const kind = (w: string) => (cancel.test(w) ? "cancel" : remove.test(w) ? "remove" : null);
  const before = norm.slice(0, at).trim().split(" ").filter(Boolean);
  for (let i = before.length - 1, n = 0; i >= 0 && n < 4; i--, n++) {
    if (clause.test(before[i]) || SWAP.test(before[i])) break;
    const k = kind(before[i]);
    if (k) return k;
  }
  // Allemand, russe, polonais : le verbe peut suivre (« Regenreifen stornieren »).
  if (l !== "de" && !slavic) return null;
  for (const w of norm.slice(at).trim().split(" ").slice(1, 4)) {
    if (clause.test(w) && !slavic) break;
    if (slavic?.breaks.has(w)) break;
    const k = kind(w);
    if (k) return k;
  }
  return null;
}

/** Mots des pneus et des réparations, par langue (le carburant a déjà les siens). */
const TYRE_WORD: Record<string, RegExp> = {
  fr: /(^| )(pneus?|gommes?|roues)( |$)/,
  en: /(^| )(tyres?|tires?)( |$)/,
  es: /(^| )(neumaticos?|ruedas|gomas)( |$)/,
  de: /(^| )(reifen|rader)( |$)/,
  it: /(^| )(gomme|gomma|pneumatici|ruote)( |$)/,
  pt: /(^| )(pneus?)( |$)/,
  ru: /(^| )(shin|shiny|rezin[auy]|kolesa|pokryshki)( |$)/,
  pl: /(^| )(opony|opon|gumy|kola)( |$)/,
  nl: /(^| )(banden|bandjes|wielen)( |$)/,
};
const REPAIR_WORD: Record<string, RegExp> = {
  fr: /(^| )(repare\w*|reparations?|degats|carrosserie)( |$)/,
  en: /(^| )(repairs?|repairing|damage|bodywork)( |$)/,
  es: /(^| )(repar\w+|danos|carroceria)( |$)/,
  de: /(^| )(reparatur\w*|reparier\w*|schaden|karosserie)( |$)/,
  it: /(^| )(ripar\w+|danni|carrozzeria)( |$)/,
  pt: /(^| )(reparos?|repar\w+|consert\w+|danos|lataria|carroceria)( |$)/,
  ru: /(^| )(remont\w*|pochin\w+|povrezhdeniya|kuzov)( |$)/,
  pl: /(^| )(napraw\w*|uszkodzenia|karoseri\w+)( |$)/,
  nl: /(^| )(repar\w+|schade|carrosserie)( |$)/,
};

/**
 * Sujets cités dans la phrase mais absents de l'ordre compris : « 40 litres et (…) les
 * pneus » n'écrivait que l'essence, sans un mot sur les pneus (audit du 28/12, R-9).
 */
export function unclearParts(norm: string, order: PitOrder, lang: string): ("fuel" | "tyres" | "repair")[] {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  const said = polite(norm);
  // Une pièce réglable a pu employer le mot (« pression des pneus », « ratio d'essence »).
  const adjusts = (p: AdjustPart) => !!order.adjust?.some((a) => a.part === p);
  const out: ("fuel" | "tyres" | "repair")[] = [];
  if (!order.fuel && !adjusts("ratio") && (slavicOf(lang)?.fuelWord ?? FUEL_WORD[l] ?? FUEL_WORD.en).test(said)) out.push("fuel");
  if (!order.tyres && !adjusts("pressure") && (TYRE_WORD[l] ?? TYRE_WORD.en).test(said)) out.push("tyres");
  if (!order.repair && (REPAIR_WORD[l] ?? REPAIR_WORD.en).test(said)) out.push("repair");
  return out;
}

/** « … et répare » tout court : réparation complète. */
const BARE_REPAIR =
  /(^|(^| )(et|puis|and|then|y|luego|und|dann|e|poi|depois|~) )(repare|reparer|repares|reparez|repair|fix|repara|reparar|arregla|reparieren|repariere|reparier|ripara|riparare|aggiusta|conserta|consertar|arruma)(?= (et|puis|and|then|y|und|e|poi|depois) |$)/;

/**
 * Ordre de stand d'une phrase normalisée, ou null si elle n'en contient pas (ou si
 * c'est une question, une condition, un constat).
 */
export function parsePitOrder(heard: string, lang: string): PitOrder | null {
  const rest = withoutLasting(heard, lang);
  if (rest != null) return parsePitOrder(rest, lang);
  const L = lexOf(lang);
  const rawNorm = carryUnit(amountFirst(heard), lang);
  // « 10 gallons » se lit comme « 10 litres », converti à la fin.
  const said = polite(gallonsAsLitres(rawNorm, lang));
  const normIn = slavicOf(lang)?.prep(said) ?? said;
  const later = announcesLaterStop(normIn, lang);
  // Le tour annoncé ne compte pas pour juger la phrase (« over 3 ronden » passait pour un constat).
  const judged = later ? withoutLapMention(normIn) : normIn;
  if (!normIn || L.notOrder.test(judged) || asksAbout(judged)) return null;
  const order: PitOrder = {};
  // Aileron, grille, écopes, ratio : lus d'abord, puis retirés de la phrase pour que
  // « ouvre les écopes à l'avant » ne devienne pas « pneus avant ».
  const adj = parseAdjust(dropCorrections(normIn, lang), L);
  if (adj.list.length) order.adjust = adj.list;
  const norm = adj.rest;

  // Carburant : la dernière mention l'emporte.
  const fuelHits: { at: number; o: FuelOrder }[] = [];
  const push = (at: number, o: FuelOrder) => at >= 0 && fuelHits.push({ at, o });
  const fuelWord = (slavicOf(lang)?.fuelWord ?? FUEL_WORD[(lang || "en").slice(0, 2)] ?? FUEL_WORD.en).test(norm);
  // « Ne fais pas le plein », « don't fill it up » : pas d'essence, pas le plein.
  const fullAt = lastAt(norm, L.full);
  push(fullAt, { kind: negatedAt(norm, fullAt, lang) ? "none" : "full" });
  // « Pour finir » dans une phrase de pneus (« des tendres pour finir ») : pas d'essence.
  const tyreWords = lastAt(norm, L.keep) >= 0 || lastAt(norm, L.change) >= 0 || L.compounds.some(([, re]) => re.test(norm));
  if (fuelWord || !tyreWords) push(lastAt(norm, L.end), { kind: "end" });
  push(lastAt(norm, L.none), { kind: "none" });
  const lit = lastMatch(norm, L.litres);
  const litV = numberIn(lit);
  // « Enlève 10 litres », « 10 % de moins » : à retirer de ce qui est prévu, pas à mettre.
  const adds = (w: string) => SWAP.test(w) || FILL_UP.test(w);
  const change = (m: RegExpExecArray): "less" | "more" | null => {
    const digit = m[0].search(/\d/);
    const [at, len] = [m.index + digit, m[0].length - digit];
    return takesAway(norm, at, len, lang, adds) ? "less" : addsMore(norm, at, len, lang) ? "more" : null;
  };
  if (lit && litV != null) {
    const value = spokenLitres(litV, rawNorm);
    const kind = change(lit);
    push(lit.index, kind ? { kind, value, unit: "l" } : { kind: "litres", value });
  }
  const pct = lastMatch(norm, L.pct);
  const pctV = numberIn(pct);
  if (pct && pctV != null && pctV > 0 && pctV <= 100) {
    const kind = change(pct);
    push(pct.index, kind ? { kind, value: pctV, unit: "pct" } : { kind: "pct", value: pctV });
  }
  for (const [re, v] of L.fractions) push(lastAt(norm, re), { kind: "pct", value: v });
  const laps = lastMatch(norm, L.laps);
  const lapsV = numberIn(laps);
  if (laps && lapsV != null && lapsV > 0 && fuelWord) push(laps.index, { kind: "laps", value: lapsV });
  if (fuelHits.length) {
    // À position égale, le plus précis d'abord (« plein jusqu'à la fin » = fin).
    const rank: Record<FuelOrder["kind"], number> = { end: 5, laps: 4, litres: 3, pct: 3, less: 3, more: 3, half: 3, none: 2, full: 1 };
    fuelHits.sort((a, b) => a.at - b.at || rank[a.o.kind] - rank[b.o.kind]);
    order.fuel = fuelHits[fuelHits.length - 1].o;
  }

  // Pneus : garder ou changer (dernière mention), essieu, gomme.
  const keepAt = lastAt(norm, L.keep);
  let compound: Compound | undefined;
  let compoundAt = -1;
  for (const [c, re] of L.compounds) {
    const at = lastAt(norm, re);
    if (at > compoundAt) {
      compoundAt = at;
      compound = c;
    }
  }
  const rawChangeAt = Math.max(lastAt(norm, L.change), compoundAt);
  // « Don't change the tyres », « ne mets pas de pneus neufs » : garder, pas changer.
  // « Annule les pneus pluie » : garder aussi ; « enlève les pneus pluie » : des slicks.
  const undone = undoneAt(norm, rawChangeAt, lang);
  const unfitWets = undone === "remove" && compound === "wet";
  if (unfitWets) compound = "dry";
  const negChange = rawChangeAt >= 0 && !unfitWets && (undone != null || negatedAt(norm, rawChangeAt, lang));
  const changeAt = negChange ? -1 : rawChangeAt;
  if (negChange && compoundAt === rawChangeAt) compound = undefined;
  // Roues nommées une à une (« avant gauche ») : retirées avant de chercher l'essieu.
  const wheels: Wheel[] = [];
  let sides = norm;
  for (const [w, re] of L.wheels) {
    if (re.test(sides)) wheels.push(w);
    sides = sides.replace(new RegExp(re.source, "g"), " ~ ");
  }
  const frontAt = lastAt(sides, L.front);
  const rearAt = lastAt(sides, L.rear);
  const leftAt = lastAt(sides, L.left);
  const rightAt = lastAt(sides, L.right);
  const where = Math.max(frontAt, rearAt, leftAt, rightAt);
  // « Le train avant flotte » : un ressenti, pas des pneus à changer.
  const tyreTalk = !feels(norm) && (changeAt >= 0 || ((where >= 0 || wheels.length > 0) && keepAt < 0));
  if ((keepAt >= 0 && keepAt >= changeAt) || (negChange && changeAt < 0)) order.tyres = { kind: "keep", axle: "all" };
  else if (tyreTalk) {
    const axle: TyreOrder["axle"] =
      where < 0 ? "all" : where === frontAt ? "front" : where === rearAt ? "rear" : where === leftAt ? "left" : "right";
    const two = where < 0 && !wheels.length && TWO_TYRES.test(` ${norm} `);
    order.tyres = {
      kind: "change",
      ...(two ? { axleUnclear: true } : {}),
      axle: wheels.length ? "all" : axle,
      ...(wheels.length ? { wheels: [...wheels].sort() } : {}),
      ...(compound ? { compound } : {}),
    };
  }

  // Réparation : dernière mention.
  const rep: [NonNullable<PitOrder["repair"]>, number][] = [
    ["all", lastAt(norm, L.repairAll)],
    ["body", lastAt(norm, L.repairBody)],
    ["none", lastAt(norm, L.repairNone)],
  ];
  const r = rep.filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1]).at(-1);
  if (r && r[0] !== "none" && !ownRepairNeg(lang) && repairRefused(norm, r[0] === "all" ? L.repairAll : L.repairBody, r[1])) order.repair = "none";
  else if (r) order.repair = r[0];
  else if (BARE_REPAIR.test(norm)) order.repair = "all";

  if (L.penalty.test(norm)) order.penalty = true;
  // « Je rentre », ou un arrêt annoncé pour plus tard (« box au tour 17 »).
  if (L.box.test(norm) || later) order.box = true;

  // « Tout sauf X » : le reste au complet, X exclu (sauf mention contraire déjà là).
  const ex = L.except.exec(norm);
  if (ex) {
    const what = ex[0];
    if (L.exceptFuel.test(what)) {
      order.fuel = { kind: "none" };
      order.tyres ??= { kind: "change", axle: "all" };
      order.repair ??= "all";
    } else if (L.exceptTyres.test(what)) {
      order.tyres = { kind: "keep", axle: "all" };
      order.fuel ??= { kind: "end" };
      order.repair ??= "all";
    } else {
      order.repair = "none";
      order.fuel ??= { kind: "end" };
      order.tyres ??= { kind: "change", axle: "all" };
    }
  }

  return orderSize(order) || order.box ? order : null;
}

/** La phrase parle du stand (pour tenter l'IA quand les motifs n'ont rien compris). */
const PIT_WORDS =
  /(^| )(stand|stands|box|pit|pits|boxes|boxen|pneus?|gommes?|tyres?|tires?|neumaticos|reifen|gomme|essence|carburant|plein|fuel|gas|gasolina|combustible|sprit|benzin|benzina|carburante|energie|energy|energia|reservoir|tank|deposito|serbatoio|repar\w*|ripar\w*|aileron|wing|aleron|flugel|alettone|grille|radiateur|radiator|ecopes?|ducts?|ratio|parada|combustivel|tanque|consert\w*|asa|aerofolio|radiador|dutos?)( |$)/;
/** Les mêmes mots en russe (latinisé) et en polonais : à part, « shiny » est aussi un mot anglais. */
const PIT_WORDS_SLAVIC =
  /(^| )(boks\w*|pit stop\w*|shin|shiny|shinakh|rezin[auy]|kolesa|pokryshk\w+|topliv\w+|goryuch\w+|zaprav\w+|dozaprav\w+|energi\w+|pochini\w*|remont\w*|otremontiru\w+|antikryl\w+|reshetk\w+|opon(?:a|e|y|ach|ami|om)?|gumy|kola|paliw\w+|benzyn\w+|bak|baku|zatankuj|tankowani\w+|napraw\w*|skrzydl\w+|chlodnic\w+|davleni\w+|cisnieni\w+)( |$)/;

/** Néerlandais : à part aussi (« band » se dit ailleurs). */
const PIT_WORDS_NL =
  /(^| )(banden|band|bandjes|(?:voor|achter|regen|linker|rechter)\w*banden?|bandenwissel|wielen|slicks?|brandstof|benzine|nafte?|tank|tanken|bijtanken|voltanken|aftanken|liters?|energie|pits?|pitstop|pitstraat|repareer|repareren|reparaties?|herstel|herstellen|herstelling(?:en)?|schade|vleugel|voorvleugel|achtervleugel|radiator\w*|rooster|remkoeling|bandenspanning\w*|bandendruk)( |$)/;

/** Sans langue, les jeux de mots slaves comptent aussi. */
export function mentionsPit(norm: string, lang?: string): boolean {
  if (PIT_WORDS.test(norm)) return true;
  if (lang != null && /^nl/i.test(lang)) return PIT_WORDS_NL.test(norm);
  return (lang == null || !!slavicOf(lang)) && PIT_WORDS_SLAVIC.test(norm);
}

/**
 * Réponse JSON de l'IA (secours) → ordre, ou null. Même schéma que la consigne
 * (`acte`, `carburant`, `pneus`, `reparation`, `box`) ; tout champ douteux est ignoré
 * et seul un « ordre » est retenu. `norm` : la phrase du pilote (gallons à convertir).
 */
export function parsePitOrderJson(raw: string, norm = ""): PitOrder | null {
  const m = /\{[\s\S]*\}/.exec(raw ?? "");
  if (!m) return null;
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(m[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (v.acte !== "ordre") return null;
  const order: PitOrder = {};
  const c = v.carburant as { sorte?: unknown; valeur?: unknown } | null | undefined;
  const val = typeof c?.valeur === "number" && Number.isFinite(c.valeur) && c.valeur > 0 ? c.valeur : null;
  switch (c?.sorte) {
    case "plein":
      order.fuel = { kind: "full" };
      break;
    case "zero":
      order.fuel = { kind: "none" };
      break;
    case "fin":
      order.fuel = { kind: "end" };
      break;
    case "litres":
      if (val != null && val <= 200) order.fuel = { kind: "litres", value: spokenLitres(val, norm) };
      break;
    case "pct":
      if (val != null && val <= 100) order.fuel = { kind: "pct", value: val };
      break;
    case "tours":
      if (val != null && val <= 200) order.fuel = { kind: "laps", value: Math.round(val) };
      break;
  }
  const comp = (["soft", "medium", "hard", "wet", "dry"] as const).find((x) => x === v.gomme);
  if (v.pneus === "changer") {
    const axle = v.essieu === "avant" ? "front" : v.essieu === "arriere" ? "rear" : "all";
    order.tyres = { kind: "change", axle, ...(comp ? { compound: comp } : {}) };
  } else if (v.pneus === "garder") order.tyres = { kind: "keep", axle: "all" };
  if (v.reparation === "oui") order.repair = "all";
  else if (v.reparation === "non") order.repair = "none";
  if (v.box === true) order.box = true;
  return orderSize(order) || order.box ? order : null;
}

/** Consigne de l'IA de secours (extraction stricte, réponse JSON seule). */
export const PIT_ORDER_AI_PROMPT = `You extract PIT STOP ORDERS from one radio sentence of a race driver (any of French, English, Spanish, German, Italian, Brazilian Portuguese, Russian, Polish, Dutch; imperfect speech-to-text).
Reply with ONE JSON object only, no text around it:
{"acte": "ordre"|"question"|"constat"|"condition"|"tiers", "box": true|null, "carburant": null|{"sorte": "plein"|"zero"|"litres"|"pct"|"tours"|"fin", "valeur": number|null}, "pneus": "changer"|"garder"|null, "essieu": "avant"|"arriere"|null, "gomme": "soft"|"medium"|"hard"|"wet"|"dry"|null, "reparation": "oui"|"non"|null}
Rules:
- "acte" is "ordre" only if the driver ORDERS something for HIS OWN next stop. A question (even without "?"), a statement or story in the past, a condition ("if", "it depends"), a vague wish, or a sentence about another driver: set every other field to null.
- box true if the driver says he is coming in (box this lap, je rentre, entro, ich komme rein, rientro, to entrando).
- carburant: plein = fill up / 100 %; zero = no fuel / everything but fuel; litres + valeur (gallons too: same field, keep the number he said, never convert); pct + valeur (half tank = 50, a quarter = 25); tours + number of laps; fin = enough to finish. On a correction ("20 no 25") keep the LAST value. Numbers in words become digits.
- pneus: changer (all or part, a named compound, new tyres); garder (no tyres, keep them, same tyres). essieu only if he names front or rear. gomme only if he names a compound.
- reparation: oui / non (no repairs, leave the damage). Merely mentioning damage is not an order.
- Anything not said: null. Never invent.`;
