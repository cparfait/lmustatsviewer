/**
 * Suite « phrases mal comprises » (26/12) : tour d'arrêt dit en premier, ressenti pris
 * pour des pneus, quantité demandée prise pour un ordre, réglage du spotter pris pour une question.
 */

import { section, eq, ok } from "../assert";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { normalize, route } from "@/lib/engineer/router";
import { answerIntent } from "@/lib/engineer/answers";
import { checkFeel, feelTyres } from "@/lib/engineer/carFeel";
import { enoughVerdict, parseEnough } from "@/lib/engineer/enough";
import { RadioPolicy } from "@/lib/engineer/policy";
import { engineer } from "@/lib/engineer/state";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";
import nl from "@/i18n/nl";
import pl from "@/i18n/pl";
import ru from "@/i18n/ru";
import { parsePitOrder } from "@/lib/engineer/pitRequest";
import { plannedPitLap } from "@/lib/engineer/pitWindow";

const LATER:[string,string,number][]=[
["fr","Encore 2 tours et je box",13], ["fr","Encore deux tours et je rentre",13], ["fr","Je fais encore 2 tours et je rentre",13], ["fr","Encore un tour puis je m'arrête",12],
["en","Two more laps then I box",13], ["en","2 more laps and I'm pitting",13], ["en","Another 2 laps and box",13], ["en","One more lap then I'll come in",12],
["es","Dos vueltas más y entro",13], ["es","Otras 2 vueltas y paro",13],
["de","Noch 2 Runden, dann komme ich rein",13], ["de","Noch zwei Runden und dann Box",13],
["it","Ancora 2 giri e rientro",13], ["it","Altri due giri e poi mi fermo",13],
["pt","Mais 2 voltas e entro",13], ["pt","Mais duas voltas e depois eu paro",13],
["nl","Nog 2 ronden en dan kom ik binnen",13], ["nl","Nog twee ronden en ik box",13],
["pl","Jeszcze 2 okrążenia i zjeżdżam",13], ["pl","Jeszcze dwa okrążenia i boks",13],
["ru","Ещё 2 круга и заезжаю",13], ["ru","Ещё два круга и в боксы",13]];
const FEEL:[string,string][]=[
["fr","Le train avant flotte"], ["fr","L'avant glisse"], ["fr","Le train arrière décroche"], ["fr","L'avant gauche bloque"], ["fr","L'arrière est instable"],
["en","The front end is floating"], ["en","The rear is sliding"], ["en","The front left is locking"], ["en","The rear feels loose"], ["en","Front tyres are sliding"],
["es","El tren delantero flota"], ["es","El tren trasero desliza"], ["es","La parte de atrás está suelta"],
["de","Die Vorderachse schwimmt"], ["de","Die Hinterachse rutscht"], ["de","Das Heck bricht aus"],
["it","L'anteriore galleggia"], ["it","Il posteriore scivola"], ["it","Le gomme anteriori scivolano"],
["pt","A dianteira está flutuando"], ["pt","A traseira escorrega"],
["nl","De vooras zweeft"], ["nl","De achterkant glijdt"],
["pl","Przód pływa"], ["pl","Tył się ślizga"], ["ru","Перед плавает"], ["ru","Зад скользит"]];
const ENOUGH:[string,string][]=[
["fr","47 pour cent, ça suffit pour 20 minutes ?"], ["fr","40 litres ça suffit pour finir"], ["fr","30 litres suffiront pour 10 tours ?"], ["fr","50 % c'est assez pour finir ?"],
["en","Is 47 percent enough for 20 minutes?"], ["en","47 percent is enough for 20 minutes?"], ["en","40 litres enough to finish?"], ["en","Will 40 litres last 20 minutes?"],
["es","¿47 por ciento basta para 20 minutos?"], ["es","¿40 litros son suficientes para terminar?"],
["de","Reichen 40 Liter für 20 Minuten?"], ["de","47 Prozent reicht für 20 Minuten?"], ["de","Sind 40 Liter genug?"],
["it","Il 47 per cento basta per 20 minuti?"], ["it","40 litri bastano per finire?"],
["pt","47 por cento chega para 20 minutos?"], ["pt","40 litros são suficientes para terminar?"],
["fr","40 litres, ça suffit"], ["en","40 litres, enough?"], ["es","40 litros, ¿es suficiente?"], ["de","40 Liter, reicht das?"], ["it","40 litri, bastano?"], ["pt","40 litros, chega?"], ["nl","40 liter, is dat genoeg?"], ["pl","40 litrów, wystarczy?"], ["ru","40 литров, хватит?"],
["nl","Is 47 procent genoeg voor 20 minuten?"], ["pl","47 procent wystarczy na 20 minut?"], ["ru","47 процентов хватит на 20 минут?"]];
const SPOT:[string,string][]=[
["fr","Spotter seulement pour les voitures à côté"], ["es","No me avises de los coches al lado"], ["de","Melde keine Autos neben mir mehr"], ["it","Non annunciare le macchine di fianco"], ["pt","Não avisa os carros do lado"], ["nl","Meld geen auto's naast mij meer"], ["pl","Nie mów o autach obok"], ["ru","Не говори о машинах рядом"],
["fr","Annonce seulement les voitures à côté"], ["fr","Dis-moi seulement les voitures à côté"], ["fr","N'annonce plus les voitures à côté"],
["en","Only call cars alongside"], ["en","Only tell me about cars alongside"], ["en","Stop calling cars alongside"],
["es","Avísame solo de los coches al lado"], ["es","Anuncia solo los coches al lado"],
["de","Sag nur Autos neben mir an"], ["de","Melde nur die Autos neben mir"],
["it","Annuncia solo le macchine di fianco"], ["it","Dimmi solo le macchine accanto"],
["pt","Anuncia só os carros ao lado"], ["pt","Avisa só os carros do lado"],
["nl","Meld alleen auto's naast mij"], ["pl","Mów tylko o autach obok"], ["ru","Говори только о машинах рядом"]];
/** Phrases voisines qui doivent garder leur sens. */
const KEEP:[string,string,string][]=[
["fr","Mets 47 pour cent, ça suffira","pitOrder"], ["fr","Mets assez pour finir","pitOrder"], ["fr","Change le train avant, il glisse","pitOrder"], ["fr","Le train avant","pitOrder"], ["fr","Mets des durs à l'avant gauche","pitOrder"],
["en","Put in 40 litres, that's enough","pitOrder"], ["en","Change the front tyres, they're sliding","pitTyresFront"], ["en","Front tyres only","pitOrder"],
["de","40 Liter tanken, das reicht","fuel"], ["it","Metti 40 litri, basta così","pitFuelAdd"], ["pt","Coloca 40 litros, chega","pitFuelAdd"], ["es","Pon 40 litros, es suficiente","pitFuelAdd"],
["fr","47 pour cent","pitOrder"], ["fr","Mets 40 litres, ça suffit pour finir","pitOrder"], ["fr","Pneus neufs à l'avant, ça glisse","pitOrder"], ["fr","Je box, l'avant glisse","pitOrder"], ["fr","Dis juste si j'ai une voiture à gauche","sideCheck"], ["fr","J'ai quelqu'un à côté ?","sideCheck"], ["fr","Une voiture à côté ?","sideCheck"], ["en","Car alongside?","sideCheck"], ["en","Anyone alongside?","sideCheck"], ["fr","Dis-moi si j'ai une voiture à côté","sideCheck"], ["en","Tell me if there's a car on my left","sideCheck"], ["de","Ist jemand neben mir?","sideCheck"]];

const OFF = /^(N'annonce|Stop|No me|Melde keine|Non |Não|Meld geen|Nie |Не )/;
const DICTS: Record<string, { live: Record<string, string> }> = { fr, en, es, de, it, pt, "pt-PT": ptPT, nl, pl, ru } as never;
const t = ((k: string, o?: Record<string, unknown>) =>
  o && Object.keys(o).length ? `${k}(${Object.entries(o).map(([a, b]) => `${a}=${b}`).join(",")})` : k) as never;

const isPit = (said: string, lang: string) => /^pit/.test(route(said, lang).intent ?? "");

export function run(): void {
  section("26/12 — « encore N tours et je box » : le tour est gardé");
  for (const [l, said, lap] of LATER) {
    const r = route(said, l);
    eq([r.intent, plannedPitLap(r.norm, 10)], ["pitOrder", lap], `${l} « ${said} »`);
  }
  eq(plannedPitLap("encore 2 tours et je rentre pas", 10), null, "refus : aucun arrêt prévu");
  eq(plannedPitLap("il reste 2 tours et je rentre", 10), null, "« il reste 2 tours » : pas un tour d'arrêt");

  section("26/12 — ressenti : jamais un changement de pneus");
  for (const [l, said] of FEEL) ok(["carFeel", "whyLock"].includes(route(said, l).intent ?? ""), `${l} « ${said} »`);
  eq(parsePitOrder("je box l avant glisse", "fr"), { box: true }, "« je box, l'avant glisse » : l'arrêt, sans les pneus");

  section("26/12 — « ça suffit pour… ? » : jamais un ordre d'essence");
  for (const [l, said] of ENOUGH) eq(route(said, l).intent, "fuelEnough", `${l} « ${said} »`);
  eq(route("C'est assez pour 20 tours ?", "fr").intent, "fuel", "sans quantité : ce qu'il y a à bord");

  section("26/12 — « annonce seulement les voitures à côté » : le réglage du spotter");
  for (const [l, said] of SPOT) eq(route(said, l).intent, OFF.test(said) ? "spotterOff" : "spotterSides", `${l} « ${said} »`);

  section("26/12 — phrases voisines inchangées");
  for (const [l, said, intent] of KEEP) eq(route(said, l).intent, intent, `${l} « ${said} »`);
  for (const [l, said] of [["fr", "La voiture de devant glisse"], ["en", "The car ahead is sliding"], ["fr", "Pourquoi l'avant glisse ?"], ["fr", "L'arrière ne glisse plus"], ["en", "Should I move the bias, the rear is locking"]])
    ok(route(said, l).intent !== "carFeel", `${l} « ${said} » : pas un ressenti`);

  answers();
}

function answers(): void {
  section("26/12 — « ça suffit ? » : lecture et verdict");
  const ask = (s: string, l: string) => parseEnough(normalize(s, l))!;
  eq(ask("47 %, ça suffit pour 20 minutes ?", "fr"), { unit: "pct", value: 47, target: { kind: "time", seconds: 1200 }, bare: false }, "pour cent et minutes");
  eq(ask("40 литров хватит на 10 кругов?", "ru").target, { kind: "laps", laps: 10 }, "russe, tours");
  eq(ask("40 litres ça suffit pour finir", "fr"), { unit: "litres", value: 40, target: { kind: "finish" }, bare: false }, "jusqu'à l'arrivée");
  eq(ask("40 litres, ça suffit", "fr").bare, true, "sans distance : la phrase à dire sera donnée");
  eq(ask("40 litres suffisent pour le relais ?", "fr").target, { kind: "stint" }, "relais : autonomie seule");
  eq(ask("50 % suffit pour une demi-heure ?", "fr").target, { kind: "time", seconds: 1800 }, "demi-heure");
  eq([ask("10 gallons, is that enough?", "en").unit, ask("10 gallons, is that enough?", "en").value], ["litres", 37.85], "gallons comptés en litres");
  const base = { hasEnergy: false, energyPerLap: null, fuelPerLap: 4, capacityL: 100, lapS: 120, lapsToCover: 12.4, reserveLaps: 1, finishMarginLaps: 0 };
  const v = (s: string, x = {}) => enoughVerdict(ask(s, "fr"), { ...base, ...x });
  eq(v("40 litres suffisent pour 10 tours"), { verdict: "yes", laps: 10, need: 10 }, "40 L à 4 L par tour : 10 tours");
  eq(v("40 litres suffisent pour 11 tours"), { verdict: "no", laps: 10, need: 11 }, "11 tours : non");
  eq(v("47 % suffit pour 20 minutes"), { verdict: "yes", laps: 11, need: 10 }, "sans énergie virtuelle : pour cent du réservoir");
  eq(v("47 % suffit pour 20 minutes", { hasEnergy: true, energyPerLap: 0.05 }), { verdict: "no", laps: 9, need: 10 }, "énergie virtuelle : pour cent d'énergie");
  eq(v("47 % suffit pour 20 minutes", { hasEnergy: true }), { verdict: "unknown" }, "énergie non mesurée : jamais déduite des litres");
  eq(v("60 litres suffisent pour finir"), { verdict: "yes", laps: 15, need: 13 }, "finir avec la réserve");
  eq(v("52 litres suffisent pour finir"), { verdict: "tight", laps: 13, need: 13 }, "finir sous la réserve : juste");
  eq(v("40 litres suffisent pour finir"), { verdict: "no", laps: 10, need: 13 }, "finir : non");
  eq(v("40 litres, ça suffit", { lapsToCover: null }), { verdict: "range", laps: 10 }, "distance inconnue : autonomie seule");

  section("26/12 — ressenti comparé aux mesures");
  const sym = (symptom: string, severity: string) => ({ symptom, phase: "mid", regime: "slow", severity, dist: null, driver: null }) as never;
  eq(checkFeel("understeer", null), { verdict: "unknown" }, "aucune mesure");
  eq(checkFeel("understeer", { laps: 1, symptoms: [] }), { verdict: "unknown" }, "un seul tour");
  eq(checkFeel("understeer", { laps: 5, symptoms: [sym("oversteer", "strong")] }), { verdict: "clean", laps: 5 }, "le défaut inverse ne confirme pas");
  eq(checkFeel("oversteer", { laps: 5, symptoms: [sym("oversteer", "light"), sym("brakeInstability", "strong")] }), { verdict: "seen", symptom: sym("brakeInstability", "strong") }, "le plus marqué d'abord");
  eq(feelTyres("understeer", [50, 52, 80, 80], [65, 95]), { front: true, cold: true, temp: 51 }, "pneus avant froids");
  eq(feelTyres("oversteer", [50, 52, 80, 80], [65, 95]), null, "arrière dans sa plage");

  section("26/12 — réponses complètes");
  const live = sampleLiveData(0);
  const opts = { pitLossSec: 30, fuelReserveLaps: 1 };
  const say = (s: string) => answerIntent(route(s, "fr").intent!, live, t, { ...opts, norm: route(s, "fr").norm, lang: "fr" });
  ok(/^live\.spEnough(Yes|No|Tight|Range)\(/.test(say("40 litres, ça suffit pour 5 tours ?")), `chiffre : ${say("40 litres, ça suffit pour 5 tours ?")}`);
  ok(/spEnoughSayL|pitReqEnergyPct/.test(say("40 litres, ça suffit")), `phrase d'ordre rappelée : ${say("40 litres, ça suffit")}`);
  ok(/^live\.spFeel/.test(say("Le train avant flotte")), `ressenti : ${say("Le train avant flotte")}`);
  const mode = engineer.spotterMode;
  eq([say("Annonce seulement les voitures à côté"), engineer.spotterMode], ["live.aSpotterSides", "sides"], "spotter : à côté seulement");
  eq([say("Remets le spotter"), engineer.spotterMode], ["live.aSpotterOn", "on"], "« remets le spotter » rend tout");
  engineer.spotterMode = mode;

  section("26/12 — « à côté seulement » : le reste du trafic se tait, pas les drapeaux");
  const ctx = { nowS: 500, lap: 5, isRace: true, racing: true, inPits: false, finished: false, remainingS: 3000, lapsLeft: 20, pitstops: 0, nearestGapS: 9, phases: false, budgets: false };
  const c = (key: string, prio = "normal") => ({ key, prio, text: key }) as never;
  const list = [c("faster:X"), c("traffic:pack"), c("approach:GT3"), c("blue:X"), c("flag:yellow", "critical"), c("fuel:laps")];
  const keys = (sidesOnly: boolean) => new RadioPolicy(null).filter(list, { ...ctx, sidesOnly }).map((x) => x.key);
  eq(keys(true), ["blue:X", "flag:yellow", "fuel:laps"], "à côté seulement");
  eq(keys(false).length, 6, "réglage normal : tout passe");

  section("26/12 — la phrase d'ordre conseillée est bien un ordre");
  for (const [l, d] of Object.entries(DICTS))
    for (const k of ["spEnoughSayL", "spEnoughSayPct"]) {
      const said = d.live[k].slice(d.live[k].lastIndexOf(": ") + 2).replace("{{n}}", "40");
      ok(isPit(said, l), `${l} « ${said} » → ${route(said, l).intent}`);
    }
}
