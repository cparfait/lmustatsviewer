# D-87 — Silence jusqu'à la fin, parle plus ou moins, demandes retenues, verdict du virage, prévisions vérifiées

**Décidé le 2026-12-16 par le mainteneur** (« corrige tout »).

1. **Silence jusqu'à la fin** (`radioTopics.ts`, `untilEnd`) : « tais-toi jusqu'à la fin », « jusqu'au
   damier » coupent la radio sauf sécurité, au lieu de préparer un plein d'essence. Le damier lève le
   silence : le bilan se dit. « Jusqu'à la fin du tour » vaut un tour. Avec un sujet (« plus de météo
   jusqu'à la fin »), seul ce sujet se tait, et il revient à la séance suivante.
2. **« Parle plus »** (`radioHabits.ts`, `radioHabitReplies.ts`) : un palier par demande. Radio
   réduite → annonces normales, puis chrono, écarts et position à chaque tour. **« Parle moins »**
   retire d'abord ces ajouts ; redit, il ne reste que l'essentiel, comme avant.
3. **Demandes retenues** sur ce PC (`lmu.radioHabits`) : points à chaque tour par type de séance,
   alerte derrière répétée en course. L'ingénieur le dit. « Juste pour cette course » ne retient
   rien ; « arrête les rappels » et « annule les alertes » effacent aussi la mémoire.
4. **« Comment on travaille ensemble ? »** relit ce qui est réglé à la voix ; **« oublie mes
   réglages radio »** remet les annonces d'origine. Phrase entière exigée : un mot dans une question ne
   change jamais un réglage. Le menu des types d'annonces (D-82) n'est pas touché.
5. **Alerte derrière « à chaque fois »** (0,5 à 8 s) : se réarme quand l'écart se rouvre d'une seconde.
   Sans « à chaque fois », elle reste dite une seule fois. Les alertes d'écart suivent maintenant le
   réglage « positions dans la classe », comme les réponses : avant, toujours le général.
6. **Virage travaillé** (`coach/cornerWork.ts`) : après le rappel du début, trois passages propres
   donnent un verdict (mieux, pareil, moins bien), à partir d'un dixième. L'écart est corrigé de celui
   des autres virages : une piste plus rapide partout n'est pas un progrès du virage. Moins de trois
   autres virages mesurés : pas de verdict. Pas en mode Drill.
7. **Prévisions d'arrêt vérifiées** (`callCheck.ts`) : « il ressortira derrière / devant toi » est
   comparé au classement 8 s après sa sortie. Au bilan, une erreur est reconnue, et deux prévisions
   justes ou plus sans erreur sont dites. Ne comptent que les phrases envoyées à la voix ; abandonné si
   le joueur s'arrête entre-temps. Les autres annonces ne sont pas vérifiées.
