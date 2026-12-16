/**
 * Sujet d'une question ouverte et demande de détail en néerlandais (`briefs.ts`). Comparés à
 * la phrase normalisée, sans accents et entourée de blancs : chaque motif prend un mot
 * entier. Les mots partagés avec une autre langue (« strategie », « pits », « leider »,
 * « de 5 ») ne sont pris que dans une tournure néerlandaise, pour ne pas changer la sienne.
 */

type Kind = "setup" | "rules" | "rivals" | "strategy" | "driving";

const rx = (list: string) => new RegExp(` (?:${list}) `);

export const NL_KIND_RX: Record<Kind, RegExp> = {
  setup: rx(
    "afstelling\\w*|afstellen|instelling\\w*|(?:achter|voor)?vleugels?|neerwaartse druk|stabilisator(?:stang\\w*|en)?|veren|dempers?|wielvlucht|toespoor|rijhoogte|differentieel|rembalans|remverdeling",
  ),
  rules: rx(
    "straf|straffen|strafje|strafpunten?|tijdstraf\\w*|doorrijstraf\\w*|baanlimiet\\w*|wat zijn de regels|(?:gele|blauwe|rode|groene|witte|zwarte) vlag(?:gen)?|vlaggen|wedstrijdleiding",
  ),
  rivals: rx(
    "nummer \\d{1,3}|(?:waar|hoe ver|achter|voor|op|is|rijdt|zit|doet|tegen) de \\d{1,3}|tegenstanders?|rivaal|rivalen|concurrenten|voor (?:me|mij|ons)|achter (?:me|mij|ons)|de leider|koploper|kop van de race|voorligger|achterligger|(?:wat is|hoe is) de stand",
  ),
  strategy: rx(
    "(?:mijn|onze|welke|andere|wat is de|beste) strategie|(?:mijn|onze|een|volgende|laatste|geen|hoeveel) pitstops?|pitstraat|pitten|(?:de|uit|in) de pits|de pits|naar binnen|binnenkomen|binnen komen|kom ik binnen|brandstof\\w*|benzine|bijtanken|energieverbruik|banden\\w*|(?:het|tot het) (?:einde|eind)|halen|uitrijden|volhouden|doorrijden|buiten blijven|hoelang|hoe lang",
  ),
  driving: rx(
    "rem|remmen|remt|geremd|aanremmen|rempunt\\w*|(?:ideale|mijn|andere|welke) lijn|bocht|bochten|snelheid|bochtsnelheid|onderstuur|overstuur|sneller|langzaam|langzamer|(?:ik|zo|veel|iets|seconden?|tienden?) (?:traag|trager)|verlies|tijdverlies|blokkeer\\w*|blokkeren\\w*|insturen|uitkomen|rijstijl|gas geven|op het gas|wielspin|slippen",
  ),
};

export const NL_DETAIL_RX = rx("leg (?:\\w+ ){0,4}uit|uitleggen|uitleg|waarom|hoezo|gedetailleerde?|uitgebreid|uitgebreider|meer details?|vertel (?:me |eens )?meer");
