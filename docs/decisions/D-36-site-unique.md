# D-36 — Site unique

> Décision verrouillée, contenu repris **mot pour mot** de `SUIVI.md` §2 (déplacement du 2026-12-09).
> Ne pas modifier sans demande explicite du mainteneur ; une nouvelle décision crée un nouveau fichier.

**Décidé (2026-10-09)** — supersède « site dédié séparé de la vitrine » (ligne « Base communautaire ») et l'hébergement de la vitrine sur le Docker domestique. **Un seul site, `lmu.cparfait.ovh`, sur le VPS** (même conteneur que l'API) : vitrine à la racine (`/`, `/changelog.html`), classements sur `/classements.html` (`/combo.html`, `/pilote.html` inchangés : liens des apps installées valables). `lmustatsviewer.cparfait.ovh` **redirige en 301** (chemin conservé). **Palette de l'app partout** (orange `#D93B00`, clair par défaut), en-tête / pied de page / langue / thème communs. La vitrine vit désormais dans le dépôt (`community/site`) ; `C:\tmp\__DEV__\lmusv-site` est obsolète.
