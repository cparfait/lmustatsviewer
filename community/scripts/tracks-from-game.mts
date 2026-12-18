/**
 * Génère les tracés du site (`site/assets/tracks/<tracé>.json`) : contour et virages, pour la
 * carte des freinages (D-96). Un fichier par tracé exact : la page ne charge que le sien.
 *
 * Source : géométrie donnée par le jeu (`g_<scène>.json`, points de piste depuis la ligne) ;
 * virages = numéros officiels de l'app (D-94), ou noms seuls (Le Mans) ; rien sinon.
 * Points à pas constant. Leur origine N'EST PAS la ligne d'arrivée (836 m d'écart à Spa) : `x0`, `y0`, `s` servent à la page pour caler les distances sur une position relevée en piste.
 *
 *   node community/node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.app.json \
 *     community/scripts/tracks-from-game.mts <dossier des g_*.json>
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { circuitCorners, officialCornerDists } from "@/lib/engineer/cornerVoice";
import { cornerTableFor } from "@/lib/trackCorners";
import type { Pt } from "@/lib/trackMapGeom";

/** Scène du jeu → [circuit, tracé] tels qu'écrits dans les résultats (`track`, `track_course`). */
const COURSES: Record<string, [string, string]> = {
  BAHRAINWEC: ["Bahrain International Circuit", "Bahrain International Circuit"],
  BAHRAINWEC_ENDCE: ["Bahrain International Circuit", "Bahrain Endurance Circuit"],
  BAHRAINWEC_OUTER: ["Bahrain International Circuit", "Bahrain Outer Circuit"],
  BAHRAINWEC_PADDOCK: ["Bahrain International Circuit", "Bahrain Paddock Circuit"],
  BARCELONAELMS: ["Circuit de Barcelona", "Circuit de Barcelona"],
  COTAWEC: ["Circuit of the Americas", "Circuit of the Americas"],
  COTAWEC_NATIONAL: ["Circuit of the Americas", "COTA National Circuit"],
  DAYTONARC: ["Daytona International Speedway", "Daytona International Speedway Road Course"],
  FUJIWEC: ["Fuji Speedway", "Fuji Speedway"],
  FUJIWEC_CL: ["Fuji Speedway", "Fuji Speedway Classic"],
  IMOLAWEC: ["Autodromo Enzo e Dino Ferrari", "Autodromo Enzo e Dino Ferrari"],
  INDIANAPOLIS_RC: ["Indianapolis Motor Speedway", "Indianapolis Road Course"],
  INTERLAGOSWEC: ["Autódromo José Carlos Pace", "Autódromo José Carlos Pace"],
  LAGUNASECA: ["WeatherTech Raceway Laguna Seca", "WeatherTech Raceway Laguna Seca"],
  LEMANSWEC: ["Circuit de la Sarthe", "Circuit de la Sarthe"],
  LEMANSWEC_MULSANNE: ["Circuit de la Sarthe", "Circuit de la Sarthe Mulsanne"],
  LONGBEACH: ["Grand Prix of Long Beach", "Grand Prix of Long Beach"],
  MONZAWEC: ["Autodromo Nazionale Monza", "Autodromo Nazionale Monza"],
  MONZAWEC_GRANDE: ["Autodromo Nazionale Monza", "Monza Curva Grande Circuit"],
  PAULRICARD1A: ["Paul Ricard Circuit", "Paul Ricard - 1A"],
  "PAULRICARD1A-V2": ["Paul Ricard Circuit", "Paul Ricard - 1A-V2"],
  "PAULRICARD1A-V2-SHORT": ["Paul Ricard Circuit", "Paul Ricard - 1A-V2-Short"],
  PAULRICARD3A: ["Paul Ricard Circuit", "Paul Ricard - 3A"],
  PAULRICARDELMS: ["Paul Ricard Circuit", "Paul Ricard - ELMS"],
  PORTIMAOWEC: ["Algarve International Circuit", "Algarve International Circuit"],
  QATARWEC: ["Lusail International Circuit", "Lusail International Circuit"],
  QATARWEC_SHORT: ["Lusail International Circuit", "Lusail Short Circuit"],
  ROADATLANTA: ["Michelin Raceway Road Atlanta", "Michelin Raceway Road Atlanta"],
  SEBRINGWEC: ["Sebring International Raceway", "Sebring International Raceway"],
  SEBRINGWEC_SCHOOL: ["Sebring International Raceway", "Sebring School Circuit"],
  SILVERSTONEELMS: ["Silverstone Circuit", "Silverstone Grand Prix Circuit - ELMS"],
  SILVERSTONEWEC: ["Silverstone Circuit", "Silverstone Grand Prix Circuit - WEC"],
  SILVERSTONE_INTERNATIONAL: ["Silverstone Circuit", "Silverstone International Circuit"],
  SILVERSTONE_NATIONAL: ["Silverstone Circuit", "Silverstone National Circuit"],
  SPAWEC: ["Circuit de Spa-Francorchamps", "Circuit de Spa-Francorchamps"],
  SPAWEC_ENDCE: ["Circuit de Spa-Francorchamps", "Circuit de Spa-Francorchamps Endurance"],
  WATKINSGLEN: ["Watkins Glen", "Watkins Glen International"],
  WATKINSGLEN_SHORT: ["Watkins Glen", "Watkins Glen Short"],
};
const POINTS = 240;
/** Même règle que `trackSlug` (site/assets/combo.js). */
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Tracés livrés avec l'app : position par tranche de 20 m depuis la ligne. */
const BUNDLED: Record<string, string> = {
  INTERLAGOSWEC: "aut_dromo_jos_carlos_pace", LEMANSWEC: "circuit_de_la_sarthe", SPAWEC_ENDCE: "circuit_de_spa_francorchamps_endurance",
  LONGBEACH: "grand_prix_of_long_beach", ROADATLANTA: "michelin_raceway_road_atlanta", LAGUNASECA: "weathertech_raceway_laguna_seca",
};

/** Abscisse de la ligne sur la géométrie d'après un tracé relevé en piste ; null si incohérent. */
function lineFromBundle(scene: string, pts: Pt[], d: number[], len: number): number | null {
  const raw = JSON.parse(readFileSync(join(here, "..", "..", "src-tauri", "src", "data", "tracks", `${BUNDLED[scene]}.json`), "utf8")) as Record<string, Pt>;
  const gaps: number[] = [];
  for (let k = 10; k < 25; k++) {
    const p = raw[k];
    if (!p) continue;
    let j = 0;
    pts.forEach((q, i) => { if (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(pts[j][0] - p[0], pts[j][1] - p[1])) j = i; });
    gaps.push(((d[j] - (k * 20 + 10)) % len + len) % len);
  }
  gaps.sort((a, b) => a - b);
  return gaps.length >= 5 ? gaps[gaps.length >> 1] : null;
}

/** Abscisse de la ligne d'après la fiche officielle : le calage où les virages tombent en place. */
function lineFromTable(names: string[], pts: Pt[], d: number[], len: number): { line: number; margin: number } | null {
  const fiche = names.map((n) => cornerTableFor(n)).find(Boolean);
  if (!fiche || Math.abs(len / fiche.measuredM - 1) > 0.025) return null;
  const placed = fiche.corners.filter((c) => c.at != null && c.dir != null);
  // Changement de cap (rad) sur ±40 m, + = gauche : même mesure que `officialCornerLabels`.
  const n = pts.length;
  const cap = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const turn = pts.map((p, i) => {
    const w = cap(p, pts[(i + 2) % n]) - cap(pts[(i - 2 + n) % n], p);
    return Math.atan2(Math.sin(w), Math.cos(w));
  });
  const score = (line: number) =>
    placed.reduce((sum, c) => {
      const at = ((c.at as number) * len) / fiche.measuredM + line;
      return sum + Math.max(-0.5, Math.min(0.5, turn[Math.round((at / len) * n) % n] * (c.dir as number)));
    }, 0) / placed.length;
  const all = Array.from({ length: Math.floor(len / 5) }, (_, i) => ({ line: i * 5, s: score(i * 5) })).sort((a, b) => b.s - a.s);
  const other = all.find((x) => { const g = Math.abs(x.line - all[0].line); return Math.min(g, len - g) > 100; });
  return all[0].s > 0.15 ? { line: all[0].line, margin: all[0].s - (other?.s ?? 0) } : null;
}

const src = process.argv[2];
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "site", "assets", "tracks");
mkdirSync(out, { recursive: true });
for (const [scene, [track, course]] of Object.entries(COURSES)) {
  const raw = JSON.parse(readFileSync(join(src, `g_${scene}.json`), "utf8")) as { type: number; x: number; z: number }[];
  const game = raw.filter((p) => p.type === 0).map((p): Pt => [p.x, p.z]);
  const loop = [...game, game[0]];
  const along = [0];
  for (let i = 1; i < loop.length; i++) along.push(along[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]));
  const len = along[along.length - 1];
  const spread = (n: number): Pt[] => {
    const res: Pt[] = [];
    for (let k = 0, i = 1; k < n; k++) {
      const at = (k / n) * len;
      while (along[i] < at) i++;
      const f = (at - along[i - 1]) / (along[i] - along[i - 1] || 1);
      res.push([loop[i - 1][0] + (loop[i][0] - loop[i - 1][0]) * f, loop[i - 1][1] + (loop[i][1] - loop[i - 1][1]) * f]);
    }
    return res;
  };
  const even = spread(POINTS);
  // Détection des virages : un point tous les 20 m, comme le tracé de l'app.
  const pts = spread(Math.round(len / 20));
  const d = pts.map((_, i) => (i / pts.length) * len);
  const xs = even.map((p) => p[0]);
  // L'axe z du jeu pointe vers le nord : retourné, sinon le circuit est vu dans un miroir.
  const ys = even.map((p) => -p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const s = 180 / Math.max(w, h);
  // Cadre au plus juste : une carte allongée ne perd pas de hauteur.
  const points = even.map((p, i) => [Math.round((p[0] - x0) * s * 10) / 10, Math.round((ys[i] - y0) * s * 10) / 10]);
  const byTable = lineFromTable([course], pts, d, len);
  const line = BUNDLED[scene] ? lineFromBundle(scene, pts, d, len) : byTable && byTable.margin > 0.08 ? byTable.line : null;
  let corners: [number, string | null, string | null][] = [];
  if (line != null) {
    const k = Math.max(0, d.findIndex((x) => x >= line));
    const turned = [...pts.slice(k), ...pts.slice(0, k)];
    const td = turned.map((_, i) => (d[(k + i) % pts.length] - d[k] + len) % len);
    const official = [course].map((n) => officialCornerDists(n, turned, td, len)).find((l) => l.length);
    const list = official ?? circuitCorners([course], turned, td, len).filter((c) => c.name).map((c) => ({ ...c, n: null }));
    corners = list.map((c) => [Math.round((c.dist + d[k]) % len), c.n, c.name]);
  }
  writeFileSync(join(out, `${slug(course)}.json`), JSON.stringify({ m: Math.round(len), x0: Math.round(x0 * 10) / 10, y0: Math.round(y0 * 10) / 10, s: Math.round(s * 1e5) / 1e5, w: Math.round(w * s), h: Math.round(h * s), pts: points, corners }) + "\n");
  console.log(`${course} · ${Math.round(len)} m · ligne à ${line == null ? "?" : Math.round(line)} m (fiche : ${byTable ? `${byTable.line}, marge ${byTable.margin.toFixed(2)}` : "-"}) · ${corners.length} virages`);
}
