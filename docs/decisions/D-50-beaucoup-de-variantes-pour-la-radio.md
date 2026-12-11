# D-50 — Beaucoup plus de variantes à la radio (2026-12-10)

**Décidé le 2026-12-10 par le mainteneur.** Étude : [`docs/specs/PAQUET-PIPER-2026-12.md`](../specs/PAQUET-PIPER-2026-12.md) § 6.
Mainteneur : « il faut énormément de variations pour Piper car ça ne coûte rien, juste du
stockage », puis « fais tout sauf les paquets Derek pour le moment ».

1. **Plafonds relevés** (test `variantTemplatesSuite`) : jusqu'à **8 formulations** par annonce
   `live.v*`. Cible : 8 pour les annonces très souvent dites (coach par virage, places, écarts,
   deltas, secteurs, stands, trafic, limites de piste…), 4 pour celles dites assez souvent ; le
   reste inchangé. Modifie [D-49](D-49-phrases-du-coach-ecrites-a-la-main.md) § 2 (6 pour le coach
   par virage, 3 pour le reste).
2. **Inchangé** : les réflexes (`vSpot*`, `vFlagYellow`, `vFlagFcy`, `vFlagStopped`) restent une
   phrase unique, `vBoxBox` et `vPuncture` 2 au plus, chaque formulation garde exactement les mêmes
   `{{variables}}`, et les mêmes annonces ont des variantes dans les 5 langues. La **première**
   formulation de chaque annonce ne change pas (c'est celle que les paquets de voix ont déjà).
3. **Choix selon la voix** : quand le paquet de voix (Derek) parle, on ne tourne que parmi les
   formulations qu'il contient (`variantAvailability.ts`) ; les autres attendent le prochain
   paquet Derek. Piper, la voix en ligne du joueur et la voix Windows disent toutes les formulations.
4. **Écrites dans chaque langue**, pas traduites mot à mot ; le nombre peut différer d'une langue
   à l'autre.
5. **Paquet de phrases Piper** pré-générées pour la voix par défaut de chaque langue, téléchargé
   avec elle (Opus, `scripts/piper-pack/`). Le paquet Derek n'est pas régénéré pour l'instant.
