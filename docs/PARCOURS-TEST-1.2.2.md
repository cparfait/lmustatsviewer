# Parcours de test en jeu — avant la 1.2.2

Cinq séances, environ **2 h** (2 h 20 avec la course en ligne). Elles reprennent le plus important de
[`VALIDATION-EN-JEU.md`](../VALIDATION-EN-JEU.md), qui reste la liste complète. Les séances 1 à 3 passent
en premier : si tu n'as qu'une heure, fais la 1 et la 3.

**Comment noter** : coche si c'est bon. Sinon, écris l'heure et ce qui s'est passé à côté, et continue.
Les phrases entre guillemets sont à dire au bouton de parole.

---

## 0. Avant de rouler (10 min)

- [ ] Fermer la version installée de l'app, et les programmes lourds (navigateurs, autres projets).
- [ ] Compiler l'app : `cargo build --manifest-path src-tauri/Cargo.toml`. Sans ça, l'étape suivante lance l'ancienne version.
- [ ] Lancer l'app de dev **sous surveillance** : `python scripts/heap-watch.py` (à la place de `npm run tauri dev`).
      Elle dira d'où vient le plantage du 31 décembre s'il se reproduit.
- [ ] Jeu fermé, page Live : elle propose « Lancer LMU ». Le lancer de là : Live démarre tout seul.
- [ ] Configuration : « Autoriser l'écriture dans le jeu » activé, mot déclencheur activé.
- [ ] Dans le jeu : enregistrement de la télémétrie et des replays activé.
- [ ] Fenêtre : réduire, agrandir, déplacer par l'en-tête, puis au clic droit maintenu.
- [ ] Overlays, mode Édition : poser un widget, quitter l'édition. Il reste en place, les clics passent au jeu.

## 1. Essais libres, piste sèche (30 min)

**Réglage** : Spa ou Monza, Hypercar ou LMGT3 **à énergie virtuelle**, quelques IA en piste, conso ×1.

**Au garage**
- [ ] L'accueil au circuit est dit, une seule fois.
- [ ] Page Live : carte complète, point « API du jeu » vert.

**Tours 1 à 5, sans rien demander**
- [ ] Le coach nomme le bon virage, et se tait quand tu es collé derrière une voiture.
- [ ] Piste libre : pas de « freine 150 mètres plus tard ». Après un tour propre, il a un tour de référence.
- [ ] Overlays : secteurs, relatif et « Delta virage » lisibles, chiffres stables.
- [ ] Page Stratégie : la conso mesurée s'affiche, et « Utiliser ces mesures dans le plan » la recopie. **Noter le chiffre**, il sert en séance 2.

**Questions**
- [ ] « Combien d'essence ? » : la réponse compte l'énergie si elle finit avant l'essence.
- [ ] « L'avant glisse » : une réponse appuyée sur une mesure.
- [ ] Coach IA activé : « comment chauffer mes pneus ? », « c'est quoi l'énergie virtuelle ? » : une explication juste, sans chiffre inventé. « Comment marchent les pneus en F1 ? » : il ramène à LMU. « C'est quoi la limite de vitesse dans les stands ? » : la vraie.
- [ ] « Je suis combien dans la communauté ? », « qui est premier de la communauté ici ? » : comparer avec la page Classements. « Je suis combien ? » donne toujours la place en course.
- [ ] Pneus slicks, piste sèche : « je dois mettre les pneus pluie ? ». Il répond de garder les slicks, sans préparer d'arrêt. À refaire sous la pluie avec « je passe en slicks ? ».
- [ ] Avant de rouler, en version de dev : Configuration › Maintenance › Outils de développement › **Banc du Coach IA**, lancer les pièges avec ton modèle (8 questions, facturées sur ta clé).
- [ ] Une phrase marmonnée exprès : s'il te fait répéter, il redit d'abord ce qu'il a entendu.
- [ ] « Ne me parle plus des voitures arrêtées » : plus d'annonce, le reste continue. Puis « remets les voitures arrêtées ».
- [ ] « Parle moins vite », puis « parle plus vite » : la voix change.
- [ ] « Tais-toi », puis « tu peux reparler ».
- [ ] 5 min sans parler, puis « ingénieur » et une question : réponse sans retard.

**Ordres au stand** (en piste, le menu des stands du jeu ouvert à côté ; finir chaque ligne par « oui »)
- [ ] « Mets 30 litres », « oui, ok » : 30 au menu. Juste après « c'est noté » : « annule », « oui » : le menu revient comme avant.
- [ ] « Mets 30 litres », « non, 35 », « oui » : 35.
- [ ] « Mets 40 litres », « mets-en 30 », « oui » : 30. Puis « mets 40 litres », une phrase sans queue ni tête : il relit l'ordre de 40 litres.
- [ ] « Mets 40 litres et change les pneus », « rajoute 10 litres », « oui » : 50 et les pneus.
- [ ] « Prépare 40 litres et 4 pneus neufs », « finalement garde les pneus et mets-en seulement 25 », « oui » : 25 litres, pneus gardés.
- [ ] Au sec : « s'il commence à pleuvoir, on passe en pneus pluie ». Il le note, le menu ne bouge pas. Quand la pluie arrive, il le redemande ; « oui » : pneus pluie au menu.
- [ ] « J'ai l'arrière qui décroche au freinage » : il demande où. « En entrée » : un conseil, et un réglage à essayer si ton setup est lu.
- [ ] « Mets 20 litres », « et change les pneus », « oui » : les deux.
- [ ] « Mets 20 litres », « annule tout », « oui » : rien n'est écrit.
- [ ] « Change les pneus du côté gauche », « oui » : deux pneus seulement.
- [ ] « Ajoute un cran d'aileron », « oui » : un cran **de plus d'appui**. Si c'est l'inverse, le noter.

**Pour finir**
- [ ] Petit choc, puis « répare tout », « oui » : au menu. Sans dégât : « rien à réparer ».
- [ ] Tête-à-queue : la voiture qui arrive est annoncée à une vitesse crédible, « vas-y » quand c'est libre.

## 2. Essais libres, piste mouillée (15 min)

**Réglage** : même circuit, **même voiture**, pluie dès le début. Entrer au garage en slicks.

- [ ] L'ingénieur dit de prendre les pneus pluie avant de sortir. Une fois montés, il n'en parle plus.
- [ ] Rouler 5 tours. Page Stratégie : la ligne « Rythme sur piste mouillée » montre la conso sous la pluie, et « Utiliser ces mesures dans le plan » reprend celle-là.
- [ ] « La pluie va durer ? », « il pleut jusqu'à la fin ? » : la prévision, pas un ordre relu.
- [ ] Le coach ne traite pas la pluie comme une faute de ta part.
- [ ] Revenir en séance sèche : la conso mesurée est **celle notée en séance 1**, et le même bouton la reprend.

## 3. Course avec arrêt obligatoire (35 min) — la plus importante

**Réglage** : même circuit et même voiture, **multi-classes**, 20 IA ou plus, 30 min, tour de formation, sec.
Conso **×3** si le jeu le permet, pour qu'un arrêt soit nécessaire.

**Avant le départ**
- [ ] Configuration › Diagnostic › « Enregistrer une session (diagnostic) » : lancé.
- [ ] Page Stratégie : tours et arrêts plausibles, conso remise à l'échelle du ×3.

**Premier relais**
- [ ] L'ingénieur parle du début à la fin, et Live ne passe jamais en pause en roulant.
- [ ] Le leader général passe entre toi et une voiture de ta classe : l'écart reste en secondes.
- [ ] Vers le tour 4 : « je peux faire deux tours de plus ? ». Il donne une conso à viser. **La noter.**
- [ ] **Tenir cette conso** jusqu'au bout du relais : tu atteins bien le tour promis, sans rouler au ralenti.
- [ ] « Je rentre quand ? » : une réponse, et les rappels d'arrêt continuent.
- [ ] « Je ressors où ? » juste avant l'arrêt : la place annoncée est celle de la sortie.

**Arrêt**
- [ ] « Mets 20 litres » (ou l'énergie voulue), « oui », puis rentrer : le décompte du box s'entend en entier, le spotter se tait.
- [ ] Après l'arrêt : la perte au stand affichée correspond, overlays compris.

**Fin de course**
- [ ] « Je finis combien ? » après ton arrêt : la place compte les arrêts des autres.
- [ ] « Dernier tour » dit une fois, au bon tour. Ni « box, box », ni « il faudra ravitailler », ni « environ 2 tours d'essence ».
- [ ] À l'arrivée : la bonne place de classe.
- [ ] Arrêter l'enregistrement et garder le chemin du fichier affiché.

## 4. Course courte sous la pluie, avec pénalités (20 min)

**Réglage** : 15 min, pluie, drapeaux et pénalités au complet, neutralisations activées. Partir **en slicks exprès**.

- [ ] Sur la grille ou en formation : il propose les pneus pluie, « oui » les coche au menu.
- [ ] Partir trop tôt : la pénalité annoncée est celle du **départ**, pas de la voie des stands.
- [ ] La purger. Avec un ordre de carburant déjà au menu et un stop-and-go : l'ordre revient après.
- [ ] Un drive-through ne change pas la perte au stand affichée.
- [ ] Si neutralisation : « stands fermés » au lieu de « box », puis « box » à l'ouverture ; « drapeau vert » dit à la relance.
- [ ] « Les stands sont ouverts ou pas ? » : ouverts ou fermés, rien d'autre.
- [ ] Couper une chicane pour passer quelqu'un, puis garder la place. Noter l'heure : je lirai le `trace_*.txt` du jeu.

## 5. Course en ligne (20 min, si tu en as envie)

- [ ] Enregistrement lancé comme en séance 3.
- [ ] Écarts et positions justes, pas d'annonce en double avec la voix du jeu.
- [ ] Sur Discord, l'ingénieur attend quand un équipier parle.

## 6. Après avoir roulé (15 min)

- [ ] Sessions : les courses sont là, l'écart au leader n'a pas de saut, un abandon est bien compté comme abandon.
- [ ] Débrief : places gagnées ou perdues au départ, aux stands, en piste.
- [ ] Télémétrie : le fichier s'ouvre sur ton meilleur tour entier. Studio 3D fluide, un clic sur une perte ouvre le bon virage.
- [ ] Coach IA : une question sur la course. Aucun chiffre inventé, « stop » l'arrête tout de suite.
- [ ] Fermer l'app : le rapport de `heap-watch` finit par « 0 faute(s) ».

## À rapporter

1. Ce fichier, coché et annoté.
2. Le fichier de la séance 3 (`.jsonl`), et celui de la 5 si tu l'as faite.
3. Le rapport de bug (Configuration › Diagnostic › « Créer le rapport »), surtout si une annonce a manqué.
4. Le rapport de `src-tauri/target/heap-watch/` s'il y a eu une faute.

## Pas dans ce parcours

Régie tablette, scènes OBS, annonces désactivées par défaut, deux PC sur un compte Steam, unités impériales,
relais à deux pilotes, autres langues que le français. Tout est dans `VALIDATION-EN-JEU.md`.
