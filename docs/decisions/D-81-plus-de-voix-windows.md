# D-81 — Plus de voix Windows : Derek obligatoire dans la langue de l'app (2026-12-14)

**Décidé le 2026-12-14 par le mainteneur.** Cris : « on a plus besoin de voix de secours », puis
« sur la prochaine version plus besoin de voix de secours. on force les utilisateurs à télécharger
derek dans leur langue ». Complète [D-58](D-58-voix-derek-entrainee-seule-voix-locale.md).

1. **Plus de voix Windows.** Le moteur « système » (Web Speech / voix de Windows) disparaît :
   - le réglage « Moteur de voix » (Piper ou Windows) et la liste des voix Windows sont retirés
     de Config › La voix ; le réglage enregistré `voice_engine` est ignoré, tout le monde
     repasse sur Derek (ou Felipe, Tiago, Nina selon la langue et le choix du joueur) ;
   - **plus de repli automatique** : si la voix locale manque ou est en pause, la phrase n'est
     pas dite (tracée dans le journal de l'app, « non dite »). Une voix Windows au timbre
     différent au milieu de la course gênait plus qu'elle n'aidait.
   La voix du navigateur ne reste que pour le développement hors Tauri (`npm run dev`).
2. **Derek proposé à chaque langue, avec confirmation.** Cris : « il faut une confirmation lors
   du choix de la langue pour lancer le download ». Quand la voix de la langue manque, l'app
   demande « Télécharger la voix de l'ingénieur ? » (nom de la voix, langue, taille ; « sans elle,
   l'ingénieur reste muet ») : au lancement et à chaque changement de langue (`PiperAutoDownload`,
   `App.tsx`, variante `confirm` de `VoiceDownloads`), et au premier lancement à l'étape où
   la voix est connue (`SetupPreferences` : tout de suite, ou après l'écran de la voix là où
   Nina est au choix). « Plus tard » : pas redemandé avant le lancement
   suivant ou un autre choix de langue ; le bandeau de téléchargement reste dans Config › La voix.
   Les phrases préparées d'une voix déjà installée arrivent sans question (petites, D-58).
   Cris : « il faut que ça soit bien compatible avec les vieilles versions lors de la mise à
   jour » : après une mise à jour, la question attend la fermeture des nouveautés et de toute
   autre boîte de confirmation ; le réglage `voice_engine` des anciennes versions est ignoré
   (joueur sur Windows : Derek lui est proposé) ; une voix déjà installée ne déclenche rien ; la
   mise à jour d'une voix installée reste automatique (`postUpdate.ts`).
3. **L'étape « Voix de secours » de Config reste** : elle concerne Derek derrière Allan ou Nina
   (ce qu'Allan ne dit pas), pas la voix de Windows.
2 bis. **Seulement pour l'ingénieur vocal allumé** (Cris, 2026-12-15 : « on télécharge qd on active
   l'assistant ingé », « car des joueurs n'en ont pas besoin ») : ingénieur éteint, rien n'est
   téléchargé ni demandé. Allumer l'ingénieur (Config, page Live, accueil de Config, assistant)
   vaut accord : la voix part sans question (`voiceAsk.ts`, une minute). La question du point 2
   ne reste que pour un ingénieur déjà allumé dont la voix manque (mise à jour, changement de
   langue). Le choix d'allumer l'ingénieur est posé à l'installation (assistant, écran
   « Ingénieur vocal », éteint par défaut) ; à la mise à jour, le réglage du joueur est gardé.
   La modale d'explication ouverte à l'activation dans Config (`VoiceIntroModal`) n'est plus
   ouverte.
   Cris : « la voix ne peut pas être déjà là car on la met à jour quoi qu'il arrive » : la
   version suivante publie une nouvelle version de la voix. Sa mise à jour automatique au
   démarrage (`postUpdate.ts`) ne vaut plus que pour l'ingénieur allumé (`outdatedDownloads`,
   paramètre `engineerOn`) ; un joueur qui allume l'ingénieur sur une voix d'une version
   précédente la reçoit aussitôt (`VoiceDownloads`).
4. **Conséquence assumée** : sans la voix (refusée, ou pas d'internet), l'ingénieur reste muet
   tant qu'elle n'est pas téléchargée.
5. **Outil de test (version de développement seulement).** Cris : « ajoute un bouton dans config
   de dev pour simuler une mise à jour et une installation comme si on avait pas les nouvelles
   voix. Pour qqun qui a la voix derek de la V10 aussi ». Config › Outils de développement
   (`VoiceUpdateSim`, commande `dev_simulate_old_voice`, refusée hors build de dev) : nouvelle
   installation (voix de la langue effacée, assistant ouvert) ; mise à jour sans la voix (voix
   effacée, version précédente notée 1.0.10, à relancer) ; mise à jour depuis la 1.0.10. En
   1.0.10, Derek n'était pas une voix locale : le joueur avait une voix Piper d'origine
   (`fr.onnx`, Tom…) et le paquet Cartesia « Derek » (`voice_pack/<langue>`). La simulation pose
   de faux fichiers à ces noms et choisit la voix de Windows ; le nettoyage du démarrage doit les
   effacer.
