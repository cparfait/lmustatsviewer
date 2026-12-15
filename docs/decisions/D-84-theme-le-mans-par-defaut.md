# D-84 — Thème Le Mans à l'installation et à la mise à jour (2026-12-15)

**Décidé le 2026-12-15 par le mainteneur** : « il faut forcer le nouveau thème LMU à la mise à jour ou à
l'installation. Pour la mise à jour il faut conserver clair ou sombre ». Remplace, pour le thème par
défaut, [D-09](D-09-themes.md) (les installations existantes gardaient leur thème).

1. **Installation neuve** : Le Mans sombre, dès l'assistant de premier lancement (`applyStartTheme`, `main.tsx`).
2. **Mise à jour** : famille Le Mans, en gardant clair ou sombre, quelle que soit la famille d'avant.
3. **Une seule fois par PC** (repère `lmu-theme-lmu-applied`, `stores/theme.ts`) : si le joueur choisit
   ensuite un autre thème, les mises à jour suivantes n'y touchent plus. Interprétation à confirmer.
