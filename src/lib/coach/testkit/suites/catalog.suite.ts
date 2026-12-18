/**
 * Suite « catalogue » : voitures (mot-clé le plus spécifique) et circuits
 * (liste complète, reconnus dans une question de setup).
 */

import * as fs from "node:fs";
import { readFileSync } from "node:fs";
import { section, eq, ok } from "../assert";
import { courseName, matchesUnofficial, pickCarModel, unofficialLast } from "@/lib/staticData";
import { wheelSlugFor } from "@/lib/steeringWheels";
import { tracksInQuestion } from "@/lib/ai/context/general-context";
// Liste du serveur lue comme texte : l'importer ferait compiler tout `community/api` (module `pg`)
// par `tsc -b`, absent de la CI de l'app.
const OFFICIAL_TRACKS: string[] = [
  ...(readFileSync("community/api/src/stats.ts", "utf8").match(/export const OFFICIAL_TRACKS = \[([^\]]*)\]/)?.[1] ?? "").matchAll(/"([^"]+)"/g),
].map((m) => m[1]);

export function run(): void {
  const cars = JSON.parse(readFileSync("public/data/cars.json", "utf8")).cars;
  const circuits = JSON.parse(readFileSync("public/data/circuits.json", "utf8"));

  section("Catalogue : circuits non officiels");
  ok(OFFICIAL_TRACKS.length >= 15, `liste des circuits officiels lue (${OFFICIAL_TRACKS.length})`);
  const isMod = (x: string) => matchesUnofficial(x, circuits.unofficial);
  for (const x of ["Nordschleife3", "Nordschleife3 24H Nurburgring", "Nurburgring 24h", "Mount Panorama (Bathurst)"]) ok(isMod(x), `${x} : non officiel`);
  for (const x of [...OFFICIAL_TRACKS, ...circuits.circuits]) ok(!isMod(x), `${x} : officiel`);
  eq(courseName("Nurburgring 24h", "Lusail International Circuit", isMod), "Nurburgring 24h", "mod qui remplace Lusail : nom du mod");
  eq(courseName("Nordschleife3", "Nordschleife3 24H Nurburgring", isMod), "Nordschleife3 24H Nurburgring", "tracé propre au mod gardé");
  eq(courseName("Lusail International Circuit", "Lusail Short Circuit", isMod), "Lusail Short Circuit", "circuit du jeu inchangé");
  eq(unofficialLast(["Nordschleife3", "Monza", "Mount Panorama (Bathurst)", "Fuji"], (x) => x, isMod).join(", "), "Monza, Fuji, Nordschleife3, Mount Panorama (Bathurst)", "mods en fin de liste, ordre gardé");

  section("Catalogue : voiture la plus spécifique");
  eq(pickCarModel("BMW M4 LMGT3 Evo", cars), "BMW M4 LMGT3 Evo", "BMW M4 Evo");
  eq(pickCarModel("BMW M4 LMGT3", cars), "BMW M4 LMGT3", "BMW M4 sans Evo");
  eq(pickCarModel("Ferrari 296 LMGT3 Evo", cars), "Ferrari 296 LMGT3 Evo", "Ferrari 296 Evo");
  eq(pickCarModel("Ferrari 296 GT3 #21", cars), "Ferrari 296 LMGT3", "Ferrari 296 de base");
  eq(pickCarModel("Peugeot 9X8 EVO", cars), "Peugeot 9X8 EVO", "9X8 Evo");
  eq(pickCarModel("Toyota TR010", cars), "Toyota TR010", "TR010");
  eq(pickCarModel("Cadillac V-Series.R", cars), "Cadillac V-Series.R", "Cadillac");

  section("Catalogue : volants");
  const wheels: [string, string | null][] = [
    ["Toyota TR010", "toyota-tr010"],
    ["Toyota GR010-Hybrid", "toyota-gr010"],
    ["Ferrari 296 LMGT3 Evo", "ferrari-296-lmgt3-evo"],
    ["Ferrari 296 LMGT3", "ferrari-296-lmgt3"],
    ["Ford Mustang LMGT3 Evo", "ford-mustang-lmgt3-evo"],
    ["Porsche 911 GT3 R LMGT3 Evo", "porsche-911-gt3-r-lmgt3-evo"],
    ["Porsche 911 GT3 R LMGT3", "porsche-911-gt3-r-lmgt3"],
    ["BMW M Hybrid V8 Evo", "bmw-m-hybrid-v8-evo"],
    ["BMW M Hybrid V8", "bmw-m-hybrid-v8"],
    ["ADESS AD25", "adess-ad25"],
    ["Voiture inconnue", null],
  ];
  for (const [car, slug] of wheels) {
    eq(wheelSlugFor(car), slug, `volant : ${car}`);
    if (slug) ok(fs.existsSync(`public/steering_wheels/${slug}.webp`), `image présente : ${slug}`);
  }
  section("Catalogue : circuits");
  const list: string[] = circuits.circuits;
  for (const c of ["Paul Ricard", "Silverstone", "Barcelona", "Daytona", "Laguna Seca"]) {
    ok(list.some((n) => n.toLowerCase().includes(c.toLowerCase())), `${c} dans la liste`);
  }
  eq(tracksInQuestion("setup pour le Castellet", list).join("|"), "Paul Ricard Circuit", "Castellet");
  eq(tracksInQuestion("un setup à Barcelone", list).join("|"), "Circuit de Barcelona", "Barcelone");
  eq(tracksInQuestion("setup Laguna", list).join("|"), "Laguna Seca", "Laguna");
  eq(tracksInQuestion("setup Silverstone", list).join("|"), "Silverstone", "Silverstone");
  eq(tracksInQuestion("setup Daytona", list).join("|"), "Daytona", "Daytona");
}
