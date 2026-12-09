# Coach IA — plan de la phase 1 (juin 2026)

> ⚠️ **Historique et livré** : cette phase est terminée depuis le 2026-06-08 (voir la ligne
> « AI Coach — ✅ FAIT » de `SUIVI.md` §5). Le plan est gardé pour retrouver l'intention
> d'origine, pas comme travail à faire. Numéros de ligne et chemins d'alors peuvent avoir bougé.

## AI Coach — Phase 1 (plan initial, conservé pour référence)

> Item #93. BYO-key, post-race d'abord. Voir entrée journal 2026-06-08 pour le cadrage.
> Corrections de la spec TEST_TROPHY intégrées (Anthropic `system`, appels via Rust,
> SQLite≠DuckDB, `listModels`, setup `.svm` réel).

**Backend Rust — `commands/ai.rs` (nouveau)** : proxy HTTP unique pour les 6 fournisseurs
(évite CORS + sort la clé de la WebView).
- `ai_chat(provider, url, headers, body) -> Value` (non-stream en Phase 1)
- `ai_list_models(url, headers) -> Value`
- `ai_set_key(plain)` / `ai_get_key()` — AES-256-GCM (`ring`), clé dérivée hostname+user
  (= **obfuscation**, pas vraie sécurité).
- Deps : `reqwest` (json, rustls-tls), `ring`. CSP inchangée (appels côté process Rust).

**Frontend — `src/lib/ai/`** :
- `types.ts` ; `providers/{openai-compat,anthropic,google,ollama}.ts` + `index.ts`
  (OpenAI-compat sert OpenAI/DeepSeek/Mistral) ; `models.ts` (filtre chat + tri récence
  + cache `config ai_models_cache_<p>` + fallback statique) ; `cost.ts` (`COST_MAP` par
  préfixe + fallback « inconnu ») ; `coach.ts` (`analyze`, `testConnection`).
- `AIProvider` étend la spec avec `listModels(key)` + `modelsEndpoint`.

**Cœur valeur — `src/lib/ai/context/postrace-context.ts`** : `buildPostRaceContext(sessionId)`
condense en ~600-1000 tokens : (1) résultat session (SQLite `session_detail.rs`),
(2) **setup `.svm` réel** lié (`get_setup_content` via `linked_session_id`), (3) **features**
télémétrie résumées (apex/freinage/deltas pneus — pas de dump brut), (4) référence alien
(ohne_speed). Sections manquantes **omises explicitement** (le system prompt interdit
d'inventer).

**Prompts — `src/lib/ai/prompts/{system,postrace}.ts`** : base FR/EN/ES/DE (spec §4) +
quick (300 tok) / full (1000 tok). Pas de JSON circuits (Phase 2 coupée).

**UI/store/i18n** : `stores/app.ts` (+8 props, clé via `ai_set_key`) ; carte « AI Coach »
dans `Config.tsx` (provider, clé masquée, **dropdown modèle dynamique + Rafraîchir**,
langue, max tokens, Test) ; bouton « Analyser » + panel dans `SessionDetail.tsx` ;
clés i18n dans les `.ts` (pas `.json`).

**Ordre** : 1) `ai.rs` → 2) provider OpenAI + `listModels` (valider sur clé réelle) →
3) autres providers → 4) **extracteur de contexte (valider sur vraie session avant tout
appel IA)** → 5) prompts + `analyze` → 6) UI/store/i18n.

**Hors Phase 1** : streaming SSE, mode Live + triggers + rate limiter (Ph.3), TTS coach
(Ph.4, trivial via `speak()`), comparaison tours / historique analyses (Ph.5), communauté.
