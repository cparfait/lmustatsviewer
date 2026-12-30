# D-133 — Derek et Nina : l'ingénieur s'accorde avec sa voix

Date : 2026-12-30.

Demande de Cris : « faire la différence entre masculin et féminin entre Derek et Nina pour les réponses ».

1. Les phrases restent écrites au masculin. Quand Nina parle, `speaker.ts` accorde celles où l'ingénieur parle de lui (« Désolée », « ton ingénieure », « поняла »), à l'écran comme à la voix. Rien ne change pour Derek.
2. Les phrases adressées au pilote (« prêt », « готов ») ne changent jamais.
3. L'IA sait qui parle : une ligne ajoutée au prompt des réponses parlées, seulement pour Nina.
4. Voix en ligne (Allan) : masculin, pour ne pas refaire payer les phrases déjà préparées.
5. Un test par langue signale une phrase ajoutée au masculin sans son féminin.
