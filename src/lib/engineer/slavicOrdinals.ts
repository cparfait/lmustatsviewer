/**
 * Ordinaux russes et polonais ramenés à des chiffres, à tous les cas (« в третьем повороте »,
 * « na piątym zakręcie », « двадцать первый ») — module pur. Texte attendu : normalisé et
 * latinisé, nombres cardinaux déjà en chiffres (`router.normalize`).
 */
import { latinize } from "@/lib/latinize";

const STEMS: Record<string, [string, number][]> = {
  ru: ([
    ["одиннадцат", 11], ["двенадцат", 12], ["тринадцат", 13], ["четырнадцат", 14], ["пятнадцат", 15], ["шестнадцат", 16],
    ["семнадцат", 17], ["восемнадцат", 18], ["девятнадцат", 19], ["двадцат", 20], ["тридцат", 30],
    ["перв", 1], ["втор", 2], ["трет", 3], ["четверт", 4], ["пят", 5], ["шест", 6], ["седьм", 7], ["восьм", 8], ["девят", 9], ["десят", 10],
  ] as [string, number][]).map(([s, v]) => [latinize(s), v]),
  pl: [
    ["jedenast", 11], ["dwunast", 12], ["trzynast", 13], ["czternast", 14], ["pietnast", 15], ["szesnast", 16], ["siedemnast", 17],
    ["osiemnast", 18], ["dziewietnast", 19], ["dwudziest", 20], ["trzydziest", 30],
    ["pierwsz", 1], ["drug", 2], ["trzec", 3], ["czwart", 4], ["piat", 5], ["szost", 6], ["siodm", 7], ["osm", 8], ["dziewiat", 9], ["dziesiat", 10],
  ],
};
/** Terminaisons d'adjectif (pas « -ь », « -и » : ce serait le cardinal « пять », « пяти »). */
const ENDINGS: Record<string, string> = {
  ru: ["ый", "ой", "ий", "ого", "его", "ому", "ему", "ом", "ем", "ым", "им", "ая", "ую", "ья", "ью", "ей", "ьего", "ьему", "ьем", "ьим"].map((e) => latinize(e)).join("|"),
  pl: "iego|iemu|iej|im|ie|ia|i|ego|emu|ej|ym|y|a",
};
/** Le numéro dit comme un nom (« семёрка », « siódemka »). */
const NICKS: Record<string, [string, number][]> = {
  ru: ([["единичк", 1], ["двойк", 2], ["тройк", 3], ["четверк", 4], ["пятерк", 5], ["шестерк", 6], ["семерк", 7], ["восьмерк", 8], ["девятк", 9], ["десятк", 10]] as [string, number][]).map(([s, v]) => [latinize(s), v]),
  pl: [["jedynk", 1], ["dwojk", 2], ["trojk", 3], ["czwork", 4], ["piatk", 5], ["szostk", 6], ["siodemk", 7], ["osemk", 8], ["dziewiatk", 9], ["dziesiatk", 10]],
};
const NICK_END = "(?:a|u|i|y|e|oy|ey|ie)";

const REPLACERS: Record<string, { ord: RegExp; nick: RegExp; value: Map<string, number> }> = Object.fromEntries(
  Object.keys(STEMS).map((l) => [
    l,
    {
      ord: new RegExp(`\\b(?:(20|30) )?(${STEMS[l].map(([s]) => s).join("|")})(?:${ENDINGS[l]})\\b`, "g"),
      nick: new RegExp(`\\b()(${NICKS[l].map(([s]) => s).join("|")})${NICK_END}\\b`, "g"),
      value: new Map([...STEMS[l], ...NICKS[l]]),
    },
  ]),
);

/** Ordinaux en chiffres (ru, pl) ; autre langue : texte rendu tel quel. `nicks` : « семёрка » aussi. */
export function slavicOrdinals(norm: string, lang: string, nicks = false): string {
  const r = REPLACERS[(lang || "").slice(0, 2).toLowerCase()];
  if (!r) return norm;
  const to = (_: string, tens: string | undefined, stem: string) => {
    const v = r.value.get(stem) ?? 0;
    // « 20 » puis « 21e » : seules les unités s'ajoutent à une dizaine.
    return tens ? (v < 10 ? String(Number(tens) + v) : `${tens} ${v}`) : String(v);
  };
  const out = norm.replace(r.ord, to);
  return nicks ? out.replace(r.nick, to) : out;
}
