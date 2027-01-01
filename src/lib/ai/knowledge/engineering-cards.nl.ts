/**
 * Fiches d'ingénieur en néerlandais : mots-clés et phrase radio, par id de fiche
 * (`engineering-cards.ts`). Mots-clés sans accents ; mot seul = début de mot, mot composé =
 * suite exacte.
 */

export interface NlCard {
  keywords: string[];
  radio?: string;
}

export const NL_CARDS: Record<string, NlCard> = {
  understeer_entry: {
    keywords: ["onderstuur", "onderstuurt", "draait niet in", "stuurt niet in", "wil niet insturen", "wil niet draaien", "wil niet sturen", "schuift rechtdoor", "gaat rechtdoor", "over de voorkant", "voorkant schuift", "voorkant glijdt", "voorwielen glijden"],
    radio: "Onderstuur bij het insturen: laat de rem geleidelijker los, zodat de voorkant belast blijft, en ga iets langzamer de bocht in. In de setup helpt een klik zachtere stabilisatorstang voor.",
  },
  oversteer_exit: {
    keywords: ["overstuur bij uitkomen", "overstuur bij het uitkomen", "overstuur uit de bocht", "overstuur de bocht uit", "overstuur op het gas", "overstuur bij het gas geven", "breekt uit op het gas", "breekt uit bij het uitkomen", "achterkant breekt uit", "achterkant glijdt weg", "achterkant schuift weg", "wielspin", "doorslipp", "doorspin", "spinnende wielen", "wielen spinnen"],
    radio: "Overstuur bij het uitkomen: geef geleidelijker gas en stuur eerst recht voor je volgas gaat. Blijft het gebeuren, zet de tractiecontrole dan een klik hoger.",
  },
  oversteer_entry: {
    keywords: ["overstuur bij het remmen", "overstuur bij remmen", "overstuur bij insturen", "overstuur bij het insturen", "overstuur onder remmen", "onstabiel bij het remmen", "instabiel bij het remmen", "onrustig bij het remmen", "onstabiel onder remmen", "instabiel onder remmen", "onstabiel op de rem", "instabiel op de rem", "los bij het remmen", "achterkant los op de rem"],
    radio: "Onstabiel bij het remmen: zet de rembalans een half punt naar voren en schakel rustiger terug. Rem in een rechte lijn en stuur dan pas in.",
  },
  tyre_temp_spread: {
    keywords: ["binnenkant warmer", "binnenkant heter", "buitenkant warmer", "buitenkant heter", "binnenkant te warm", "binnenkant te heet", "midden warmer", "temperatuurverschil", "binnentemperatuur", "wielvlucht"],
    radio: "Kijk naar het verschil over de band: binnenkant veel warmer, te veel camber; midden warmer dan de randen, te veel druk; randen warmer, te weinig druk.",
  },
  rain_driving: {
    keywords: ["natte", "kletsnat", "het is nat", "baan is nat", "in het nat", "op nat"],
    radio: "In de regen: ga van de ideale lijn af, het rubber is glad; mijd kerbs en geverfde lijnen, rem eerder en rechtuit, en doe alles heel soepel.",
  },
  fuel_saving: {
    keywords: ["besparen", "bespaar", "spaar", "zuinig", "minder verbruik", "laten uitrollen", "eerder van het gas"],
    radio: "Om te sparen: ga aan het eind van lange rechte stukken iets voor je rempunt van het gas en schakel eerder op. Houd je snelheid in de bochten vast.",
  },
  cold_tyres_outlap: {
    keywords: ["koude banden", "banden koud", "banden zijn koud", "banden zijn nog koud", "banden nog koud", "banden zijn te koud", "banden te koud", "banden opwarmen", "warm ik mijn banden", "warm ik de banden", "uitrijronde", "opwarmronde"],
    radio: "Koude banden: rijd de eerste twee ronden rustig, mijd kerbs en grote stoten gas, en rem iets eerder, want je remmen zijn ook koud.",
  },
  traffic_multiclass: {
    keywords: ["het verkeer", "in verkeer", "druk verkeer", "veel verkeer", "met verkeer", "inhalen", "inhaal", "dubbelen", "achterblijver", "snellere klasse", "langzamere klasse", "langzamere auto s", "snellere auto s"],
    radio: "Verkeer: rijd voorspelbaar en houd je lijn als er een snellere klasse aankomt. Haal langzamere auto's in op een recht stuk, niet in de remzone.",
  },
  brake_bias: { keywords: ["rembalans", "remverdeling", "remkrachtverdeling", "blokkeer", "blokkeren", "blokkerend"] },
  undercut_overcut: { keywords: ["eerder stoppen", "eerder pitten", "eerder binnenkomen", "eerder naar binnen", "langer buiten", "buiten blijven", "blijf ik buiten", "langer doorrijden"] },
  tyre_pressure_lmu: { keywords: ["bandenspanning", "bandspanning", "bandendruk", "de druk", "drukken van de banden"] },
};

/** Mot néerlandais courant qui commence comme un mot-clé d'une autre langue (« weten » et « wet »). */
export const NL_NOT_KEYWORD = /^weten/;
