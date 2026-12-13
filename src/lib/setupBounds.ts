/**
 * Bornes des réglages lues au garage (pont REST), seulement si elles sont celles de la
 * voiture du setup.
 *
 * Le jeu ne donne les bornes que de la voiture en piste. Appliquées au setup d'une autre
 * voiture, elles le déclaraient « en butée » à tort, ou proposaient un cran qui n'existe
 * pas : elles sont donc écartées quand la voiture en piste n'est pas celle du setup.
 *
 * Comparaison d'abord par FICHIER VÉHICULE (\`veh_file\` du jeu contre \`veh_path\` du .svm) :
 * les noms seuls confondent deux versions d'une même voiture (LMP2 WEC et ELMS, toutes
 * deux « Oreca 07 ») ou deux modèles d'un même constructeur (911 GT3 R et 911 RSR).
 * Le nom ne sert qu'à défaut de fichier connu des deux côtés.
 */

import { live, type RestSettingBound, type SvmFile } from "@/lib/api";
import { carMatches } from "@/lib/balanceProbe";
import { loadedSetup } from "@/lib/loadedSetup";
import { fresh } from "@/lib/lmuRest";

/** « DOSSIER/fichier » d'un chemin de VEH (sans version ni extension), en minuscules. */
export function vehKey(path: string | null | undefined): string {
  const parts = (path ?? "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (!parts.length || !/\.veh$/i.test(parts[parts.length - 1])) return "";
  const file = parts[parts.length - 1].replace(/\.veh$/i, "").toLowerCase();
  const i = parts.findIndex((p) => /^vehicles$/i.test(p));
  const folder = (i >= 0 ? parts[i + 1] : parts.length >= 3 ? parts[parts.length - 3] : parts[0]) ?? "";
  return `${folder.toLowerCase()}/${file}`;
}

/** Même voiture ? \`true\` / \`false\` si les deux fichiers sont connus, sinon \`null\`. */
export function sameVehicle(liveVehFile: string | null | undefined, svmVehPath: string | null | undefined): boolean | null {
  const a = vehKey(liveVehFile);
  const b = vehKey(svmVehPath);
  return a && b ? a === b : null;
}

/** Bornes valables pour le setup (\`car\`, et son .svm si connu), ou null. */
export async function garageBoundsFor(
  car: string | null | undefined,
  svm?: Pick<SvmFile, "header"> | null,
  question = false,
): Promise<RestSettingBound[] | null> {
  const [bounds, data] = await Promise.all([
    live.garageBounds(question).then(fresh).catch(() => null),
    live.getData().catch(() => null),
  ]);
  if (!bounds || !car) return null;
  const same = sameVehicle(loadedSetup(data?.rest)?.setup.veh_file, svm?.header.veh_path);
  if (same != null) return same ? bounds : null;
  const me = data?.standings.find((s) => s.is_player);
  const names = [me?.vehicle_name ?? ""].filter(Boolean);
  return names.length && carMatches(car, names) ? bounds : null;
}
