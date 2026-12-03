/**
 * Mode « test de l'ingénieur » : tant qu'un banc d'essai est affiché
 * (`EngineerRaceTest`, assistant du premier lancement ou Config), les questions
 * posées à la voix (touche « Parler », bouton du volant, mot déclencheur) sont
 * traitées comme le bouton « Tester » : course d'exemple si aucune séance n'est en
 * cours, commandes reconnues mais pas exécutées (`askEngineer` en `dryRun`).
 *
 * Compteur et non booléen : deux bancs montés en même temps ne s'annulent pas.
 */

let holders = 0;

export function engineerTestActive(): boolean {
  return holders > 0;
}

/** Active le mode test ; la fonction renvoyée le relâche (une seule fois). */
export function holdEngineerTest(): () => void {
  holders++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders = Math.max(0, holders - 1);
  };
}
