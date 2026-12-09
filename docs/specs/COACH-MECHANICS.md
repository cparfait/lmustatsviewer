# Coach IA — scores de mécaniques par virage (spécification)

> ⚠️ **NON IMPLÉMENTÉ** (vérifié le 2026-12-09 : ni `brakeControlScore`, ni `trailBrakingScore`,
> ni `overlapPct`, ni `CornerScoreBar` dans `src/`). Spécification issue de l'étude d'un outil
> Les numéros de ligne cités (`lapMetrics.ts:303`) ont dérivé depuis (`:311`).

### Évolution Coach IA — passer de « analyste » à « entraîneur » (2026-06-22)


#### P1 — Scores de mécaniques par virage (priorité haute)

Ajouter dans `lapMetrics.ts` / `CornerMetrics` :

- `brakeControlScore` (0-100) — régularité de la rampe de freinage (écart-type pente `brake[k+1]-brake[k]` de `brakeIdx` à `peakIdx`)
- `trailBrakingScore` (0-100) — intensité chevauchement frein↔volant entre `peakIdx` et `apexIdx` (actuellement on a juste le booléen `trail` lapMetrics.ts:124)
- `throttleApplicationScore` (0-100) — pente remise des gaz (normalisation de `throttle0to100Ms` déjà calculé lapMetrics.ts:154)
- `trackUsageScore` (0-100) — distance à la ligne médiane. **Nécessite canal `TrackEdge`** : vérifier s'il est exposé par la shared memory LMU. Fallback : `steerCorrections` comme proxy.
- Fusionner `apexSpeedDeltaVsBest` (déjà calculé par `theoreticalBest.ts:compareToBestApex`) dans le `CornerMetrics` pour l'affichage.

Ajouter ligne synthétique dans `summarizeLapMetrics` (lapMetrics.ts:303) pour alimenter le LLM.

**Effort** : ~150 lignes dans `lapMetrics.ts`, 0 nouveau fichier.

#### P2 — Heatmap scores sur trace télémétrie (priorité haute)

Dans `TelemetryView.tsx` : barre colorée par virage (rouge→jaune→vert selon score agrégé P1). Nouveau composant `CornerScoreBar` (~80 lignes), insertion sous graphe existant. Tooltip au hover : "T7 — brake ctrl 78, overlap 5%, throttle 82".

**Effort** : 1 composant + modif mineure `TelemetryView.tsx`.

#### P3 — Détection flags d'erreurs (priorité moyenne)

Générer ces flags dans `cornerMetrics()` :

| Flag | Condition | Icône |
|---|---|---|
| `early_brake` | `brakeIdx` démarre >50m avant point théorique (cf. `trackKnowledge.ts` / ApexPoints) | ⚠️ |
| `overlap` | `overlapPct > 10%` (cf. P1) | ⚠️ |
| `abs_burst` | `absEvents >= 2` (déjà calculé lapMetrics.ts:186) | 🛡️ |
| `tc_burst` | `tcEvents >= 2` (déjà calculé lapMetrics.ts:187) | 🛡️ |
| `understeer_mid` | `steerCorrections > 3` && vitesse apex faible vs best | 🔄 |
| `late_throttle` | `throttleReopenDist` > 30m après apex | ⏱️ |

Affichage : badges discrets dans la table de virages + transmis au LLM dans `summarizeLapMetrics`.

**Effort** : ~50 lignes de heuristiques + intégration UI.

#### P4 — Prompt coach structuré "entraîneur" (priorité moyenne)


```
## Mechanics breakdown (per-lap average scores)
- Brake control: 78/100 (weakest corner: T3, 42)
- Trail braking: detected on 6/12 corners (50%)
- Brake/throttle overlap: 3 occurrences (T3, T9, T12) ← mistake
- Finding brake points: within ±10m of reference on 10/12 corners
- Min corner speed: -3 km/h vs personal best on T7
- Throttle application: 82/100 (fast reopen)
- Track usage: N/A (no track-edge channel)
```

Réécrire `system.ts` pour posture entraîneur :
- 1 chose bien faite (encouragement ancré sur les données)
- 1 priorité d'amélioration (la plus impactante, avec métrique précise)
- 1 objectif chiffré pour la prochaine session (réaliste, basé sur best self)
- 1 drill suggéré (focus sur un seul point)
- Règle : **jamais plus de 3 conseils** par analyse.

**Effort** : ~30 lignes `summarizeLapMetrics` + ajustement `system.ts`.

#### P5 — Plan d'entraînement persistant (priorité haute, différenciant)


**Tables SQLite** (migration `records.rs`) :

```sql
CREATE TABLE training_plans (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  track TEXT NOT NULL,
  car TEXT NOT NULL,
  objectives TEXT NOT NULL,   -- JSON: TrainingObjective[]
  status TEXT NOT NULL,       -- 'active' | 'completed' | 'abandoned'
  updated_at INTEGER NOT NULL
);
CREATE TABLE training_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL,
  session_file TEXT NOT NULL,
  evaluated_at INTEGER NOT NULL,
  results TEXT NOT NULL,      -- JSON: results par objectif
  best_lap_ms INTEGER,
  FOREIGN KEY (plan_id) REFERENCES training_plans(id)
);
```

**Structure TypeScript** :
```typescript
interface TrainingObjective {
  type: "apex_speed" | "brake_point" | "no_overlap" | "trail_braking" | "throttle_reopen";
  cornerN?: number;        // virage précis ou null = tout le tour
  target: number;
  tolerance: number;
  rationale: string;       // "ton best est 102, tu vises 100 pour commencer"
}
interface TrainingPlan {
  id: string;
  createdAt: number;
  track: string;
  car: string;
  objectives: TrainingObjective[];
  status: "active" | "completed" | "abandoned";
}
```

**Source des objectifs** : déduits automatiquement des faiblesses détectées par P1 (scores mécaniques). Le coach IA propose 1-3 objectifs prioritaires dans son analyse, l'utilisateur valide via bouton "👍 Je prends cet objectif".

**Effort** : 1 migration + store Zustand `trainingPlan.ts` + enrichissement prompt système.

#### P6 — Boucle d'évaluation automatique session-par-session (priorité haute)

**Comportement** :
1. Ouverture nouvelle session télémétrie → détecter `TrainingPlan` actif pour combo track+car
2. Si oui → **évaluer automatiquement** les objectifs sur le meilleur tour
3. Afficher en haut de `TelemetryView` / `AICoachPanel` :
   - "🎯 Objectif T7 ≥ 100 km/h : **RÉUSSI** (101 km/h) ✅"
   - "🎯 Objectif 0 overlap T3 : **ÉCHEC** (2 occurrences) — on réessaie"
4. Mettre à jour le plan + persister dans `training_history`

**Hook** : branche sur l'ouverture de session existante dans `Telemetry.tsx`.
**Nouveau module** : `objective-evaluator.ts` — prend `LapMetrics` + `TrainingObjective[]` → résultats (succès/échec + marge).
**Nouveau composant** : `ObjectiveBanner` affiché en haut de `TelemetryView`.

**Effort** : ~150 lignes + 1 composant UI.

#### P7 — Mémoire & progression (priorité moyenne)

Le coach reçoit en contexte : "Sur les 5 dernières sessions sur ce combo, ton apex T7 est passé de 94 → 99 → 101 km/h. **Tu progresses sur T7** (+7 km/h en 5 sorties). Objectif suivant : stabiliser T3."

**Implémentation** :
- Contexte IA dédié `progress-context.ts` (agrège l'historique)
- Section "Progression" dans `Profile.tsx` ou route `/training` : courbe d'évolution des objectifs sur les N dernières sessions

**Effort** : ~150 lignes + 1 graphe.

#### P8 — Drills ciblés (priorité basse, différenciant)


- "Drill Trail Braking : 10 tours concentrés sur T3-T4. Ignore le chrono. But : garder 15% de frein jusqu'à l'apex."
- "Drill Trajectoire : 5 tours en rouvant tôt à l'apex de T9."

Affiché comme **briefing pré-session** dans `AICoachPanel`. Bouton "Suggère-moi un drill pour la prochaine session".

**Effort** : ~80 lignes (surtout textuel/prompt).

#### P9 — Calibration pédale frein (priorité très basse)


**Effort** : 1 modal + ~100 lignes.

#### Synthèse priorité entraînement

| # | Tâche | Effort | Gain coaching |
|---|---|---|---|
| P1 | Scores mécaniques | 150 lignes | Énorme |
| P2 | Heatmap virages | 80 lignes | Énorme |
| P3 | Flags d'erreurs | 50 lignes | Moyen |
| P4 | Prompt structuré | 30 lignes | Moyen |
| P5 | Plans d'entraînement | 250 lignes + migration | Énorme |
| P6 | Évaluation auto | 150 lignes + UI | Énorme (boucle magique) |
| P7 | Mémoire progression | 150 lignes | Moyen |
| P8 | Drills | 80 lignes | Faible mais différenciant |
| P9 | Calibration pédale | 100 lignes | Marginal |

**Recommandation séquence** :
- **Bloc analytique** : P1 → P4 → P2 → P3 (scores + affichage + prompt)
- **Bloc entraîneur** : P5 → P6 → P7 → P8 (objectifs + boucle + mémoire + drills)
- P9 uniquement si `BrakePressureRaw` est exposé.

**Décision ouverte** : mode unique entraîneur (avec analyse à la demande dans le chat) vs toggle analyste/entraîneur ? Recommandation : **mode unique entraîneur**, le LLM s'adapte si on lui dit "just analyse this lap".
