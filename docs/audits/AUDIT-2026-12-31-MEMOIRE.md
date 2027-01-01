# Audit mémoire — 31 décembre 2026

Version auditée : travail vers la 1.2.2, `69bc888` et modifications en cours. Décision et corrections : D-134.
**Mesuré** = relevé sur le PC de Cris. **Estimé** = calculé, pas relevé dans l'app.

## Où part la mémoire (app de dev ouverte, environ 1,6 Go)

| Partie | Mémoire |
|---|---|
| Processus graphique de WebView2 | 616 Mo, dont 575 Mo de mémoire vidéo |
| Fenêtre principale | 415 Mo |
| Fenêtre des overlays | 207 Mo |
| Programme Rust | 129 Mo |
| Piper (voix) | 100 Mo |

La version publiée devrait prendre moins : React de dev et ses outils n'y sont pas. Pas mesuré.

## Corrigé

| Sujet | Avant | Après | Preuve |
|---|---|---|---|
| Fenêtre des overlays, 4 écrans, widgets sur l'écran principal | 366 Mo de mémoire vidéo | 91 Mo | Mesuré, fenêtre d'essai hors de l'app |
| Lecture d'un tour, 98 canaux, fichier 1 | pointe à 103 Mo | 73 Mo | Mesuré, résultat identique (empreinte comparée) |
| Lecture d'un tour, 98 canaux, fichier 2 | pointe à 96 Mo | 69 Mo | Mesuré, résultat identique |
| Piper, jeu fermé depuis 10 min | environ 100 Mo | 0 | Piper mesuré ; arrêt pas essayé dans l'app |
| Dictée Parakeet, si installée, jeu fermé depuis 10 min | environ 700 Mo | 0 | Estimé ; Cris ne l'a pas |
| Phrases prêtes | environ 0,5 Mo par phrase | environ 0,13 Mo | Estimé : quelques dizaines de Mo |

Temps de lecture de la télémétrie, version de dev : 22,3 → 19,6 s sur un fichier, 13,3 → 16,3 s sur l'autre. Un seul passage chacun : pas de conclusion.

Avec un seul écran, la fenêtre des overlays ne change pas.

## Essayé, pas gardé

- Une page séparée par fenêtre : 2 Mo gagnés sur les overlays, rien sur la fenêtre principale.

## Laissé tel quel

- **Vosk** : ses modèles restent chargés. Les libérer toucherait au plantage pas encore expliqué.
- **DuckDB** : pas de limite posée, aucun besoin constaté.
- **Mode économe de WebView2** : il pourrait retarder la radio, pas vérifiable hors du jeu.
