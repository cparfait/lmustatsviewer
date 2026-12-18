# D-86 — Spotter en stéréo, annonces fausses gardées, « tu veux dire… ? », coût des contacts, virages comparés

**Décidé le 2026-12-16 par le mainteneur** (« fais les idées que tu as relevées »).

1. **Spotter en stéréo** (`engineer/spotPan.ts`, réglage `spotter_stereo`, allumé par défaut
   à la demande du mainteneur, mises à jour comprises) : « à
   gauche » à 75 % dans l'oreille gauche, « à droite » à 75 % dans la droite. Jamais à fond : une
   oreillette seule doit tout entendre. « Trois de front », « toujours là » et « libre » au centre.
2. **Annonce jugée « fausse »** (`replay/excerpt.ts`) : les 90 dernières secondes de données et les
   phrases dites sont écrites dans `radio-excerpts` (dossier de l'app, 20 fichiers au plus), au
   format du banc de rejeu. Rien n'est écrit sans cette note. Les 5 derniers vont dans le rapport de
   bug. **Vrais noms des pilotes gardés**, à la
   demande du mainteneur (2026-12-16) ; identifiants Steam et chat du jeu retirés. L'enregistreur de
   séance, lui, remplace toujours les noms : il en laissait passer (rivaux, arrêts, événements,
   chat), c'est corrigé.
3. **« Tu veux dire… ? »** (`engineer/didYouMean.ts`, réglage `did_you_mean`, allumé) : sans coach IA,
   une phrase mal comprise donne une question au lieu d'une réponse au hasard. « Oui » répond et
   retient la tournure sur ce PC (100 au plus, `learned_phrases`) ; « c'est faux » la fait oublier.
   - Jamais pour une action ni un ordre de stand (toujours relu) ; la sécurité répond avant.
   - Mot-clé et routeur d'accord sur le sujet : réponse directe, sans question.
   - Une phrase que le routeur comprend garde son sens, même retenue autrement.
4. **Coût des contacts** (`debrief/contactCost.ts`, course seulement) : tour du contact et tour
   suivant, contre le tour propre médian, moins ce que toute la classe a perdu au même tour. Départ
   et stands : non mesurables, comptés à part. La place « sans eux » est une estimation **au temps**,
   entre voitures arrivées dans le même tour ; le trafic n'est pas pris en compte et l'infobulle le dit.
5. **Virages comparés à la dernière fois** (`corner_history.brake_m` et `vmin`, migration 6) : médianes
   d'au moins 3 passages propres, même circuit et même voiture. Tableau dans Direct › Télémétrie ; à la
   radio, une phrase de plus au rapport de relais, à partir de 4 m ou 2 km/h d'écart. Les séances
   notées avant cette version n'ont pas ces mesures : la comparaison commence à la deuxième séance.
