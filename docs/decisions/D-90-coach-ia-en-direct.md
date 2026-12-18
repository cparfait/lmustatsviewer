# D-90 — Coach en direct : chiffres du moment, mémoire par circuit, remarques spontanées (2026-12-17)

**Décidé le 2026-12-17 par le mainteneur** : « prends toutes les idées », « il faut bien vérifier ce qui
est en place pour ne rien casser ».

1. **Chiffres remplis au moment de parler** (`ai/voiceSlots.ts`). L'IA écrit un repère (`{gap_ahead}`),
   l'app met la valeur juste avant la voix, et de nouveau si la réponse a attendu un freinage. Repère
   inconnu ou sans valeur : sa phrase est retirée. Le contrôle des réponses reste en place.
2. **Trois conseils aux pédales** : `brake-light`, `coasting`, `throttle-dip`. Comparés à la référence
   dense seule (la référence courte est l'habitude du pilote, donc ce qu'on corrige), et seulement si le
   virage coûte du temps. Jamais « freine plus fort » avec ABS actif ou blocage. Seuils par niveau.
3. **Mémoire par circuit et par classe** (`engineer/coachNotes.ts`) : « retiens que… », relue, effacée
   à la voix ou dans la Configuration, dite après l'accueil, jointe au coach IA. Gardée sur le PC.
   « Note que… » reste la note audio d'un virage. « Retiens que je veux mon écart à chaque tour » reste
   une demande radio (D-87).
4. **Le coach IA parle de lui-même** (`engineer/aiRemarks.ts`), **coupé par défaut** : ces appels
   consomment le quota du pilote. Un fait mesuré est obligatoire, l'IA peut se taire, un appel au plus
   par 3 tours et 3 minutes, rien en qualif ni aux stands. Annonce de confort pour l'arbitre : elle ne
   retire ni ne retarde aucune annonce existante (D-33).
