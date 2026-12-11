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
 */

export type FuelOrder =
  | { kind: "full" }
  | { kind: "none" }
  | { kind: "end" }
  | { kind: "litres"; value: number }
  | { kind: "pct"; value: number }
  | { kind: "laps"; value: number };

export type Compound = "soft" | "medium" | "hard" | "wet" | "dry";

export type Wheel = "fl" | "fr" | "rl" | "rr";

export interface TyreOrder {
  kind: "change" | "keep";
  /** Essieu (avant / arrière) ou côté (gauche / droit) ; « all » = les quatre. */
  axle: "all" | "front" | "rear" | "left" | "right";
  /** Roues nommées une à une (« avant gauche ») : l'emportent sur `axle`. */
  wheels?: Wheel[];
  compound?: Compound;
}

/** Réglage du menu qu'on monte ou baisse d'un cran (aileron, grille, écopes, ratio). */
export type AdjustPart = "wing" | "frontWing" | "grille" | "ducts" | "ductsFront" | "ductsRear" | "ratio";

export interface AdjustOrder {
  part: AdjustPart;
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
}

const N = "(\\d{1,3}(?:\\.\\d+)?)";

const LEX: Record<string, Lex> = {
  fr: {
    notOrder:
      /(^| )(si|s il|s ils|quand|des que|lorsque|ca depend|est ce que|tu crois|tu penses|d apres toi|tu me conseilles|faudrait il|ou pas|ou non|il a|ils ont|elle a|le leader|mon equipier|au dernier arret|tout a l heure|comment|combien|pourquoi|quels?|quelles?|tiennent|tiendront|ca tient|ca passe)( |$)|^\w+( \w+)? ou |(pluie|slicks?|secs|tendres|mediums?|durs|pneus|plein|essence) ou /,
    correction: "non|pardon|euh|plutot|enfin|attends|en fait|disons",
    full: /(^| )(le plein|fais le plein|remplis( le reservoir)?|reservoir plein|plein d (essence|energie)|a ras bord)( |$)/,
    end: /(^| )(plein jusqu a la fin|de quoi (finir|aller au bout|terminer|tenir jusqu au bout)|ce qu il faut pour (finir|terminer)|jusqu a la fin|pour finir)( |$)/,
    none: /(^| )(pas d (essence|energie)|pas de (carburant|plein|ravitaillement|ravito)|sans (essence|carburant|energie)|0 (litre|litres|essence)|on ne touche pas (a l essence|au carburant|a l energie)|pas la peine de (mettre|remettre|rajouter) (de l essence|du carburant))( |$)/,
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
    keep: /(^| )(pas de pneus|garde (les |mes )?pneus|on garde (les )?pneus|ne change pas (les )?pneus|on laisse (les )?pneus|touche pas aux pneus|memes pneus|aucun pneu|on ne change pas les pneus)( |$)/,
    compounds: [
      ["soft", /(^| )(tendres?|softs?|souples?|mous|molles?|pneus? soft)( |$)/],
      ["medium", /(^| )(mediums?|mediuns?)( |$)/],
      ["hard", /(^| )(durs?|hards?)( |$)/],
      ["wet", /(^| )(pluies?|pneus pluie|wets?|intermediaires?|inters?|mouilles?|pneus? (de |pour la )?pluie|pneus? mouilles?|rain)( |$)/],
      ["dry", /(^| )(slicks?|secs)( |$)/],
    ],
    repairAll: /(^| )((repare|reparer|repares|reparez|repars|repart|reparons)( moi| nous| nous)? (tout|tous|toute|toutes|le tout|la voiture|l auto|la caisse|toute la voiture|les degats|tous les degats|le chassis|la suspension|les suspensions|le moteur|la boite)|repartout|tout reparer|tout repare|reparer tout|reparation (complete|totale|generale)|reparations (completes|totales)|on repare(?! pas| rien)( tout)?|fais (les|toutes les)? reparations|fais reparer|(il )?faut reparer|(tu )?peux (tu )?reparer|on peut reparer|remets (la voiture|l auto|nous)( nous)? en etat|repare (moi |nous )?(ca|tout ca|c est tout))( |$)/,
    repairBody: /(^| )((repare|reparer|reparez|repars)( moi)? (juste |seulement |que )?(la )?carrosserie|carrosserie (seulement|uniquement)|que la carrosserie|juste la carrosserie|uniquement la carrosserie)( |$)/,
    repairNone: /(^| )(ne repare (rien|pas)|ne reparez (rien|pas)|ne reparer (rien|pas)|repare rien|reparer rien|pas de reparations?|aucune reparation|sans reparer|sans reparation|on ne repare (pas|rien)|on repare pas|laisse (tomber )?les reparations|laisse les degats|pas la peine de reparer|ne t occupe pas des reparations)( |$)/,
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
  },
  en: {
    notOrder:
      /(^| )(if|when|whenever|depends|do you think|should i|would you|what if|or not|he has|she has|they have|the leader|my teammate|last stop)( |$)|^(how|what|why|will|do|does|are|is|can|could|which) |(wets?|slicks?|softs?|mediums?|hards?|tyres|tires|fuel) or /,
    correction: "no|sorry|i mean|rather|actually|make it|wait",
    full: /(^| )(fill (it |her |the tank )?up|full tank|fill the tank|brim it|top it up)( |$)/,
    end: /(^| )((fuel|energy) (to|for) the (end|finish)|enough to finish|fuel to finish|to the end|to the finish)( |$)/,
    none: /(^| )(no (fuel|gas|energy|refuel(ling)?)|don t (add|put) (any )?(fuel|gas|energy)|zero fuel|skip (the )?fuel)( |$)/,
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
    keep: /(^| )(no (tyres|tires|tyre change|tire change)|keep (the |my )?(tyres|tires)|same (tyres|tires)|don t change (the )?(tyres|tires)|leave (the )?(tyres|tires))( |$)/,
    compounds: [
      ["soft", /(^| )(softs?|softer)( |$)/],
      ["medium", /(^| )mediums?( |$)/],
      ["hard", /(^| )hards?( |$)/],
      ["wet", /(^| )(wets?|rains?|rain (tyres|tires)|inters?|intermediates?|full wets?)( |$)/],
      ["dry", /(^| )(slicks?|dry (tyres|tires))( |$)/],
    ],
    repairAll: /(^| )((repair|fix) (everything|all|it all|it|it up|the car|the damage|all the damage|her up)|full repairs?|do (the |all the )?repairs|repairs please)( |$)/,
    repairBody: /(^| )((repair|fix) (the |just the |only the )?bodywork|bodywork only|just the bodywork)( |$)/,
    repairNone: /(^| )(no repairs?|don t (repair|fix)( anything| it)?|skip (the )?repairs?|leave the damage|no fixing)( |$)/,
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
  },
  es: {
    notOrder:
      /(^| )(si|cuando|depende|crees que|deberia|o no|el lider|mi companero|ha parado|tiene|como|cuanto|cuantos|cuales|aguantan|aguantaran|por que)( |$)|(lluvia|slicks?|blandos|medios|duros|neumaticos|gasolina) o /,
    correction: "no|perdon|mejor|digo|espera",
    full: /(^| )(llena(lo)?( el deposito)?|deposito lleno|el lleno|a tope|lleno de (gasolina|combustible))( |$)/,
    end: /(^| )((gasolina|combustible|energia) (hasta|para) el final|para terminar|hasta el final)( |$)/,
    none: /(^| )(sin (gasolina|combustible|energia)|no (pongas|eches|anadas) (gasolina|combustible|energia)|nada de (gasolina|combustible))( |$)/,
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
    keep: /(^| )(sin neumaticos|no cambies (los )?neumaticos|mismos neumaticos|deja los neumaticos|nada de neumaticos)( |$)/,
    compounds: [
      ["soft", /(^| )(blandos?|blandas?|suaves?|softs?)( |$)/],
      ["medium", /(^| )(medios|medianos|mediums?)( |$)/],
      ["hard", /(^| )(duros|hards?)( |$)/],
      ["wet", /(^| )(de lluvia|lluvia|de agua|mojados?|wets?|intermedios?)( |$)/],
      ["dry", /(^| )(slicks?|secos)( |$)/],
    ],
    repairAll: /(^| )((repara|reparar|reparame|arregla|arreglar|arreglame)(lo)? (todo|el coche|los danos|el auto)|reparalo todo|arreglalo todo|reparacion (completa|total))( |$)/,
    repairBody: /(^| )((repara|reparar|arregla) (solo )?(la )?carroceria|solo (la )?carroceria)( |$)/,
    repairNone: /(^| )(sin reparacion(es)?|no (repares|arregles|repararemos)( nada)?|nada de reparaciones|ninguna reparacion)( |$)/,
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
  },
  de: {
    notOrder:
      /(^| )(wenn|falls|kommt drauf an|meinst du|sollte ich|oder nicht|er hat|sie hat|der fuhrende|mein teamkollege|wie|was|warum|wieviel|wie viel|halten|reicht)( |$)| oder /,
    correction: "nein|sorry|besser|ich meine|eher|warte",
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
    keep: /(^| )(keine reifen|reifen (drauf )?lassen|gleiche reifen|reifen bleiben|keinen reifenwechsel)( |$)/,
    compounds: [
      ["soft", /(^| )(weich|weiche[n]?|softreifen|softs?)( |$)/],
      ["medium", /(^| )(mittel|mittlere[n]?|mediums?)( |$)/],
      ["hard", /(^| )(hart|harte[n]?|hards?)( |$)/],
      ["wet", /(^| )(regenreifen|regen|nassreifen|wets?|intermediates?)( |$)/],
      ["dry", /(^| )(slicks?|trockenreifen)( |$)/],
    ],
    repairAll: /(^| )(alles (reparieren|flicken)|(repariere|reparier|reparieren) (alles|das auto|den schaden|die schaden)|komplett reparieren|voll reparieren|schaden reparieren|komplette reparatur)( |$)/,
    repairBody: /(^| )((nur )?karosserie reparieren|nur (die )?karosserie)( |$)/,
    repairNone: /(^| )(keine reparatur(en)?|nicht reparieren|nichts reparieren|ohne reparatur)( |$)/,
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
  },
  it: {
    notOrder:
      /(^| )(se|quando|dipende|pensi che|dovrei|o no|lui ha|lei ha|il leader|il mio compagno|come|quanto|quante|quali|reggono|durano|dureranno|perche)( |$)|(rain|slick|morbide|medie|dure|gomme|benzina) o /,
    correction: "no|scusa|anzi|cioe|meglio|aspetta",
    full: /(^| )(il pieno|fai il pieno|serbatoio pieno|riempi( il serbatoio)?)( |$)/,
    end: /(^| )((benzina|carburante|energia) fino alla fine|per finire|fino alla fine)( |$)/,
    none: /(^| )(niente (benzina|carburante|energia)|senza (benzina|carburante|energia)|non mettere (benzina|carburante))( |$)/,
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
    keep: /(^| )(niente gomme|tieni le gomme|stesse gomme|non cambiare (le )?gomme|lascia le gomme)( |$)/,
    compounds: [
      ["soft", /(^| )(morbide|morbida|morbidi|softs?)( |$)/],
      ["medium", /(^| )(medie|media|medi|mediums?)( |$)/],
      ["hard", /(^| )(dure|dura|duri|hards?)( |$)/],
      ["wet", /(^| )(rain|da pioggia|pioggia|da bagnato|bagnato|wets?|intermedie)( |$)/],
      ["dry", /(^| )(slick|da asciutto|asciutte)( |$)/],
    ],
    repairAll: /(^| )((ripara|riparare|riparami|aggiusta|aggiustami|sistema) (tutto|la macchina|l auto|i danni)|riparazione (completa|totale))( |$)/,
    repairBody: /(^| )((ripara|riparare) (solo )?(la )?carrozzeria|solo (la )?carrozzeria)( |$)/,
    repairNone: /(^| )(niente riparazioni|non riparare( niente| nulla)?|nessuna riparazione|senza riparazioni?)( |$)/,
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
  },
  // Portugais du Brésil (« bota », « põe » → « poe », « tô entrando » → « to entrando »).
  pt: {
    notOrder:
      /(^| )(se|quando|depende|voce acha|acha que|devo|deveria|ou nao|ele tem|ela tem|eles tem|o lider|meu companheiro|na ultima parada|como|quanto|quantos|quantas|quais|aguentam|aguenta|vao aguentar|por que|porque)( |$)|(chuva|slicks?|macios|medios|duros|pneus|combustivel|gasolina) ou /,
    correction: "nao|desculpa|perdao|quer dizer|melhor|digo|espera|alias",
    full: /(^| )(enche o tanque|enche|tanque cheio|completa o tanque|abastece tudo|enche de (gasolina|combustivel))( |$)/,
    end: /(^| )((combustivel|gasolina|energia) (ate|para|pra) o (fim|final)|pra terminar|para terminar|ate o fim|ate o final|o suficiente pra terminar)( |$)/,
    none: /(^| )(sem (combustivel|gasolina|energia)|nao (coloca|coloque|poe|bota) (combustivel|gasolina|energia)|nada de (combustivel|gasolina)|0 (litro|litros|combustivel|gasolina)|nao abastece)( |$)/,
    litres: new RegExp(`(^| )${N} (l|litro|litros)( |$)`),
    pct: new RegExp(`(^| )${N} por ?cento( |$)`),
    laps: new RegExp(`(^| )(((combustivel|gasolina|energia) )?(para|pra) ${N} voltas?|${N} voltas? de (combustivel|gasolina|energia))( |$)`),
    fractions: [
      [/(^| )(meio tanque|(a )?metade do tanque)( |$)/, 50],
      // « três » arrive déjà en chiffre (normalisation).
      [/(^| )(3|tres) quartos (de|do) tanque( |$)/, 75],
      [/(^| )(um|1) quarto (de|do) tanque( |$)/, 25],
    ],
    change:
      /(^| )((troca|trocar|troque|coloca|coloque|bota|poe|monta) (os |uns |4 |2 )?(pneus|rodas|borrachas|macios|medios|duros|de chuva|slicks?)|(4|2) pneus|pneus novos|rodas novas|jogo novo)( |$)/,
    front: /(^| )(pneus dianteiros|rodas dianteiras|dianteiros|so na frente|so os da frente|so a frente)( |$)/,
    rear: /(^| )(pneus traseiros|rodas traseiras|traseiros|so atras|so os de tras|so a traseira)( |$)/,
    left: /(^| )((pneus|rodas) (do lado )?esquerdos?|lado esquerdo|so (o lado )?esquerdo|so a esquerda)( |$)/,
    right: /(^| )((pneus|rodas) (do lado )?direitos?|lado direito|so (o lado )?direito|so a direita)( |$)/,
    wheels: [["fl", /(^| )dianteir[oa] esquerd[oa]( |$)/], ["fr", /(^| )dianteir[oa] direit[oa]( |$)/], ["rl", /(^| )traseir[oa] esquerd[oa]( |$)/], ["rr", /(^| )traseir[oa] direit[oa]( |$)/]],
    keep: /(^| )(sem pneus|nao troca (os )?pneus|nao troque (os )?pneus|mesmos pneus|deixa os pneus|mantem os pneus|mantenha os pneus|sem troca de pneus|nada de pneus)( |$)/,
    compounds: [
      ["soft", /(^| )(macios?|macias?|softs?)( |$)/],
      ["medium", /(^| )(medios?|mediums?)( |$)/],
      ["hard", /(^| )(duros?|duras?|hards?)( |$)/],
      ["wet", /(^| )(de chuva|chuva|molhados?|wets?|intermediarios?|inters?)( |$)/],
      ["dry", /(^| )(slicks?|secos|de seco|pista seca)( |$)/],
    ],
    repairAll: /(^| )((conserta|consertar|conserte|repara|reparar|repare|arruma|arrumar|arrume) (tudo|o carro|os danos|todos os danos|a suspensao|o motor|o cambio)|reparo (completo|total)|reparos completos|faz os reparos)( |$)/,
    repairBody: /(^| )((conserta|consertar|repara|reparar|arruma) (so |somente |apenas )?(a )?(carroceria|lataria)|so (a )?(carroceria|lataria)|apenas (a )?(carroceria|lataria))( |$)/,
    repairNone: /(^| )(sem reparos?|sem conserto|nao (conserta|repara|conserte|repare|arruma)( nada)?|nenhum reparo|nada de reparos?|deixa os danos)( |$)/,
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
  },
};

/** Motifs d'une langue (le routeur reprend ceux des réparations). */
export const lexOf = (lang: string): Lex => LEX[lang.slice(0, 2).toLowerCase()] ?? LEX.en;

/** « 20 non 25 litres » → « 25 litres » (la dernière valeur dite l'emporte). */
export function dropCorrections(norm: string, lang: string): string {
  const w = lexOf(lang).correction;
  const re = new RegExp(`(^| )\\d{1,3}(?:\\.\\d+)?( \\w+)? (?:${w})(?: (?:${w}))* (?=\\d)`, "g");
  let out = norm;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(re, "$1");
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
const CLAUSE_BREAK = new Set(["et", "and", "y", "und", "e", "puis", "then", "luego", "dann", "poi", "depois", "~"]);

/** Ratio dit en morceaux : « 0.95 », « 0 virgule 95 », « 0 95 ». */
const RATIO_NUM = /(^| )(\d)(?:\.(\d{1,3})| (?:virgule|point|coma|komma|punto|virgola|virgula|ponto|dot) (\d{1,3})| (\d{2,3}))?( |$)/;

/**
 * Réglages « à crans » d'une phrase : pour chaque pièce nommée, le sens (monter /
 * baisser), le nombre de crans ou une valeur visée, pris dans son morceau de phrase.
 * `rest` = la phrase sans ces morceaux (pour la lecture des pneus et du carburant).
 */
export function parseAdjust(norm: string, L: Lex): { list: AdjustOrder[]; rest: string } {
  const toks = norm.split(" ");
  const used = new Array<boolean>(toks.length).fill(false);
  const list: AdjustOrder[] = [];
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

/** La phrase n'est pas un ordre (question, condition, constat, autre pilote). */
export function notAnOrder(norm: string, lang: string): boolean {
  return lexOf(lang).notOrder.test(` ${norm} `.replace(/\s+/g, " ").trim());
}

/**
 * Ordre de stand d'une phrase normalisée, ou null si elle n'en contient pas (ou si
 * c'est une question, une condition, un constat).
 */
export function parsePitOrder(normIn: string, lang: string): PitOrder | null {
  const L = lexOf(lang);
  if (!normIn || L.notOrder.test(normIn)) return null;
  const order: PitOrder = {};
  // Aileron, grille, écopes, ratio : lus d'abord, puis retirés de la phrase pour que
  // « ouvre les écopes à l'avant » ne devienne pas « pneus avant ».
  const adj = parseAdjust(dropCorrections(normIn, lang), L);
  if (adj.list.length) order.adjust = adj.list;
  const norm = adj.rest;

  // Carburant : la dernière mention l'emporte.
  const fuelHits: { at: number; o: FuelOrder }[] = [];
  const push = (at: number, o: FuelOrder) => at >= 0 && fuelHits.push({ at, o });
  push(lastAt(norm, L.full), { kind: "full" });
  push(lastAt(norm, L.end), { kind: "end" });
  push(lastAt(norm, L.none), { kind: "none" });
  const lit = lastMatch(norm, L.litres);
  const litV = numberIn(lit);
  if (lit && litV != null) push(lit.index, { kind: "litres", value: litV });
  const pct = lastMatch(norm, L.pct);
  const pctV = numberIn(pct);
  if (pct && pctV != null && pctV > 0 && pctV <= 100) push(pct.index, { kind: "pct", value: pctV });
  for (const [re, v] of L.fractions) push(lastAt(norm, re), { kind: "pct", value: v });
  const laps = lastMatch(norm, L.laps);
  const lapsV = numberIn(laps);
  if (laps && lapsV != null && lapsV > 0) push(laps.index, { kind: "laps", value: lapsV });
  if (fuelHits.length) {
    // À position égale, le plus précis d'abord (« plein jusqu'à la fin » = fin).
    const rank: Record<FuelOrder["kind"], number> = { end: 5, laps: 4, litres: 3, pct: 3, none: 2, full: 1 };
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
  const changeAt = Math.max(lastAt(norm, L.change), compoundAt);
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
  const tyreTalk = changeAt >= 0 || ((where >= 0 || wheels.length > 0) && keepAt < 0);
  if (keepAt >= 0 && keepAt >= changeAt) order.tyres = { kind: "keep", axle: "all" };
  else if (tyreTalk) {
    const axle: TyreOrder["axle"] =
      where < 0 ? "all" : where === frontAt ? "front" : where === rearAt ? "rear" : where === leftAt ? "left" : "right";
    order.tyres = {
      kind: "change",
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
  if (r) order.repair = r[0];

  if (L.penalty.test(norm)) order.penalty = true;
  if (L.box.test(norm)) order.box = true;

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

export function mentionsPit(norm: string): boolean {
  return PIT_WORDS.test(norm);
}

/**
 * Réponse JSON de l'IA (secours) → ordre, ou null. Même schéma que la consigne
 * (`acte`, `carburant`, `pneus`, `reparation`, `box`) ; tout champ douteux est ignoré
 * et seul un « ordre » est retenu.
 */
export function parsePitOrderJson(raw: string): PitOrder | null {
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
      if (val != null && val <= 200) order.fuel = { kind: "litres", value: val };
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
export const PIT_ORDER_AI_PROMPT = `You extract PIT STOP ORDERS from one radio sentence of a race driver (any of French, English, Spanish, German, Italian, Brazilian Portuguese; imperfect speech-to-text).
Reply with ONE JSON object only, no text around it:
{"acte": "ordre"|"question"|"constat"|"condition"|"tiers", "box": true|null, "carburant": null|{"sorte": "plein"|"zero"|"litres"|"pct"|"tours"|"fin", "valeur": number|null}, "pneus": "changer"|"garder"|null, "essieu": "avant"|"arriere"|null, "gomme": "soft"|"medium"|"hard"|"wet"|"dry"|null, "reparation": "oui"|"non"|null}
Rules:
- "acte" is "ordre" only if the driver ORDERS something for HIS OWN next stop. A question (even without "?"), a statement or story in the past, a condition ("if", "it depends"), a vague wish, or a sentence about another driver: set every other field to null.
- box true if the driver says he is coming in (box this lap, je rentre, entro, ich komme rein, rientro, to entrando).
- carburant: plein = fill up / 100 %; zero = no fuel / everything but fuel; litres + valeur; pct + valeur (half tank = 50, a quarter = 25); tours + number of laps; fin = enough to finish. On a correction ("20 no 25") keep the LAST value. Numbers in words become digits.
- pneus: changer (all or part, a named compound, new tyres); garder (no tyres, keep them, same tyres). essieu only if he names front or rear. gomme only if he names a compound.
- reparation: oui / non (no repairs, leave the damage). Merely mentioning damage is not an order.
- Anything not said: null. Never invent.`;
