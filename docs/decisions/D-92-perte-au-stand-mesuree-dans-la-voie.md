# D-92 — Perte au stand mesurée directement dans la voie (2026-12-18)

**Décidé le 2026-12-18 par le mainteneur** (« Mesure directe »), après le retour d'un testeur : 3-4 arrêts
(carburant/VE, pneus, simple passage), rien d'appris.

1. **Avant.** Perte = S3 du tour d'entrée + S1 du tour de sortie − meilleurs secteurs. Il fallait un tour
   propre avant, le tour de sortie bouclé ; un arrêt sur deux était raté s'ils s'enchaînaient ; sans tour
   propre, valeurs fausses ; aucun message en cas d'échec.
2. **Maintenant** (`src/lib/pitLoss.ts`, `PitLaneTracker`) : entre l'entrée et la sortie de la voie,
   temps à l'arrêt = voiture sous 2 km/h ; temps de voie = temps dans la voie − arrêt − temps normal sur la
   même distance, lu sur le profil temps / distance du dernier tour propre (≤ 107 % du meilleur tour
   propre) ; perte totale = voie + arrêt. Plus besoin du menu du jeu pour séparer voie et arrêt.
3. **Sans tour propre**, l'arrêt est noté en attente et chiffré au premier tour propre (6 au plus).
4. **Garde-fous.** Voie entre 3 et 90 s ; passage par le garage ignoré sans message ; perte totale
   au-delà de 150 s (réparations) : seul le temps de voie est gardé.
5. **Messages** dans l'app : mesurée (perte et voie), notée en attente, ou non mesurée.
