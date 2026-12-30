# D-120 — « Driver Swap » seulement si la cause d'abandon est vide (2026-12-30)

**Décidé le 2026-12-30** sur délégation du mainteneur, à la suite d'un audit comparatif interne
(rapport privé non versionné, dans `docs/prive/`), constat §6.1.

## Problème

La règle §3.2 (verrouillée) reclassait en « Driver Swap » **tout** pilote `Race` + `DNF` dont le
dernier tour était un arrêt au stand chronométré, sans vérifier la cause. Mesure sur les **162
fichiers de résultats réels** du mainteneur : **50** pilotes touchés, **0** relais `<Swap>` réel,
dont **36 à cause mécanique explicite** (`DNFReason` = Suspension 23, Accident 8, Engine 5). Un cas
tombait sur le profil du joueur (cf. D-102, « Driver Swap 1 »). Effet : de vrais abandons
disparaissaient de `isDnf` (`career.ts`) et du profil (`queries.rs`), contredisant **D-102**
(« un abandon, c'est le `DNF` du jeu »).

## Décision

On ajoute un garde-fou à la règle §3.2, sans la supprimer (le relais coop/endurance reste détecté) :

1. **Reclassement en « Driver Swap » seulement si `DNFReason` est vide.** Un abandon qui porte une
   cause (Suspension, Accident, Engine…) reste un vrai **`DNF`**. Priorité à D-102 : en cas de
   doute, on garde le statut du jeu.
2. La règle reste par ailleurs inchangée : `Race` + `DNF` + dernier tour pit chronométré.

## Portée et réserve

- Corrige les **36** faux positifs à cause mécanique (redeviennent « Abandon »).
- Les **14** cas `DNF` + pit + **sans** cause restent « Driver Swap » : aucune course avec relais
  réel dans les données disponibles, le cas positif n'est pas vérifiable. Un durcissement par signal
  positif (`<DriverChange>` du flux, plusieurs noms de pilotes) est possible plus tard mais
  n'est pas validable sans données de vrai relais — à rouvrir si un cas réel apparaît.

## Mise en œuvre

- `src-tauri/src/xml_parser.rs` — condition `d.dnf_reason.trim().is_empty()` ajoutée.
- Règle en **un seul endroit** (`xml_parser.rs`) ; `indexer.rs` ne fait que la tester.

Test : `indexer.rs::driver_swap_detection` (cas « DNF + pit + `DNFReason` = Suspension → DNF »).
`DNFReason` était déjà lu (`xml_parser.rs:642`) mais inutilisé.
