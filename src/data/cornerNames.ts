/**
 * Numéros et noms OFFICIELS des virages, par circuit.
 *
 * Règles (SUIVI.md §7, D-94) : seulement les courses que le jeu reprend (WEC, ELMS, Le Mans,
 * IMSA) ou le circuit lui-même ; jamais la F1, l'IndyCar ou la NASCAR (Cris, 2026-12-26). Un
 * circuit dont la carte officielle ne correspond pas au tracé du jeu **n'est pas listé**.
 *
 * Positions (2026-12-18, D-94) : `at` = distance-tour du sommet (m) et `dir` = sens,
 * mesurés sur la géométrie du circuit, dans l'ordre et le sens de la carte officielle.
 * L'affichage vérifie le sens de chaque virage sur le tracé réel (`trackCorners.ts`) :
 * compter les virages ne suffit pas (Spa : 19 détectés = 19 officiels par hasard, et
 * Les Combes s'appelaient « 7, Malmedy »). Virage trop peu marqué pour être placé
 * sûrement : pas de `at`, il n'est pas affiché.
 *
 * Numéros : cartes de course du chronométreur officiel (`WEC`, `ELMS`, `IMSA` ci-dessous), relues le
 * 2026-12-26. Noms : le circuit ou l'ACO ; pas de noms de sponsors sans source officielle.
 */

export interface OfficialCorner {
  n: string;
  name: string | null;
  /** Distance-tour du sommet (m) ; absente si la position n'est pas sûre. */
  at?: number;
  /** +1 = gauche, −1 = droite (comme `detectTrackCorners`). */
  dir?: 1 | -1;
}

export interface CornerTable {
  /** Fragments du nom de circuit du jeu (normalisés) qui désignent la fiche. */
  match: string[];
  /** Longueur officielle (km), pour mémoire. */
  lengthKm: number;
  /** Virages dans l'ordre du tour (libellé officiel : « 1 », « 10A »…) ; `name: null` = numéro seul. */
  corners: OfficialCorner[];
  /** Fragments de nom qui écartent la fiche (variantes du circuit). */
  exclude?: string[];
  /** Longueur du tour (m) sur laquelle les positions `at` ont été relevées. */
  measuredM: number;
  /** Décalage maximal cherché entre la fiche et le tracé (m) ; 60 par défaut. */
  maxShiftM?: number;
  /** Sources officielles consultées. */
  sources: string[];
}

/** Cartes numérotées des courses, publiées par le chronométreur officiel (adresses seules : cartes protégées). */
const AK = "https://files.alkamelcloud.com/";
const WEC = `${AK}wec/results/`;
const ELMS = `${AK}elms/results/`;
const IMSA = "https://imsa.results.alkamelcloud.com/Results_NoticeBoard/";

const seq = (names: (string | null)[]): OfficialCorner[] => names.map((name, i) => ({ n: String(i + 1), name }));

/** Pose les positions : « L380 R470 - » = gauche à 380 m, droite à 470 m, non placé. */
function place(corners: OfficialCorner[], spec: string): OfficialCorner[] {
  const at = spec.trim().split(/\s+/);
  if (at.length !== corners.length) throw new Error(`positions : ${at.length} pour ${corners.length} virages`);
  return corners.map((c, i) => (at[i] === "-" ? c : { ...c, at: Number(at[i].slice(1)), dir: at[i][0] === "L" ? 1 : -1 }));
}

export const CORNER_TABLE: CornerTable[] = [
  {
    // Carte WEC 2026 : 19 virages ; noms et ordre confirmés par le circuit.
    match: ["francorchamps", "spa"],
    lengthKm: 7.004,
    measuredM: 6982,
    corners: place(
      seq([
        "La Source",
        "Eau Rouge",
        "Raidillon",
        "Raidillon",
        "Les Combes",
        "Les Combes",
        "Malmedy",
        "Bruxelles",
        "Jacky Ickx",
        "Pouhon",
        "Pouhon",
        "Fagnes",
        "Fagnes",
        "Campus",
        "Paul Frère",
        "Blanchimont",
        "Blanchimont",
        "Chicane",
        "Chicane",
      ]),
      "R275 L960 R1065 L1180 R2300 L2387 R2530 R2940 L3170 L3690 L3850 R4393 L4550 R4827 R5035 L5760 L6060 R6610 L6670",
    ),
    sources: [
      `${WEC}15_2026/02_SPA%20FRANCORCHAMPS/00_Event%20Info/Circuit%20Map.pdf`,
      "https://www.gt-world-challenge-europe.com/documents/notice/8367/Briefing+Notes+Spa+24Hrs.pdf",
      "https://www.spa-francorchamps.be/en/news/96_the-corners-of-the-spa-francorchamps-circuit",
    ],
  },
  {
    // Carte WEC 2026 : 11 virages (7 droites, 4 gauches selon le circuit).
    match: ["monza"],
    lengthKm: 5.793,
    measuredM: 5781,
    exclude: ["curvagrande"],
    corners: place(
      seq([
        "Prima Variante",
        "Prima Variante",
        "Curva Biassono",
        "Variante della Roggia",
        "Variante della Roggia",
        "Lesmo 1",
        "Lesmo 2",
        "Variante Ascari",
        "Variante Ascari",
        "Variante Ascari",
        "Curva Alboreto",
      ]),
      "R925 L975 R1480 L2145 R2190 R2575 R2868 L3950 R4065 L4165 R5200",
    ),
    sources: [
      `${WEC}15_2026/08_AUTODROMO%20NAZIONALE%20DI%20MONZA/00_Event%20Info/Circuit%20Map%20v2.pdf`,
      "https://www.monzanet.it/en/circuit/",
    ],
  },
  {
    // Noms attribués par le circuit (blog officiel 2023) ; 20 virages, antihoraire.
    match: ["circuitoftheamericas", "americas", "cota"],
    lengthKm: 5.513,
    measuredM: 5497,
    exclude: ["national"],
    corners: place(
      seq([
        "Big Red",
        null,
        "COTA Esses",
        "COTA Esses",
        "COTA Esses",
        null,
        null,
        null,
        null,
        null,
        "Bobby Pin",
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        "The Andretti",
      ]),
      "L655 R900 L1125 R1260 L1355 R1515 L1758 R1878 L1980 L2195 L2580 L3777 R3980 R4050 L4292 R4400 R4490 R4605 L5033 L5325",
    ),
    sources: [
      "https://circuitoftheamericas.com/blog/2023/9/29/cota-crash-course/",
      `${WEC}15_2026/05_CIRCUIT%20OF%20THE%20AMERICAS/00_Event%20Info/Circuit%20Map%20v3.pdf`,
    ],
  },
  {
    // Carte WEC : le virage 1 est Abbey. Noms : plan du circuit.
    match: ["silverstone"],
    lengthKm: 5.891,
    measuredM: 5869,
    exclude: ["national", "elms"],
    maxShiftM: 250,
    corners: place(
      seq([
        "Abbey",
        "Farm",
        "Village",
        "The Loop",
        "Aintree",
        "Brooklands",
        "Luffield",
        "Woodcote",
        "Copse",
        "Maggotts",
        "Maggotts",
        "Becketts",
        "Becketts",
        "Chapel",
        "Stowe",
        "Vale",
        "Club",
        "Club",
      ]),
      "R353 L578 R843 L1010 L1180 L1918 R2175 R2470 R3082 L3555 R3677 L3812 R3972 L4165 R5012 L5447 R5550 R5690",
    ),
    sources: [
      `${WEC}09_2019-2020/01_SILVERSTONE/Circuit%20Map.pdf`,
      "https://www.silverstone.co.uk/sites/default/files/pdf/The%20Classic%20Event%20Map_1.pdf",
    ],
  },
  {
    // Carte WEC 2025 : 16 virages, aucun nom officiel.
    match: ["lusail", "losail", "qatar"],
    lengthKm: 5.419,
    measuredM: 5405,
    exclude: ["short"],
    corners: place(
      seq(Array.from({ length: 16 }, () => null)),
      "R775 L1098 R1340 R1765 R1860 L2195 R2640 L2788 R2970 L3250 - R3785 R3935 R4240 L4505 R4982",
    ),
    sources: [
      `${WEC}14_2025/01_LOSAIL/00_Event%20Info/1_CircuitMap.pdf`,
    ],
  },
  {
    // ACO (numéros explicites), IMSA, circuit ; Fangio « entre 8 et 9 » → numéros seuls.
    // Sens et places : carte officielle IMSA 2025 et tracé du jeu.
    match: ["sebring"],
    lengthKm: 6.019,
    measuredM: 5820,
    exclude: ["school"],
    corners: place(
      seq([
        null,
        null,
        "Kristensen Corner",
        null,
        null,
        "Gurney Bend",
        "Hairpin",
        null,
        null,
        "Cunningham Corner",
        "Collier Curve",
        null,
        null,
        "Bishop Curve",
        "Gendebien Curve",
        "Le Mans Curve",
        "Sunset Bend",
      ]),
      "L525 R775 L928 R998 L1119 R1234 R1980 R2117 L2453 R2753 L2910 R3070 R3267 L3720 R4020 R4250 R5420",
    ),
    sources: [
      `${WEC}12_2023/01_SEBRING/00_Event%20information/Sebring_2023_WEC_CircuitMap_V2.pdf`,
      "https://www.24h-lemans.com/en/news/12-hours-of-sebring-legendary-race-track-6374",
      "https://www.24h-lemans.com/en/news/a-corner-for-kristensen-nine-time-winner-at-le-mans-at-the-sebring-circuit-23988",
      "https://www.sebringraceway.com/where-to-watch/",
    ],
  },
  {
    // Carte WEC 2026 : 15 virages. Noms : site de l'autodrome (14 et 15 n'y ont pas de nom).
    match: ["interlagos", "carlospace", "josecarlospace"],
    lengthKm: 4.309,
    measuredM: 4273,
    corners: place(
      seq([
        "S do Senna",
        "S do Senna",
        "Curva do Sol",
        "Descida do Lago",
        "Descida do Lago",
        "Ferradura",
        "Ferradura",
        "Laranjinha",
        "Pinheirinho",
        "Bico de Pato",
        "Mergulho",
        "Junção",
        "Café",
        null,
        null,
      ]),
      "L383 R475 L610 L1435 L1585 R2080 R2150 R2372 L2500 R2768 L2970 L3270 - - -",
    ),
    sources: [
      `${WEC}15_2026/04_SAO%20PAULO/00_Event%20Info/Circuit%20Map.pdf`,
      "https://autodromodeinterlagos.prefeitura.sp.gov.br/circuito",
      "https://autodromodeinterlagos.prefeitura.sp.gov.br/historia",
    ],
  },
  {
    // Carte officielle 2026 : 1 à 9, 10A, 10B, 11, 12 (10A/10B = la chicane).
    match: ["roadatlanta"],
    lengthKm: 4.088,
    measuredM: 4090,
    corners: place(
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10A", "10B", "11", "12"].map((n) => ({ n, name: null })),
      "R465 L700 R835 L960 L1410 R2000 R2145 - R3160 L3515 R3585 - R3915",
    ),
    sources: ["https://michelinracewayroadatlanta.com/track-info/track-map"],
  },
  {
    // Carte officielle du circuit (« Tracciato auto », 2025) : 21 virages.
    // Noms écrits sur cette même carte, à côté des virages qu'ils désignent.
    match: ["imola", "enzoedino"],
    lengthKm: 4.909,
    measuredM: 4901,
    corners: place(
      seq([
        null,
        "Variante Tamburello",
        "Variante Tamburello",
        "Variante Tamburello",
        "Variante Villeneuve",
        "Variante Villeneuve",
        "Tosa",
        null,
        "Piratella",
        null,
        "Acque Minerali",
        "Acque Minerali",
        null,
        "Curva Gresini",
        "Curva Gresini",
        null,
        null,
        "Rivazza",
        "Rivazza",
        null,
        null,
      ]),
      "- L685 R775 L922 L1338 R1420 L1705 - L2330 L2490 R2715 R2848 L2940 R3345 L3385 - R3930 L4135 L4260 - -",
    ),
    sources: [
      "https://www.autodromoimola.it/wp-content/uploads/2025/04/mappaTracciatoAUTO.jpg",
      `${WEC}15_2026/01_IMOLA/00_Event%20Info/1_Circuit%20Map.pdf`,
    ],
  },
  {
    // Carte WEC 2025 : 15 virages ; seul le 1 porte un nom, donné par le circuit.
    match: ["bahrain", "sakhir"],
    lengthKm: 5.412,
    measuredM: 5387,
    exclude: ["outer", "endurance", "paddock"],
    corners: place(
      seq(["Michael Schumacher", ...Array.from({ length: 14 }, () => null)]),
      "R750 L828 R967 R1543 L1775 R1905 L2035 R2272 L2625 L2725 L3500 R3850 R4132 R4860 R4953",
    ),
    sources: [
      `${WEC}14_2025/08_BAHRAIN%20INTERNATIONAL%20CIRCUIT/00_Event%20Info/Circuit%20Map.pdf`,
      "https://www.bahraingp.com/blog/events/our-grandstands/",
    ],
  },
  {
    // Tracé sans chicane, carte WEC 2026 : 14 virages ; aucun nom officiel publié.
    match: ["barcelona", "catalunya"],
    lengthKm: 4.657,
    measuredM: 4655,
    exclude: ["national", "moto"],
    corners: place(
      seq(Array.from({ length: 14 }, () => null)),
      "R833 L932 R1200 R1803 L2107 L2400 L2558 R2675 R2928 L3510 - R3795 R4085 R4350",
    ),
    sources: [`${WEC}15_2026/07_BARCELONA-CATALUNYA/00_Event%20Info/Circuit%20Map%20v1.pdf`],
  },
  {
    // Site du circuit : « Officially Turns 8 and 8A » ; Corkscrew renommé le 4/09/2026.
    match: ["lagunaseca", "laguna"],
    lengthKm: 3.602,
    measuredM: 3590,
    corners: place(
      [
        { n: "1", name: null },
        { n: "2", name: "Andretti Hairpin" },
        { n: "3", name: null },
        { n: "4", name: null },
        { n: "5", name: null },
        { n: "6", name: null },
        { n: "7", name: null },
        { n: "8", name: "Zanardi Corkscrew" },
        { n: "8A", name: "Zanardi Corkscrew" },
        { n: "9", name: "Rainey Curve" },
        { n: "10", name: null },
        { n: "11", name: null },
      ],
      "L230 L485 R798 R1055 L1540 L1955 - L2465 R2540 L2735 R2998 L3283",
    ),
    sources: [
      "https://weathertechraceway.com/pages/track-information",
      "https://weathertechraceway.com/blogs/news/the-zanardi-corkscrew-officially-dedicated-at-weathertech-raceway-laguna-seca",
    ],
  },
  {
    // Carte officielle de l'épreuve : 1 à 11 (noms de sponsors non retenus) ; fontaine et épingle (11) : IMSA.
    match: ["longbeach"],
    lengthKm: 3.167,
    measuredM: 3187,
    corners: place(
      seq([null, "Fountain", "Fountain", null, null, null, null, null, null, null, "Hairpin"]),
      "L732 R910 - R1055 R1212 L1645 - R1900 R2543 L2722 R2815",
    ),
    sources: [
      "https://gplb.com/circuit-map",
      `${IMSA}25_2025/07_Long%20Beach%20Street%20Circuit/04_Track%20Map.pdf`,
      "https://www.imsa.com/news/2023/04/10/long-beach-hairpin-can-cause-hairy-moments/",
    ],
  },
  {
    // Briefing IMSA 2026 : la Le Mans Chicane est le virage 7 entier et
    // les virages de l'ovale gardent leurs noms « Speedway ». Places : tracé du jeu.
    match: ["daytona"],
    lengthKm: 5.729,
    measuredM: 5734,
    corners: place(
      seq([null, null, "International Horseshoe", null, null, null, "Le Mans Chicane"]),
      "L465 - R960 L1450 R1805 L2225 R3895",
    ),
    sources: [
      "https://imsa.results.alkamelcloud.com/Results_NoticeBoard/26-2026/02_Rolex%2024%20-%20Daytona%20International%20Speedway/09_Briefing%20Photos/01_IWSC%20DRIVER%20BRIEFING.pdf",
      "https://www.imsa.com/news/2022/01/28/chicanes-at-daytona-le-mans-renamed-in-symbol-of-unity/",
    ],
  },
  {
    // Même tracé, départ des anciens stands : la carte ELMS 2026 compte de 1 (Copse) à 18 (Woodcote).
    match: ["silverstonegrandprixcircuitelms"],
    lengthKm: 5.891,
    measuredM: 5869,
    corners: place(
      seq([
        "Copse",
        "Maggotts",
        "Maggotts",
        "Becketts",
        "Becketts",
        "Chapel",
        "Stowe",
        "Vale",
        "Club",
        "Club",
        "Abbey",
        "Farm",
        "Village",
        "The Loop",
        "Aintree",
        "Brooklands",
        "Luffield",
        "Woodcote",
      ]),
      "R430 L903 R1025 L1160 R1320 L1513 R2360 L2795 R2898 R3038 R3570 L3795 R4060 L4227 L4397 L5135 R5392 R5687",
    ),
    sources: [
      `${ELMS}21_2026/05_SILVERSTONE/00_EVENT%20INFO/Circuit%20Map.pdf`,
      "https://www.silverstone.co.uk/sites/default/files/pdf/The%20Classic%20Event%20Map_1.pdf",
    ],
  },
  {
    // IMSA 2025 : carte des postes (1 à 14) et briefing ; sens relevés sur le tracé : 14 sur 14.
    match: ["indianapolis"],
    lengthKm: 3.925,
    measuredM: 3912,
    exclude: ["oval"],
    corners: place(
      seq(Array.from({ length: 14 }, () => null)),
      "R660 L770 R885 R1090 L1275 R1310 L2095 R2255 L2310 R2440 R2775 R3095 L3260 R3400",
    ),
    sources: [
      `${IMSA}25_2025/19_Indianapolis%20Motor%20Speedway/03_Track%20Map.pdf`,
      `${IMSA}25_2025/19_Indianapolis%20Motor%20Speedway/09_Briefing%20Photos/01_IWSC%20DRIVER%20BRIEFING.pdf`,
    ],
  },
  {
    // Carte ELMS 2026 et guide WEC : 15 virages, sens décrits un par un ; noms : site du circuit.
    match: ["algarve", "portimao"],
    lengthKm: 4.653,
    measuredM: 4635,
    corners: place(
      seq([null, null, "Lagos", null, "Torre VIP", null, null, null, null, null, null, null, null, null, "Galp"]),
      "R490 R583 R717 L905 L1465 L1690 R1875 R2040 L2565 R2640 R2750 L2955 L3150 R3445 R3840",
    ),
    sources: [
      "https://www.fiawec.com/en/news/two-weeks-until-portimao-the-track-explained/7613",
      `${ELMS}21_2026/06_AUTODROMO%20DO%20ALGARVE/00_EVENT%20INFO/Circuit%20Map.pdf`,
      "https://autodromodoalgarve.com/pt/o-complexo/pista-de-corrida/",
    ],
  },
  {
    // Carte officielle IMSA 2025 : 11 virages, 5 / 5A / 5B pour l'Inner Loop et le Carousel.
    // Places et sens : tracé du jeu, dont la ligne de départ n'est pas sûre (d'où `maxShiftM`).
    match: ["watkinsglen"],
    lengthKm: 5.552,
    measuredM: 5406,
    maxShiftM: 250,
    exclude: ["short"],
    corners: place(
      ["1", "2", "3", "4", "5", "5A", "5B", "6", "7", "8", "9", "10", "11"].map((n) => ({ n, name: null })),
      "R355 R740 L985 R1255 R1900 L2020 R2295 L2835 R3300 R3975 L4270 L4720 R4985",
    ),
    sources: [
      "https://imsa.results.alkamelcloud.com/Results_NoticeBoard/25_2025/14_Watkins%20Glen%20International/01_Event%20Maps.pdf",
    ],
  },
  {
    // Tracé ELMS avec chicane : 15 virages (carte ELMS 2026), Signes = 10. Places et sens : tracé du jeu.
    match: ["ricardelms"],
    lengthKm: 5.842,
    measuredM: 5798,
    corners: place(
      seq([null, null, null, null, null, null, null, null, null, "Signes", null, null, null, null, null]),
      "L650 R781 R1332 L1412 R1518 R1655 L1841 L2957 R3022 R3911 R4501 L4840 R4941 L5374 R5470",
    ),
    sources: [`${ELMS}21_2026/02_PAUL%20RICARD/00_EVENT%20INFO/Circuit%20Map.pdf`],
  },
  {
    // Sans chicane : cartes ELMS 2020 à 2024 (« 1AV2 »), 14 virages, Signes = 8 ; le Beausset en compte deux (9 et 10).
    match: ["paulricard1a"],
    lengthKm: 5.771,
    measuredM: 5758,
    exclude: ["short"],
    corners: place(
      seq([null, null, null, null, null, null, null, "Signes", null, null, null, null, null, null]),
      "L651 R782 R1332 L1413 R1519 R1655 L1842 R3871 R4375 R4466 L4799 R4900 L5334 R5430",
    ),
    sources: [
      `${ELMS}15_2020/03_PAUL%20RICARD%20240/00_Event%20Info/Circuit%20Map.pdf`,
      `${ELMS}19_2024/02_PAUL%20RICARD/00_EVENT%20INFORMATION/Circuit_Map.pdf`,
    ],
  },
  {
    // Noms : plan officiel du circuit, qui appelle aussi un virage « 13 ». Les autres numéros en
    // découlent : 16 virages au WEC, 6 gauches et 10 droites. 12 et 14 : pas de place sûre.
    match: ["fujispeedway"],
    lengthKm: 4.563,
    measuredM: 4536,
    exclude: ["classic"],
    corners: place(
      seq(["TGR", null, "Coca-Cola", "100R", "100R", "Advan", "300R", "300R", "300R", "Dunlop", "Dunlop", "Dunlop", null, "GR Supra", "GR Supra", "Panasonic"]),
      "R789 R985 L1345 R1600 R1769 L2032 R2290 R2420 R2570 R2866 L2916 - R3139 - L3422 R3690",
    ),
    sources: [
      `${WEC}15_2026/06_FUJI%20SPEEDWAY/00_Event%20Info/Circuit%20Map.pdf`,
      "https://www.fsw.tv/freeinfo/pdf-cms/SF_test_map.pdf",
      "https://www.fiawec.com/assets/fileuploads/5d/8a/5d8a3c3596e5d.pdf",
      "https://press.fiawec.com/assets/fileuploads/69/f3/69f36281048a5.pdf",
    ],
  },
  {
    // Carte WEC 2026 : T1 à T33. Noms : ACO ; chicanes 1 et 2 = celles des Hunaudières.
    // 9, 16, 18 et 19 : courbes prises à fond, trop peu marquées pour être placées.
    match: ["sarthe", "lemans"],
    lengthKm: 13.626,
    measuredM: 13640,
    exclude: ["mulsanne"],
    corners: place(
      seq([
        "Courbe Dunlop",
        "Chicane Dunlop",
        "Chicane Dunlop",
        null,
        null,
        "Esses de la Forêt",
        "Esses de la Forêt",
        "Tertre Rouge",
        null,
        "Chicane 1",
        "Chicane 1",
        "Chicane 1",
        "Chicane 2",
        "Chicane 2",
        "Chicane 2",
        null,
        "Mulsanne",
        null,
        null,
        "Indianapolis",
        "Indianapolis",
        "Arnage",
        "Virages Porsche",
        "Virages Porsche",
        "Virages Porsche",
        "Virages Porsche",
        "Virages Porsche",
        null,
        null,
        "Chicane Ford",
        "Chicane Ford",
        "Chicane Ford",
        "Chicane Ford",
      ]),
      "R630 L830 R910 L1095 R1280 L1470 R1590 R1910 - R4050 L4110 R4230 L6010 R6090 L6210 - R7730 - - R9670 L9850 R10170 R11530 L11790 L11990 R12230 L12390 R12690 L12805 L13250 R13310 L13390 R13450",
    ),
    sources: [
      `${WEC}15_2026/03_LE%20MANS/00_Event%20Info/Circuit%20Map%20v3.pdf`,
      "https://www.24h-lemans.com/en/news/a-tough-yet-exhilarating-circuit-49101",
      "https://www.24h-lemans.com/en/news/24-hours-of-le-mans-the-legendary-spots-on-the-circuit-de-la-sarthe-19372",
    ],
  },
];
