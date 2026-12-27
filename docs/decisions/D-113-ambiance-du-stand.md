# D-113 — Ambiance du stand derrière l'ingénieur, sons fabriqués par l'app

**Date** : 2026-12-26 · **Demande de Cris** : un fond de voiture dans les échanges avec l'ingénieur.

- **Le stand, pas un moteur continu** : le pilote entend déjà le sien ; dans une vraie radio, on entend ce qui entoure
  celui qui parle. Rumeur, voitures au loin (effet Doppler), pistolet à roues.
- **Aucun son du jeu** : archives au contenu non lisible en clair, et sons du studio, à ne pas redistribuer sans accord.
  Tout est calculé par l'app (`src/lib/pitAmbience.ts`), aucun fichier audio livré.
- **Active par défaut** (demande de Cris, 2026-12-27 ; coupée à l'origine), volume à part (0 à 200 %), seulement avec l'effet radio. Bande 90–2 600 Hz : plus de grave
  que la voix, sinon le moteur perd son grondement.
  Clés `voice_pit_ambience` et `voice_pit_ambience_volume`.
- **Jamais sur une alerte critique ni sur le spotter.** Une réponse au pilote y a droit bien qu'elle soit jouée en
  priorité critique (`SpeakOpts.ambience`). Pas sur les longues lectures du Coach IA hors course.
- **Moteurs d'endurance** (retour de Cris : « trop F1 et pas hypercar ») : une impulsion par explosion, V8 à vilebrequin en
  croix, V8 et V6 biturbo, GT3. Timbre calé sur des passages enregistrés dans un replay du jeu (Barcelone, 15 Hypercars) :
  l'enregistrement sert de mesure, il n'est ni livré ni versé au dépôt. Pas de sons pris sur YouTube.
- **Jamais le même fond** (demande de Cris) : quatre scènes (voiture au loin, une seule, paquet, arrêt au stand), jamais
  deux fois la même de suite ; chaque voiture est tirée au hasard et une neuve remplace la plus ancienne après chaque message.
- **Le fond suit la piste, pas le message** (demande de Cris) : des voitures seulement au vert, si d'autres roulent à plus
  de 90 km/h hors des stands. Avant le départ, tour de chauffe, séance finie ou arrêtée, piste vide : rumeur seule.
  Neutralisation : rumeur et pistolet à roues, sans voiture. Vaut aussi pour les messages enregistrés : le fond est ajouté
  à la lecture, jamais dans le fichier. « Tester » joue toujours avec des voitures.
- Niveau mesuré à 100 % : 13 à 17 dB sous la voix, 5 à 12 dB au plus fort d'un passage.
- Si le rendu paraît trop synthétique : de vrais enregistrements libres de droits, avec le même réglage.
