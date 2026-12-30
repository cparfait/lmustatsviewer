/**
 * Contrôle des textes écrits par l'IA (`src/lib/ai/writtenGuard.ts`, D-127) : un chiffre, un
 * virage, un nom ou une cause absent des données n'est jamais montré ; ce qui est juste passe,
 * dans les 10 langues. Phrases fautives : vraies réponses de modèles (2026-12-30).
 */

import { eq, ok, section } from "../assert";
import { guardWritten, writtenSources, type WrittenReason } from "@/lib/ai/writtenGuard";
import { converseStream } from "@/lib/ai/coach";
import { kiloProvider } from "@/lib/ai/providers/free";
import { openaiProvider, openrouterProvider } from "@/lib/ai/providers/openai-compat";
import { systemPrompt } from "@/lib/ai/prompts/system";

const RACE = `Analyse complète de ma session. Append a fenced \`\`\`json block of the form {"objectives":[]}.

---
## Session
Track: Circuit de Spa-Francorchamps — Race, 90 min
Car: BMW M4 LMGT3 · Driver: Pilote
## Your result
Start P8 → Finish P3 (class) / P26 overall
Best lap: 2:26.700 (S1 39.400 · S2 66.200 · S3 41.100)
Theoretical optimal (best sectors S1 39.400 + S2 66.200 + S3 41.000): 2:26.600
Clean-lap pace (33 valid laps): median 2:27.600 · std dev 0.507s · within 0.5s of best 24%
Fuel (% of tank): start 95.0% → finish 23.0% · avg use 4.5% per lap over 34 laps
## Lap-by-lap (yours)
L2: 2:28.400 | S1 39.600 S2 66.400 S3 42.400 | fuel 90.5% (used 4.5%)
L19: 2:26.700 | S1 39.800 S2 66.700 S3 40.200 | fuel 14.0% (used 4.5%)
L21: 2:28.400 | S1 39.500 S2 66.200 S3 42.700 | fuel 95.0% (used 4.5%)
L36: 2:26.900 | S1 39.500 S2 66.300 S3 41.100 | fuel 27.5% (used 4.5%)
Tyre wear used (last lap) FL/FR/RL/RR: 18%/15%/12%/12%

## Charts
\`\`\`chart
{"type":"bar","title":"Best lap per track","unit":"lap","labels":["Spa","Monza"],"series":[{"name":"You","values":[138.242,107.904]}]}
\`\`\``;

const TELEMETRY = `Pourquoi je perds du temps ?

--- Session data ---
## Corners of this track (the ONLY corner names you may use)
La Source (T1), Raidillon (T3-4), Les Combes (T7-8)
## Corner comparison vs reference lap (apex speed + time lost)
  C1 [La Source (T1)]: apex 67 km/h (-4 km/h vs ref), +0.21 s
  C5 [Les Combes (T7-8)] (apex at 2.31 km): 118 km/h (+2 km/h vs ref), -0.05 s
Tyre temp (carcass): FL 62°C FR 63°C RL 61°C RR 60°C`;

const src = (data: string, lang: string) =>
  writtenSources([{ role: "system", content: systemPrompt(lang) }, { role: "user", content: data }], lang);

function facts(): void {
  section("textes écrits — chiffres inventés retirés (D-127)");
  const race = src(RACE, "fr");
  const bad = (text: string, reason: WrittenReason, why: string, s = race) => {
    const g = guardWritten(text, s);
    eq([g.faults[0]?.reason, g.text], [reason, ""], why);
  };
  const fine = (text: string, why: string, s = race) => {
    const g = guardWritten(text, s);
    eq([g.faults.map((f) => `${f.reason} ${f.detail}`), g.text], [[], text], why);
  };
  // Vraies phrases inventées par des modèles.
  bad("Ton tour optimal théorique (67 km/h) reste inaccessible.", "number", "« 67 km/h » : 66.700 s n'est pas une vitesse");
  bad("Il faut viser 104 km/h à la corde.", "number", "vitesse inventée");
  bad("Pousse la vitesse à la corde à 92 km/h au lieu de 86.", "number", "exemple de nos anciennes consignes");
  bad("S1 : 39.400–39.800 km/h, régulier.", "number", "temps donné en km/h");
  bad("Freine 10 m plus tard au bout de la ligne droite.", "number", "distance de freinage inventée");
  bad("L'écart est de +1.700 ms sur le secteur.", "number", "mauvaise unité (ms)");
  bad("Tu as roulé 45 tours propres.", "number", "nombre de tours inventé");
  bad("Au tour L48 tu craques.", "number", "tour qui n'existe pas");
  bad("Tu termines P5 de la classe.", "number", "place inventée");
  bad("S1 : 41.100 au meilleur tour.", "place", "temps du S3 donné au S1");
  bad("L21 : 2:26.900, un bon tour.", "place", "temps du L36 donné au L21");
  bad("Revois l'accélération depuis la sortie du Madsik.", "name", "virage qui n'existe pas");
  bad("Travaille la sortie du virage 3.", "corner", "numéro de virage sans donnée de virage");
  bad("Soigne ta ligne à Eau Rouge pour porter la vitesse.", "corner", "virage réel, mais absent des données");
  bad("Le saut au S3 du L21 indique des pneus trop froids.", "unmeasured", "pneus froids sans température");
  bad("Tu perds du temps à cause du trafic.", "unmeasured", "trafic jamais mesuré");
  bad("Vise 138.242 s, comme à Monza.", "number", "valeur de l'exemple de graphique");

  section("textes écrits — ce qui est juste passe");
  fine("Meilleur tour en **2:26.700**, médiane 2:27.600, écart-type 0,507 s.", "copie, gras, virgule décimale");
  fine("L'écart est de 0.100 s en S3 : 41.100 − 41.000 = 0.100 s.", "calcul montré");
  fine("S3 en 40.200 au L19 contre 42.700 au L21, soit 2.500 s.", "différence de deux chiffres cités");
  fine("L2 et L21 en 2:28.400, soit +1.700 s sur ton meilleur.", "écart au meilleur tour, sans le recopier");
  fine("S3 : 42.400 à 42.700 du L2 au L21.", "plage de tours");
  fine("Tu pars P8 et tu finis P3, soit +5 places.", "places");
  fine("Il te restait 23 % à l'arrivée pour 4,5 % par tour, soit environ 5 tours.", "projection");
  fine("Cause non mesurée : peut-être le trafic, les données ne le disent pas.", "supposition dite comme telle");
  fine("Garde 2 ou 3 tours de chauffe après l'arrêt.", "petits nombres de langage");
  fine("Sans température, je ne peux pas dire si les pneus étaient froids.", "donnée absente dite");
  fine("Meilleur tour 2'26.700, 3 dixièmes entre 39.500 et 39.800.", "autres écritures des temps");

  // Majuscules de titre (vraies réponses de gemma4, 2026-12-30) : pas des noms inventés.
  fine("**Second Largest Time Loss:** S3, 42.400 on L2.", "titre anglais en majuscules", src(RACE, "en"));
  fine("- Reglajes y Aerodinámica", "libellé court", src(RACE, "es"));
  fine("Tempo: 2:26.700, Ostatnie okrążenie 2:26.900.", "majuscule après une virgule", src(RACE, "pl"));

  const tel = src(TELEMETRY, "fr");
  fine("À La Source (T1), tu passes à 67 km/h à la corde : 4 km/h de moins, 0.21 s perdues.", "télémétrie : virage et vitesses reçus", tel);
  fine("Les Combes (T7-8), à 2,31 km : 118 km/h.", "plage de numéros et distance", tel);
  fine("Tes pneus sont froids : 60 à 63 °C.", "pneus froids mesurés", tel);
  const hot = src("## Car\nTyre temp (carcass): FL 88°C FR 91°C RL 84°C RR 86°C", "fr");
  bad("Tes pneus sont froids.", "contradiction", "pneus froids démentis par la mesure", hot);
  fine("On ne peut pas dire si c'est dû aux pneus froids.", "doute dit comme tel", hot);
  bad("À Pouhon tu lâches trop tôt.", "name", "virage absent de la liste", tel);
  bad("Au T10, tu lâches trop tôt.", "corner", "numéro absent de la liste", tel);
  bad("À La Source, vise 71 °C de moins.", "number", "grandeur différente", tel);
}

function languages(): void {
  section("textes écrits — 10 langues : juste gardé, inventé retiré");
  const S: Record<string, [string, string]> = {
    fr: ["Ton meilleur tour est 2:26.700 et ta médiane 2:27.600.", "Vise 104 km/h à la corde."],
    en: ["Your best lap is 2:26.700 and your median 2:27.600.", "Aim for 104 km/h at the apex."],
    es: ["Tu mejor vuelta es 2:26.700 y tu mediana 2:27.600.", "Busca 104 km/h en el vértice."],
    de: ["Deine beste Runde ist 2:26,700, dein Median 2:27,600.", "Peile 104 km/h am Scheitel an."],
    it: ["Il tuo miglior giro è 2:26.700 e la mediana 2:27.600.", "Punta a 104 km/h alla corda."],
    pt: ["Sua melhor volta é 2:26.700 e sua mediana 2:27.600.", "Mire 104 km/h no ápice."],
    "pt-PT": ["A tua melhor volta é 2:26.700 e a mediana 2:27.600.", "Aponta para 104 km/h no ápice."],
    ru: ["Твой лучший круг 2:26,700, медиана 2:27,600.", "Целься в 104 км/ч в апексе."],
    pl: ["Twoje najlepsze okrążenie to 2:26,700, a mediana 2:27,600.", "Celuj w 104 km/h w szczycie."],
    nl: ["Je beste ronde is 2:26.700 en je mediaan 2:27.600.", "Mik op 104 km/h op de apex."],
  };
  for (const [lang, [good, bad]] of Object.entries(S)) {
    const g = guardWritten(`${good}\n${bad}`, src(RACE, lang));
    eq([g.text, g.faults.length], [good, 1], `${lang} : phrase juste gardée, vitesse inventée retirée`);
  }
}

function layout(): void {
  section("textes écrits — mise en page, tableaux, graphiques, objectifs");
  const s = src(RACE, "fr");
  eq(guardWritten("## Vitesse\n- Vise 104 km/h.\n\n## Rythme\n- Médiane 2:27.600.", s).text, "## Rythme\n- Médiane 2:27.600.", "rubrique vidée : titre retiré");
  eq(guardWritten("- S1 régulier. Tu passes à 104 km/h. C'est trop lent.\n- S2 stable.", s).text, "- S1 régulier.\n- S2 stable.", "la suite qui commente un chiffre inventé part avec lui");
  eq(
    guardWritten("| Secteur | Temps |\n|---|---|\n| S1 | 39.400 |\n| S2 | 65.900 |", s).text,
    "| Secteur | Temps |\n|---|---|\n| S1 | 39.400 |",
    "tableau : seule la ligne fausse part",
  );
  const chart = (v: number) => `\`\`\`chart\n{"type":"bar","title":"S3","unit":"s","labels":["L19","L21"],"series":[{"name":"S3","values":[40.2,${v}]}]}\n\`\`\``;
  eq(guardWritten(chart(42.7), s).faults.length, 0, "graphique aux valeurs reçues : gardé");
  eq(guardWritten(chart(43.9), s).text, "", "graphique avec une valeur inventée : retiré");
  const goals = `\`\`\`json\n{"objectives":[{"title":"S3","metric":"Temps S3","current":"41.100","target":"41.000"},{"title":"S3 moyen","metric":"Temps S3","current":"41.500","target":"40.300"}]}\n\`\`\``;
  const kept = JSON.parse(guardWritten(goals, s).text.split("\n")[1]) as { objectives: { title: string }[] };
  eq(kept.objectives.map((o) => o.title), ["S3"], "objectif au chiffre inventé retiré, l'autre gardé");
  eq(guardWritten('```json\n{"objectives":[{"title":"S3","target":"39.9', s).text, "", "bloc illisible au chiffre inventé : jamais montré brut");

  const answer = `## 1. Forces\n- **Rythme :** médiane 2:27.600.\n\n**2. Progrès**\n- Vise 104 km/h.\n\n| Secteur | Temps |\n|---|---|\n| S1 | 39.400 |\n\nBilan : S3 à 41.100. ${goals}`;
  let prev = "";
  let grows = true;
  for (let i = 0; i <= answer.length; i++) {
    const p = guardWritten(answer.slice(0, i), s, true).text;
    if (!p.startsWith(prev) || p.includes("104")) grows = false;
    prev = p;
  }
  ok(grows, "en cours d'écriture : le texte vérifié ne fait que s'allonger, rien d'inventé ne passe");
}

/** Faux flux : une réponse par envoi (`error` : refus HTTP). */
async function stream(): Promise<void> {
  section("analyse vide : raisonnement court, relance, repli (D-127)");
  const g = globalThis as unknown as Record<string, unknown>;
  const before = g.window;
  const handlers = new Map<number, (e: unknown) => void>();
  let next = 1;
  let onLine: ((e: unknown) => void) | null = null;
  let script: { text?: string; stop?: string; error?: string }[] = [];
  const bodies: Record<string, unknown>[] = [];
  g.window = {
    __TAURI_INTERNALS__: {
      transformCallback: (cb: (e: unknown) => void) => {
        handlers.set(next, cb);
        return next++;
      },
      invoke: async (cmd: string, a: Record<string, unknown> = {}) => {
        if (cmd === "plugin:event|listen") {
          onLine = handlers.get(a.handler as number) ?? null;
          return next++;
        }
        if (cmd !== "ai_chat_stream") return null;
        bodies.push(a.body as Record<string, unknown>);
        const step = script.shift() ?? {};
        if (step.error) throw new Error(step.error);
        const send = (o: unknown) => onLine?.({ event: "x", id: 1, payload: `data: ${JSON.stringify(o)}` });
        for (const w of (step.text ?? "").match(/\S+\s*/g) ?? []) send({ choices: [{ delta: { content: w } }] });
        if (step.stop) send({ choices: [{ delta: {}, finish_reason: step.stop }] });
        return null;
      },
    },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
  };
  const run = async (provider: typeof openrouterProvider, steps: typeof script) => {
    script = steps;
    bodies.length = 0;
    let shown = "";
    let cut: string | null = null;
    let removed = 0;
    const text = await converseStream({
      provider, model: "m", apiKey: "k", lang: "fr", history: [{ role: "user", content: RACE }], maxTokens: 400,
      onToken: (c) => (shown += c),
      onTruncated: (r) => (cut = r),
      onRemoved: (f) => (removed = f.length),
    });
    return { text, shown, cut: cut as string | null, removed, efforts: bodies.map((b) => (b.reasoning as { effort?: string } | undefined)?.effort ?? null) };
  };
  try {
    const good = "Meilleur tour 2:26.700. Médiane 2:27.600.";
    let r = await run(openrouterProvider, [{ text: good }]);
    eq([r.text, r.shown, r.efforts], [good, good, ["low"]], "analyse OpenRouter : raisonnement court, un seul envoi");
    r = await run(openrouterProvider, [{ stop: "length" }, { text: good }]);
    eq([r.text, r.cut, r.efforts], [good, null, ["low", "none"]], "analyse vide : relancée une fois sans réflexion");
    r = await run(kiloProvider, [{ stop: "length" }, { stop: "length" }]);
    eq([r.text, r.cut, r.efforts.length], ["", "length", 2], "encore vide : pas de troisième envoi, le pilote est prévenu");
    r = await run(openrouterProvider, [{ stop: "length" }, { error: "HTTP 400: Reasoning is mandatory" }]);
    eq([r.text, r.cut], ["", "length"], "relance refusée : message d'analyse vide, pas d'erreur technique");
    r = await run(openrouterProvider, [{ error: "HTTP 400: effort not supported" }, { text: good }]);
    eq([r.text, r.efforts], [good, ["low", null]], "raisonnement court refusé : envoi sans l'option");
    r = await run(openaiProvider, [{ stop: "length" }]);
    eq([r.text, r.cut, r.efforts.length], ["", "length", 1], "autre fournisseur : pas de relance");

    r = await run(openrouterProvider, [{ text: `${good} Vise 104 km/h. C'est ton défaut.\nS3 à travailler.` }]);
    eq([r.text, r.removed], [`${good}\nS3 à travailler.`, 1], "chiffre inventé : retiré de la réponse, et compté");
    ok(!r.shown.includes("104") && r.shown === r.text, "chiffre inventé : jamais affiché ni lu, même en cours d'écriture");
    r = await run(openrouterProvider, [{ text: "Vise 104 km/h partout." }]);
    eq([r.text, r.shown, r.removed], ["", "", 1], "tout était inventé : rien n'est montré");
  } finally {
    for (let i = 0; i < 5; i++) await new Promise((res) => setTimeout(res, 0));
    g.window = before;
  }
}

export async function run(): Promise<void> {
  facts();
  languages();
  layout();
  await stream();
}
