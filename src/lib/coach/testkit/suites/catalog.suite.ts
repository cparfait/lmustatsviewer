/**
 * Suite « catalogue » : voitures (mot-clé le plus spécifique) et circuits
 * (liste complète, reconnus dans une question de setup).
 */

import { readFileSync } from "node:fs";
import { section, eq, ok } from "../assert";
import { pickCarModel } from "@/lib/staticData";
import { tracksInQuestion } from "@/lib/ai/context/general-context";

export function run(): void {
  const cars = JSON.parse(readFileSync("public/data/cars.json", "utf8")).cars;
  const circuits = JSON.parse(readFileSync("public/data/circuits.json", "utf8"));

  section("Catalogue : voiture la plus spécifique");
  eq(pickCarModel("BMW M4 LMGT3 Evo", cars), "BMW M4 LMGT3 Evo", "BMW M4 Evo");
  eq(pickCarModel("BMW M4 LMGT3", cars), "BMW M4 LMGT3", "BMW M4 sans Evo");
  eq(pickCarModel("Ferrari 296 LMGT3 Evo", cars), "Ferrari 296 LMGT3 Evo", "Ferrari 296 Evo");
  eq(pickCarModel("Ferrari 296 GT3 #21", cars), "Ferrari 296 LMGT3", "Ferrari 296 de base");
  eq(pickCarModel("Peugeot 9X8 EVO", cars), "Peugeot 9X8 EVO", "9X8 Evo");
  eq(pickCarModel("Toyota TR010", cars), "Toyota TR010", "TR010");
  eq(pickCarModel("Cadillac V-Series.R", cars), "Cadillac V-Series.R", "Cadillac");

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
