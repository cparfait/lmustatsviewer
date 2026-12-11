# D-55 — Voix IA locale : l'app n'installe ni ne lance plus de serveur (2026-12-11)

**Décidé le 2026-12-11 par le mainteneur.** Mainteneur : « la voix ia local du coup est basée sur
quoi ? car il n'y a pas d'interet vu que l'on a pu créer derek via pipper », puis « on supprime le
serveur local. On permet juste à l'utilisateur d'ajouter un serveur local s'il en a un mais sans
l'installation etc ».

1. **Retiré** : tout ce qui installait et faisait tourner le serveur Chatterbox Multilingual sur
   la carte graphique :
   - `tts_local_server.rs` : démarrage à la demande, arrêt après 30 minutes, arrêt à la fermeture ;
   - le pack d'installation `scripts/local-voice-pack/` et `local_tts_server.py` ;
   - la commande de lancement ;
   - la proposition de démarrage au lancement ;
   - la carte d'état et d'installation de la Config et de la vue d'ensemble.
2. **Gardé** : le fournisseur « Local (ce PC) ». Le joueur qui fait déjà tourner son propre
   serveur au format OpenAI `/v1/audio/speech` (Kokoro, Chatterbox…) indique son adresse
   (`http://127.0.0.1:8880` par défaut). Le relais Rust n'accepte toujours que les adresses de
   boucle locale.
3. **Pourquoi** : Derek entraîné sous Piper (D-52) donne la voix de Derek sans internet, pour
   toutes les phrases, dynamiques comprises, sans le coût du serveur :
   | | Derek Piper | Voix IA locale (Chatterbox) |
   |---|---|---|
   | Matériel | processeur, tout PC | carte NVIDIA, plusieurs Go de mémoire vidéo pris au jeu |
   | Installation | ≈ 60 Mo par langue | Python et plusieurs Go |
   | Délai | une fraction de seconde | plusieurs secondes par phrase |

   Son seul avantage était une diction un peu plus expressive. Elle ne justifiait ni l'installeur
   ni la gestion du processus.
