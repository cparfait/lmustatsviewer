/**
 * Numéros et noms OFFICIELS des virages, par circuit.
 *
 * Règles (SUIVI.md §7) : sources officielles uniquement (site du circuit,
 * carte officielle, FIA / F1 / ACO / IMSA), recoupées ; un circuit dont la
 * numérotation est ambiguë ou dont la carte officielle ne correspond pas au
 * tracé du jeu **n'est pas listé**.
 *
 * Positions (2026-12-18, D-94) : `at` = distance-tour du sommet (m) et `dir` = sens,
 * mesurés sur la géométrie du circuit, dans l'ordre et le sens de la carte officielle.
 * L'affichage vérifie le sens de chaque virage sur le tracé réel (`trackCorners.ts`) :
 * compter les virages ne suffit pas (Spa : 19 détectés = 19 officiels par hasard, et
 * Les Combes s'appelaient « 7, Malmedy »). Virage trop peu marqué pour être placé
 * sûrement : pas de `at`, il n'est pas affiché.
 *
 * Écartés (2026-10-16) :
 * - Circuit de la Sarthe : l'ACO ne numérote pas les virages (sections
 *   nommées seulement), les numérotations T1..Tn des sites tiers se contredisent ;
 * Endurance d'abord : le nombre de virages du dossier de presse WEC 2026 est le nôtre à Imola,
 * Interlagos, COTA, Lusail, Barcelone et Bahreïn (2025). Seul écart : Spa, 20 pour le WEC,
 * 19 ici (F1), sans carte numérotée du WEC ; nos numéros sont ceux du briefing des 24 Heures de Spa (GT3) et de la carte FIA 2025.
 * Partiels (numéro seul quand le rattachement numéro → nom n'est pas officiel) :
 * Sebring, Interlagos, Imola (carte du circuit : 21 virages, ≠ F1 : 19),
 * Daytona (numéros IMSA).
 * Long Beach : numéros seuls (noms de sponsors annuels). Numéros seuls (aucun nom officiel) : Lusail,
 * Road Atlanta, Barcelone (noms de sponsors sans source officielle).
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

const seq = (names: (string | null)[]): OfficialCorner[] => names.map((name, i) => ({ n: String(i + 1), name }));

/** Pose les positions : « L380 R470 - » = gauche à 380 m, droite à 470 m, non placé. */
function place(corners: OfficialCorner[], spec: string): OfficialCorner[] {
  const at = spec.trim().split(/\s+/);
  if (at.length !== corners.length) throw new Error(`positions : ${at.length} pour ${corners.length} virages`);
  return corners.map((c, i) => (at[i] === "-" ? c : { ...c, at: Number(at[i].slice(1)), dir: at[i][0] === "L" ? 1 : -1 }));
}

export const CORNER_TABLE: CornerTable[] = [
  {
    // Numérotation F1 (19 virages) ; noms et ordre confirmés par le circuit.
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
      "https://www.formula1.com/en/latest/article/explained-how-every-corner-at-the-circuit-de-spa-francorchamps-got-its-name.1o6cyXf5F6q9VFFcgMqTqs",
      "https://www.gt-world-challenge-europe.com/documents/notice/8367/Briefing+Notes+Spa+24Hrs.pdf",
      "https://www.spa-francorchamps.be/en/news/96_the-corners-of-the-spa-francorchamps-circuit",
    ],
  },
  {
    // Numérotation F1 (11 virages), confirmée par le circuit (7 droites, 4 gauches).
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
      "https://www.formula1.com/en/latest/article/explained-how-every-corner-at-monza-got-its-name.53lIthEwI2Ko9BC8YRnuZK",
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
    sources: ["https://circuitoftheamericas.com/blog/2023/9/29/cota-crash-course/"],
  },
  {
    // formula1.com + FIA ; T12 encadré par T11 Maggotts et T13 Becketts.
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
      "https://www.formula1.com/en/latest/article/whats-in-a-name-the-history-behind-silverstones-iconic-corners.4Q3miKVCXBkz5rKtyYnL5z",
      "https://api.fia.com/sites/default/files/2019_british_gp_preview_1.pdf",
    ],
  },
  {
    // Carte FIA (16 virages numérotés), aucun nom officiel.
    match: ["lusail", "losail", "qatar"],
    lengthKm: 5.419,
    measuredM: 5405,
    exclude: ["short"],
    corners: place(
      seq(Array.from({ length: 16 }, () => null)),
      "R775 L1098 R1340 R1765 R1860 L2195 R2640 L2788 R2970 L3250 - R3785 R3935 R4240 L4505 R4982",
    ),
    sources: [
      "https://www.fia.com/system/files/decision-document/2025_qatar_grand_prix_-_event_notes_-_circuit_map._pit_lane_drawing_emergency_exits_map_ers_battery_containment_area_red_zones_map.pdf",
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
      "https://www.24h-lemans.com/en/news/12-hours-of-sebring-legendary-race-track-6374",
      "https://www.24h-lemans.com/en/news/a-corner-for-kristensen-nine-time-winner-at-le-mans-at-the-sebring-circuit-23988",
      "https://www.sebringraceway.com/where-to-watch/",
    ],
  },
  {
    // Numéros FIA (15) ; noms numérotés un par un par Mercedes F1.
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
        "Subida dos Boxes",
        "Arquibancadas",
      ]),
      "L383 R475 L610 L1435 L1585 R2080 R2150 R2372 L2500 R2768 L2970 L3270 - - -",
    ),
    sources: [
      "https://www.fia.com/sites/default/files/decision-document/2022%20Brazilian%20Grand%20Prix%20-%20Event%20Notes%20-%20Circuit%20Map,%20Pit%20Lane%20Drawing%20and%20Red%20Zone.pdf",
      "https://www.formula1.com/en/latest/article/need-to-know-brazil.2txdrfSt3S8ekYIGkS6QOK",
      "https://www.mercedesamgf1.com/news/how-the-interlagos-corners-got-their-names",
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
    sources: ["https://www.autodromoimola.it/wp-content/uploads/2025/04/mappaTracciatoAUTO.jpg"],
  },
  {
    // Programme officiel F1 2025 : 15 virages, seul le 1 porte un nom.
    match: ["bahrain", "sakhir"],
    lengthKm: 5.412,
    measuredM: 5387,
    exclude: ["outer", "endurance", "paddock"],
    corners: place(
      seq(["Michael Schumacher", ...Array.from({ length: 14 }, () => null)]),
      "R750 L828 R967 R1543 L1775 R1905 L2035 R2272 L2625 L2725 L3500 R3850 R4132 R4860 R4953",
    ),
    sources: ["https://www.formula1.com/en/racing/2025/bahrain"],
  },
  {
    // Tracé sans chicane (depuis 2023) : 14 virages ; aucun nom officiel publié.
    match: ["barcelona", "catalunya"],
    lengthKm: 4.657,
    measuredM: 4655,
    exclude: ["national", "moto"],
    corners: place(
      seq(Array.from({ length: 14 }, () => null)),
      "R833 L932 R1200 R1803 L2107 L2400 L2558 R2675 R2928 L3510 - R3795 R4085 R4350",
    ),
    sources: ["https://www.circuitcat.com/en/news/formula-1/the-formula-1-aws-gran-premio-de-espana-2023-changes-its-track-configuration/"],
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
    // Carte officielle GPLB : 1 à 11 (noms de sponsors non retenus) ; fontaine et épingle : IndyCar.
    match: ["longbeach"],
    lengthKm: 3.167,
    measuredM: 3187,
    corners: place(
      seq([null, "Fountain", "Fountain", null, null, null, null, null, null, null, "Hairpin"]),
      "L732 R910 - R1055 R1212 L1645 - R1900 R2543 L2722 R2815",
    ),
    sources: ["https://gplb.com/circuit-map", "https://www.indycar.com/News/2024/04/04-19-Rossi-TrackWalk-LB"],
  },
  {
    // Briefing IMSA 2026 : la Le Mans Chicane est le virage 7 entier (NASCAR la compte 9-10) et
    // les virages de l'ovale gardent leurs noms « Speedway ». Places : tracé du jeu.
    match: ["daytona"],
    lengthKm: 5.729,
    measuredM: 5734,
    corners: place(
      seq([null, null, "International Horseshoe", null, null, null, "Le Mans Chicane"]),
      "L465 - R960 L1450 R1805 L2225 R3895",
    ),
    sources: [
      "https://www.nascar.com/news-media/2020/08/12/daytona-road-course-turn-by-turn-analysis/",
      "https://imsa.results.alkamelcloud.com/Results_NoticeBoard/26-2026/02_Rolex%2024%20-%20Daytona%20International%20Speedway/09_Briefing%20Photos/01_IWSC%20DRIVER%20BRIEFING.pdf",
      "https://www.imsa.com/news/2022/01/28/chicanes-at-daytona-le-mans-renamed-in-symbol-of-unity/",
    ],
  },
  {
    // Même tracé, ligne de départ des anciens stands (avant Copse) : même numéros, autres distances.
    match: ["silverstonegrandprixcircuitelms"],
    lengthKm: 5.891,
    measuredM: 5869,
    corners: place(
      ([["9", "Copse"], ["10", "Maggotts"], ["11", "Maggotts"], ["12", "Becketts"], ["13", "Becketts"], ["14", "Chapel"], ["15", "Stowe"], ["16", "Vale"], ["17", "Club"], ["18", "Club"], ["1", "Abbey"], ["2", "Farm"], ["3", "Village"], ["4", "The Loop"], ["5", "Aintree"], ["6", "Brooklands"], ["7", "Luffield"], ["8", "Woodcote"]] as const).map(([n, name]) => ({ n, name })),
      "R430 L903 R1025 L1160 R1320 L1513 R2360 L2795 R2898 R3038 R3570 L3795 R4060 L4227 L4397 L5135 R5392 R5687",
    ),
    sources: [
      "https://www.formula1.com/en/latest/article/whats-in-a-name-the-history-behind-silverstones-iconic-corners.4Q3miKVCXBkz5rKtyYnL5z",
      "https://api.fia.com/sites/default/files/2019_british_gp_preview_1.pdf",
    ],
  },
  {
    // Circuit routier IndyCar 14 virages (indycar.com) ; tracé et sens relevés : 14 sur 14.
    match: ["indianapolis"],
    lengthKm: 3.925,
    measuredM: 3912,
    exclude: ["oval"],
    corners: place(
      seq(Array.from({ length: 14 }, () => null)),
      "R660 L770 R885 R1090 L1275 R1310 L2095 R2255 L2310 R2440 R2775 R3095 L3260 R3400",
    ),
    sources: ["https://www.indycar.com/news/2014/05/5-2-ims-reconfigured-road-course-gets-praise"],
  },
  {
    // FIA WEC et Honda F1 : 15 virages, sens décrits un par un ; trois noms numérotés par Honda.
    match: ["algarve", "portimao"],
    lengthKm: 4.653,
    measuredM: 4635,
    corners: place(
      seq([null, null, "Lagos", null, "Torre VIP", null, null, null, null, null, null, null, null, null, "Galp"]),
      "R490 R583 R717 L905 L1465 L1690 R1875 R2040 L2565 R2640 R2750 L2955 L3150 R3445 R3840",
    ),
    sources: [
      "https://www.fiawec.com/en/news/two-weeks-until-portimao-the-track-explained/7613",
      "https://global.honda/en/F1/circuit/autodromo-internacional-do-algarve/",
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
    // Tracé ELMS avec chicane : 15 virages (jeu et Honda), Signes = 10. Places et sens : tracé du jeu.
    match: ["ricardelms"],
    lengthKm: 5.842,
    measuredM: 5798,
    corners: place(
      seq([null, null, null, null, null, null, null, null, null, "Signes", null, null, null, null, null]),
      "L650 R781 R1332 L1412 R1518 R1655 L1841 L2957 R3022 R3911 R4501 L4840 R4941 L5374 R5470",
    ),
    sources: ["https://global.honda/en/F1/circuit/circuit-paul-ricard/"],
  },
  {
    // Sans chicane (« 1aV2 » de la carte SRO) : les numéros 8 et 9, ceux de la chicane, sont sautés.
    match: ["paulricard1a"],
    lengthKm: 5.771,
    measuredM: 5758,
    exclude: ["short"],
    corners: place(
      ["1", "2", "3", "4", "5", "6", "7", "10", "11", "12", "13", "14", "15"].map((n) => ({ n, name: n === "10" ? "Signes" : null })),
      "L651 R782 R1332 L1413 R1519 R1655 L1842 R3871 R4466 L4799 R4900 L5334 R5430",
    ),
    sources: [
      "https://www.gt-world-challenge-europe.com/documents/notice/8148/Team+Manager+&+Briefing+Presentation+Paul+Ricard.pdf",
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
      "https://www.fsw.tv/freeinfo/pdf-cms/SF_test_map.pdf",
      "https://www.fiawec.com/assets/fileuploads/5d/8a/5d8a3c3596e5d.pdf",
      "https://press.fiawec.com/assets/fileuploads/69/f3/69f36281048a5.pdf",
    ],
  },
];

/**
 * Noms seuls, pour les circuits SANS numérotation officielle : le numéro reste celui
 * de l'ordre du tour, le nom s'y ajoute quand un virage du bon sens se trouve à sa
 * place. Positions relevées sur le tracé appris dans le jeu.
 */
export const CORNER_LANDMARKS: CornerTable[] = [
  {
    // Noms et ordre : ACO ; chicanes 1 et 2 = celles des Hunaudières. La Maison Blanche et le Raccordement ne sont pas placés.
    match: ["sarthe", "lemans"],
    lengthKm: 13.626,
    measuredM: 13640,
    exclude: ["mulsanne"],
    corners: place(
      [
        "Courbe Dunlop",
        "Chicane Dunlop",
        "Chicane Dunlop",
        "Esses de la Forêt",
        "Esses de la Forêt",
        "Tertre Rouge",
        "Chicane 1",
        "Chicane 1",
        "Chicane 1",
        "Chicane 2",
        "Chicane 2",
        "Chicane 2",
        "Mulsanne",
        "Indianapolis",
        "Indianapolis",
        "Arnage",
        "Virages Porsche",
        "Virages Porsche",
        "Virages Porsche",
        "Virages Porsche",
        "Virages Porsche",
        "Chicane Ford",
        "Chicane Ford",
        "Chicane Ford",
        "Chicane Ford",
      ].map((name) => ({ n: "", name })),
      "R630 L830 R910 L1470 R1590 R1910 R4050 L4110 R4230 L6010 R6090 L6210 R7730 R9670 L9850 R10170 R11530 L11790 L11990 R12230 L12390 L13250 R13310 L13390 R13450",
    ),
    sources: [
      "https://www.24h-lemans.com/en/news/a-tough-yet-exhilarating-circuit-49101",
      "https://www.24h-lemans.com/en/news/24-hours-of-le-mans-the-legendary-spots-on-the-circuit-de-la-sarthe-19372",
    ],
  },
];
