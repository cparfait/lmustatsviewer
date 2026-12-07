# Pack voix locale (grosses configs)

Voix d'ingénieur plus humaine que Piper, générée **sur ton PC** par ta carte graphique,
sans compte ni abonnement. À associer au Coach IA local (Ollama) pour tout faire en local.

Moteur : **Chatterbox Multilingual** (Resemble AI, licence MIT), français, anglais,
espagnol, allemand et italien, avec les voix de **Derek** fournies (une par langue).

## Ce qu'il faut savoir avant

- **Carte NVIDIA récente** (8 Go de mémoire vidéo ou plus conseillés) et **12 Go
  libres** sur le disque.
- **Lent** : 4 à 6 s par phrase, même sur une RTX 4090. La voix ne parle donc pas en
  direct : elle fabrique d'avance les phrases habituelles (« Préparer la voix »). En
  course, ces phrases sortent instantanément ; le reste est dit par Piper. La lecture
  des réponses du Coach IA (🎧) attend la voix, hors course.
- Le serveur prend ~4 Go de mémoire vidéo quand il tourne. L'app le démarre seulement
  quand il sert, et l'arrête après 30 minutes sans demande et à sa fermeture.
- Chaque phrase porte un filigrane audio inaudible (Perth), ajouté par Chatterbox.

## Installer (depuis l'app)

Configuration → Ingénieur radio → voix **Allan** → fournisseur **Local (ce PC)** →
bouton **Installer la voix locale**.

Une fenêtre suit l'installation (10 à 30 minutes, environ 7 Go) : Python 3.11 si besoin
(via winget, pour ton compte Windows), PyTorch CUDA, Chatterbox, le modèle et les voix.
À la fin, l'app démarre le serveur toute seule : rien à copier ni à coller.

Ensuite : **Tester**, puis **Préparer la voix** (environ 1 000 phrases par langue, une à
deux heures, jeu fermé).

## Installer à la main (dépôt)

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

Options : `-InstallDir <dossier>`, `-VoicesFrom <dossier de .wav>`, `-SkipModel`,
`-Pause`. Sans `-VoicesFrom`, les voix du dossier `voices` à côté du script sont
copiées. Avec un autre dossier d'installation que celui par défaut, coller la ligne de
`commande-app.txt` dans les réglages avancés de l'app (« Démarrage du serveur »).

## Voix

Le dossier `voices` de l'installation contient un enregistrement par langue
(`derek-fr.wav`… ; un fichier `fr.wav` passe avant). Pour une autre voix : 5 à 10 s de
parole claire, sans musique ni bruit, d'une personne qui a donné son accord. Sans fichier
pour une langue, le serveur prend sa voix anglaise (fort accent).

## Désinstaller

Supprimer le dossier d'installation (par défaut
`%LOCALAPPDATA%\LMU Stats Viewer\voix-locale`) et le modèle dans
`%USERPROFILE%\.cache\huggingface\hub\models--ResembleAI--chatterbox`.
