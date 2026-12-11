# D-46 — Overlays : 22 widgets fusionnés, réglages sur l'écran

**Décidé le 2026-12-09 par le mainteneur** (retour d'un testeur : « la partie overlays est brute, il faut
l'alléger et mettre plus d'infos » → « fais tout d'un coup »).

1. **Fusion de 4 widgets en double** (26 → 22) : `endurance` → `dashboard` (« Séance »), `tracklimits` →
   `flags` (« Direction de course »), `coach` → `radio` (« Radio & Coach »), `speed` → `telemetry`
   (Vmax / Vmin). Les anciennes configs sont converties à la lecture (`migrateLegacyOverlays`,
   `src/lib/overlays.ts`) : position et cadre repris quand seul l'ancien widget était affiché, contenu
   ajouté quand les deux l'étaient. Les anciennes adresses VR / OBS (`?w=endurance`…) restent valides
   (`LEGACY_OVERLAY_IDS`).
2. **Réglages dans l'overlay** : en Mode Édition, le ⚙ d'un widget ouvre un panneau (`OverlayEditPanel`)
   placé dessous → dessus → à droite → à gauche → sinon dans l'écran, **toujours sur l'écran du widget**,
   jamais à cheval (`placePanel`, `src/lib/overlayCalc.ts`). Un seul panneau à la fois, Échap le ferme
   d'abord. Les réglages complets (position, échelle) restent dans l'app.
3. **Page allégée** : profils tout faits (course, endurance, qualif, stream), widgets rangés par famille,
   réglages dans un tiroir latéral avec aperçu en direct.
4. Les calculs des widgets (classement, relatif par position en piste, rival, conso par tour) sont purs et
   testés (`overlayCalc.ts`, suite `pure.suite.ts`).

Lève le gel « plus de widgets » de la phase 9 pour cette refonte uniquement : aucun nouveau widget n'est ajouté.
