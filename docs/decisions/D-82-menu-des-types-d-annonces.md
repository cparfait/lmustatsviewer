# D-82 — Menu « Ce que dit ton ingénieur » : un interrupteur par type d'annonce (2026-12-15)

**Décidé le 2026-12-15 par le mainteneur**, après le message d'un joueur qui voulait moins
d'annonces (blocages, deltas, records seulement). Cris : « il faut un menu complet non pour
activer / désactiver par type ? », proposition validée (« Oui, lance-toi »).

1. **Un type par ligne**, visible sans « Plus de réglages » (Config › Ingénieur › Infos de course) :
   temps au tour (Auto / Tous / Records / Aucun), delta, secteurs, positions et écarts, carburant,
   pneus, stands et stratégie, météo, trafic et spotter, limites de piste et pénalités, conseils de
   pilotage. Liste et rangement : `src/lib/engineer/callTypes.ts`.
2. **Même réglage que la voix.** Les types sont les sujets de `radioTopics.ts` : « ne me parle plus
   de la météo » décoche la ligne, la recocher rouvre le sujet. « Reprends les annonces » rouvre ce
   qui a été coupé à la voix, **pas** ce qui a été décoché dans le menu.
3. **Toujours dits, quel que soit le menu** : drapeaux (bleu compris), dégâts, crevaison, panne
   sèche proche, batterie critique, appel au stand, pénalité à purger, tour annulé, retour en piste,
   jaune de secteur. Seul le préavis de trafic, classé « sécurité », est coupable.
4. **Le menu s'applique par-dessus Auto et Personnalisé**, sans changer de profil : passer en
   Personnalisé aurait rallumé des annonces que le profil Auto coupe. Le détail de chaque ligne
   (les anciennes cases) n'apparaît qu'en Personnalisé ; spotter et conseils du coach, toujours.
5. **Conseils du coach coupables par famille** (`src/lib/coach/tipFamilies.ts`) : la cause suivante
   prend la place du conseil coupé. Tous coupés : le widget « Coach virage » continue d'écrire.
6. **Un seul choix pour essais, qualif et course** dans le menu ; la voix permet de différencier les
   temps au tour par type de séance (le menu l'indique alors).
