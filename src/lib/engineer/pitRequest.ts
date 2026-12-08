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

export interface TyreOrder {
  kind: "change" | "keep";
  axle: "all" | "front" | "rear";
  compound?: Compound;
}

export interface PitOrder {
  fuel?: FuelOrder;
  tyres?: TyreOrder;
  repair?: "all" | "body" | "none";
  penalty?: boolean;
  /** Le pilote annonce qu'il rentre (« je rentre », « box ce tour »). */
  box?: boolean;
}

/** Nombre de réglages demandés (la seule annonce « je rentre » n'en est pas un). */
export function orderSize(o: PitOrder | null): number {
  if (!o) return 0;
  return (o.fuel ? 1 : 0) + (o.tyres ? 1 : 0) + (o.repair ? 1 : 0) + (o.penalty ? 1 : 0);
}

interface Lex {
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
      /(^| )((change|changer|changez|mets|mettre|monte|chausse|passe) (moi )?(les |des |4 |de |du )?(pneus|gommes|roues|train|neufs)|(4|tous les) pneus|pneus neufs|nouveaux pneus|change (les |tous les )?pneus)( |$)/,
    front: /(^| )(pneus avant|l avant|a l avant|train avant|avant seulement|que l avant)( |$)/,
    rear: /(^| )(pneus arriere|l arriere|a l arriere|train arriere|arriere seulement|que l arriere)( |$)/,
    keep: /(^| )(pas de pneus|garde (les |mes )?pneus|on garde (les )?pneus|ne change pas (les )?pneus|on laisse (les )?pneus|touche pas aux pneus|memes pneus|aucun pneu|on ne change pas les pneus)( |$)/,
    compounds: [
      ["soft", /(^| )(tendres?|softs?)( |$)/],
      ["medium", /(^| )(mediums?|mediuns?)( |$)/],
      ["hard", /(^| )(durs|hards?)( |$)/],
      ["wet", /(^| )(pluies?|pneus pluie|wets?|intermediaires?|inters?)( |$)/],
      ["dry", /(^| )(slicks?|secs)( |$)/],
    ],
    repairAll: /(^| )(repare tout|reparation complete|repare toute la voiture|on repare|repare la voiture|repare les degats)( |$)/,
    repairBody: /(^| )(repare (la )?carrosserie|carrosserie seulement|que la carrosserie)( |$)/,
    repairNone: /(^| )(ne repare rien|ne repare pas|pas de reparation|on ne repare pas|laisse les degats|pas la peine de reparer)( |$)/,
    penalty: /(^| )(purge|sers|fais) (la |ma )?penalite( |$)/,
    except: /(^| )tout sauf (l |la |le |les )?(essence|carburant|plein|energie|pneus|gommes|reparations?)( |$)/,
    exceptFuel: /essence|carburant|plein|energie/,
    exceptTyres: /pneus|gommes/,
    box: /(^| )(je rentre|je box|on box|box box|box ce tour|je m arrete|je fais (mon|un) arret|je passe au stand|je rentre ce tour)( |$)/,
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
    keep: /(^| )(no (tyres|tires|tyre change|tire change)|keep (the |my )?(tyres|tires)|same (tyres|tires)|don t change (the )?(tyres|tires)|leave (the )?(tyres|tires))( |$)/,
    compounds: [
      ["soft", /(^| )softs?( |$)/],
      ["medium", /(^| )mediums?( |$)/],
      ["hard", /(^| )hards?( |$)/],
      ["wet", /(^| )(wets?|rain (tyres|tires)|inters?|intermediates?)( |$)/],
      ["dry", /(^| )(slicks?|dry (tyres|tires))( |$)/],
    ],
    repairAll: /(^| )(repair (everything|all|it|the car|the damage)|fix (everything|it|the car|the damage)|full repair)( |$)/,
    repairBody: /(^| )(repair (the )?bodywork|bodywork only)( |$)/,
    repairNone: /(^| )(no repairs?|don t (repair|fix)|skip (the )?repairs?|leave the damage)( |$)/,
    penalty: /(^| )(serve (the |my )?penalty)( |$)/,
    except: /(^| )(everything|all) (but|except) (the )?(fuel|gas|energy|tyres|tires|repairs?)( |$)/,
    exceptFuel: /fuel|gas|energy/,
    exceptTyres: /tyres|tires/,
    box: /(^| )(box (this lap|box)|i m (boxing|pitting|coming in)|pitting this lap|coming in this lap|box now)( |$)/,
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
    keep: /(^| )(sin neumaticos|no cambies (los )?neumaticos|mismos neumaticos|deja los neumaticos|nada de neumaticos)( |$)/,
    compounds: [
      ["soft", /(^| )(blandos?|softs?)( |$)/],
      ["medium", /(^| )(medios|mediums?)( |$)/],
      ["hard", /(^| )(duros|hards?)( |$)/],
      ["wet", /(^| )(de lluvia|lluvia|mojado|wets?|intermedios?)( |$)/],
      ["dry", /(^| )(slicks?|secos)( |$)/],
    ],
    repairAll: /(^| )(repara(lo)? todo|reparacion completa|repara el coche|repara los danos)( |$)/,
    repairBody: /(^| )(repara (la )?carroceria|solo carroceria)( |$)/,
    repairNone: /(^| )(sin reparacion(es)?|no repares|nada de reparaciones)( |$)/,
    penalty: /(^| )(cumple|sirve) (la |mi )?penalizacion( |$)/,
    except: /(^| )todo menos (la |el |los )?(gasolina|combustible|energia|neumaticos|ruedas|reparacion(es)?)( |$)/,
    exceptFuel: /gasolina|combustible|energia/,
    exceptTyres: /neumaticos|ruedas/,
    box: /(^| )(entro|paro esta vuelta|box esta vuelta|entro en boxes|voy a boxes)( |$)/,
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
    keep: /(^| )(keine reifen|reifen (drauf )?lassen|gleiche reifen|reifen bleiben|keinen reifenwechsel)( |$)/,
    compounds: [
      ["soft", /(^| )(weiche[n]?|softs?)( |$)/],
      ["medium", /(^| )(mittlere[n]?|mediums?)( |$)/],
      ["hard", /(^| )(harte[n]?|hards?)( |$)/],
      ["wet", /(^| )(regenreifen|regen|wets?|intermediates?)( |$)/],
      ["dry", /(^| )(slicks?|trockenreifen)( |$)/],
    ],
    repairAll: /(^| )(alles reparieren|komplett reparieren|repariere alles|reparier alles|schaden reparieren)( |$)/,
    repairBody: /(^| )(karosserie reparieren|nur karosserie)( |$)/,
    repairNone: /(^| )(keine reparatur(en)?|nicht reparieren)( |$)/,
    penalty: /(^| )strafe (absitzen|abbussen|antreten)( |$)/,
    except: /(^| )alles ausser (dem |den |die |der )?(sprit|benzin|energie|reifen|reparatur(en)?)( |$)/,
    exceptFuel: /sprit|benzin|energie/,
    exceptTyres: /reifen/,
    box: /(^| )(ich komme rein|box diese runde|ich gehe in die box|box box)( |$)/,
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
    keep: /(^| )(niente gomme|tieni le gomme|stesse gomme|non cambiare (le )?gomme|lascia le gomme)( |$)/,
    compounds: [
      ["soft", /(^| )(morbide|soft)( |$)/],
      ["medium", /(^| )(medie|medium)( |$)/],
      ["hard", /(^| )(dure|hard)( |$)/],
      ["wet", /(^| )(rain|da pioggia|pioggia|da bagnato|intermedie)( |$)/],
      ["dry", /(^| )(slick|da asciutto|asciutte)( |$)/],
    ],
    repairAll: /(^| )(ripara tutto|riparazione completa|ripara la macchina|ripara i danni)( |$)/,
    repairBody: /(^| )(ripara (la )?carrozzeria|solo carrozzeria)( |$)/,
    repairNone: /(^| )(niente riparazioni|non riparare|nessuna riparazione)( |$)/,
    penalty: /(^| )sconta (la )?penalita( |$)/,
    except: /(^| )tutto tranne (la |il |le |i )?(benzina|carburante|energia|gomme|pneumatici|riparazioni?)( |$)/,
    exceptFuel: /benzina|carburante|energia/,
    exceptTyres: /gomme|pneumatici/,
    box: /(^| )(rientro|box questo giro|mi fermo|entro ai box)( |$)/,
  },
};

const lexOf = (lang: string): Lex => LEX[lang.slice(0, 2).toLowerCase()] ?? LEX.en;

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
  const norm = dropCorrections(normIn, lang);
  const order: PitOrder = {};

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
  const frontAt = lastAt(norm, L.front);
  const rearAt = lastAt(norm, L.rear);
  const tyreTalk = changeAt >= 0 || ((frontAt >= 0 || rearAt >= 0) && keepAt < 0);
  if (keepAt >= 0 && keepAt >= changeAt) order.tyres = { kind: "keep", axle: "all" };
  else if (tyreTalk) {
    const axle = frontAt > rearAt ? "front" : rearAt > frontAt ? "rear" : "all";
    order.tyres = { kind: "change", axle, ...(compound ? { compound } : {}) };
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
  /(^| )(stand|stands|box|pit|pits|boxes|boxen|pneus?|gommes?|tyres?|tires?|neumaticos|reifen|gomme|essence|carburant|plein|fuel|gas|gasolina|combustible|sprit|benzin|benzina|carburante|energie|energy|energia|reservoir|tank|deposito|serbatoio|repar\w*|ripar\w*)( |$)/;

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
export const PIT_ORDER_AI_PROMPT = `You extract PIT STOP ORDERS from one radio sentence of a race driver (any of French, English, Spanish, German, Italian; imperfect speech-to-text).
Reply with ONE JSON object only, no text around it:
{"acte": "ordre"|"question"|"constat"|"condition"|"tiers", "box": true|null, "carburant": null|{"sorte": "plein"|"zero"|"litres"|"pct"|"tours"|"fin", "valeur": number|null}, "pneus": "changer"|"garder"|null, "essieu": "avant"|"arriere"|null, "gomme": "soft"|"medium"|"hard"|"wet"|"dry"|null, "reparation": "oui"|"non"|null}
Rules:
- "acte" is "ordre" only if the driver ORDERS something for HIS OWN next stop. A question (even without "?"), a statement or story in the past, a condition ("if", "it depends"), a vague wish, or a sentence about another driver: set every other field to null.
- box true if the driver says he is coming in (box this lap, je rentre, entro, ich komme rein, rientro).
- carburant: plein = fill up / 100 %; zero = no fuel / everything but fuel; litres + valeur; pct + valeur (half tank = 50, a quarter = 25); tours + number of laps; fin = enough to finish. On a correction ("20 no 25") keep the LAST value. Numbers in words become digits.
- pneus: changer (all or part, a named compound, new tyres); garder (no tyres, keep them, same tyres). essieu only if he names front or rear. gomme only if he names a compound.
- reparation: oui / non (no repairs, leave the damage). Merely mentioning damage is not an order.
- Anything not said: null. Never invent.`;
