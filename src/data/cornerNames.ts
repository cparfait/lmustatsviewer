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
 * - Fuji : 17 virages pour le circuit (6 gauches, 11 droites), 16 pour la F1, et
 *   aucune carte numérotée : le tracé ne départage pas ;
 * - Watkins Glen : la fiche officielle donne les rayons, pas les numéros du tracé long ;
 * - Circuit Paul Ricard : numérotation du circuit non séquentielle sur le tracé
 *   du jeu (T8/T9 sautés), variante « V2 » ambiguë.
 * Partiels (numéro seul quand le rattachement numéro → nom n'est pas officiel) :
 * Sebring, Interlagos, Imola (carte du circuit : 21 virages, ≠ F1 : 19),
 * Daytona (numéros NASCAR.com, propriétaire du circuit ; seul nom IMSA gardé).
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
      "R775 L1098 R1340 R1765 R1860 L2195 R2640 - - L3250 - R3785 R3935 R4240 L4505 R4982",
    ),
    sources: [
      "https://www.fia.com/system/files/decision-document/2025_qatar_grand_prix_-_event_notes_-_circuit_map._pit_lane_drawing_emergency_exits_map_ers_battery_containment_area_red_zones_map.pdf",
    ],
  },
  {
    // ACO (numéros explicites), IMSA, circuit ; Fangio « entre 8 et 9 » → numéros seuls.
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
      "L525 - L928 - R1135 - R1980 - - R2753 L2910 - R3267 L3720 L4020 R4250 R5420",
    ),
    sources: [
      "https://www.24h-lemans.com/en/news/12-hours-of-sebring-legendary-race-track-6374",
      "https://www.24h-lemans.com/en/news/a-corner-for-kristensen-nine-time-winner-at-le-mans-at-the-sebring-circuit-23988",
      "https://www.sebringraceway.com/where-to-watch/",
    ],
  },
  {
    // Numéros FIA (15) ; noms seulement là où une source officielle les numérote.
    match: ["interlagos", "carlospace", "josecarlospace"],
    lengthKm: 4.309,
    measuredM: 4273,
    corners: place(
      seq([
        "S do Senna",
        "S do Senna",
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        "Junção",
        null,
        null,
        null,
      ]),
      "L383 R475 L610 L1435 L1585 R2080 R2150 R2372 L2500 R2768 L2970 L3270 - - -",
    ),
    sources: [
      "https://www.fia.com/sites/default/files/decision-document/2022%20Brazilian%20Grand%20Prix%20-%20Event%20Notes%20-%20Circuit%20Map,%20Pit%20Lane%20Drawing%20and%20Red%20Zone.pdf",
      "https://www.formula1.com/en/latest/article/need-to-know-brazil.2txdrfSt3S8ekYIGkS6QOK",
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
    // Noms gardés seulement là où le rattachement est sans ambiguïté.
    match: ["imola", "enzoedino"],
    lengthKm: 4.909,
    measuredM: 4901,
    corners: place(
      seq([
        null,
        null,
        null,
        null,
        null,
        null,
        "Tosa",
        null,
        "Piratella",
        null,
        null,
        null,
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
    // Carte officielle GPLB : 1 à 11 (noms de sponsors non retenus).
    match: ["longbeach"],
    lengthKm: 3.167,
    measuredM: 3187,
    corners: place(
      seq(Array.from({ length: 11 }, () => null)),
      "L732 R910 - R1055 R1212 L1645 - R1900 R2543 L2722 R2815",
    ),
    sources: ["https://gplb.com/circuit-map"],
  },
  {
    // Tracé IMSA 1 à 12 (NASCAR.com) ; « Le Mans Chicane » (IMSA, 2022) = 9-10.
    match: ["daytona"],
    lengthKm: 5.729,
    measuredM: 5734,
    corners: place(
      seq([null, null, null, null, null, null, null, null, "Le Mans Chicane", "Le Mans Chicane", null, null]),
      "L465 - R960 L1450 R1805 L2225 - - - - - -",
    ),
    sources: [
      "https://www.nascar.com/news-media/2020/08/12/daytona-road-course-turn-by-turn-analysis/",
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
];
