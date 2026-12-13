// Nina dans les six autres langues (D-60, 2026-12-13) : voix Cartesia choisies par Cris.
//
// Retrouve chaque voix par son nom dans la bibliothèque Cartesia, puis fait dire le corpus de
// la langue par generate.mjs (une langue après l'autre, dossier voice-train/<langue>-nina).
// Les phrases déjà faites ne sont pas repayées : on peut arrêter et relancer.
//
//   node scripts/voice-train/nina-toutes.mjs            identifiants trouvés et devis (rien de payé)
//   node scripts/voice-train/nina-toutes.mjs --yes      génère tout
//   ... --langs en,de                                   quelques langues seulement
//
// Clé : CARTESIA_API_KEY dans l'environnement, jamais écrite ni affichée.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const API = "https://api.cartesia.ai";
const API_VERSION = "2026-08-14";
/** Pro : 1 crédit par caractère, dépassement 65 $ le million (tarifs relevés le 2026-12-13). */
const USD_PER_CREDIT = 65 / 1_000_000;

/** clé → nom Cartesia, langue de l'API, corpus, dossier ; `id` quand le nom désigne plusieurs voix. */
const NINA = {
  en: { name: "Skylar", lang: "en", corpus: "en.txt", out: "en-nina" },
  es: { name: "Marta", lang: "es", corpus: "es.txt", out: "es-nina" },
  de: { name: "Marlene", lang: "de", corpus: "de.txt", out: "de-nina" },
  it: { name: "Elena", lang: "it", corpus: "it.txt", out: "it-nina" },
  // Deux « Mariana » chez Cartesia : celle choisie par Cris (2026-12-13).
  "pt-PT": { name: "Mariana", id: "d9300964-8269-4ca8-9e8e-4ae714fcdc09", lang: "pt", corpus: "pt-PT.txt", out: "pt-PT-nina" },
  "pt-BR": { name: "Larissa", lang: "pt", corpus: "pt-BR.txt", out: "pt-BR-nina" },
};

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const yes = process.argv.includes("--yes");
const langs = String(arg("langs", Object.keys(NINA).join(","))).split(",");

const key = process.env.CARTESIA_API_KEY ?? "";
if (!key) {
  console.log("CARTESIA_API_KEY absente : la définir dans ce terminal puis relancer.");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${key}`, "Cartesia-Version": API_VERSION };

/** Voix de la langue dont le nom commence par `name` (« Skylar », « Skylar - Friendly Guide »…). */
async function find(name, lang) {
  const hits = [];
  let cursor;
  do {
    const url = `${API}/voices?limit=100&language=${lang}` + (cursor ? `&starting_after=${encodeURIComponent(cursor)}` : "");
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const r = await res.json();
    for (const v of r.data ?? []) {
      const n = String(v.name ?? "").trim().toLowerCase();
      if (n === name.toLowerCase() || n.startsWith(`${name.toLowerCase()} `) || n.startsWith(`${name.toLowerCase()}-`))
        hits.push(v);
    }
    cursor = r.has_more ? r.next_page : undefined;
  } while (cursor);
  return hits;
}

const chars = (file) =>
  [...new Set(readFileSync(file, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean))].join("").length;

const plan = [];
let total = 0;
for (const code of langs) {
  const n = NINA[code];
  if (!n) throw new Error(`langue inconnue : ${code}`);
  const found = await find(n.name, n.lang);
  const hits = n.id ? found.filter((v) => v.id === n.id) : found;
  const corpus = join("scripts", "voice-train", "corpus", n.corpus);
  const c = chars(corpus);
  if (hits.length !== 1) {
    console.log(`[${code}] « ${n.name} » : ${hits.length} voix trouvées, à préciser :`);
    for (const v of hits) console.log(`    ${v.id}  ${v.name} (${v.gender ?? "?"}) — ${String(v.description ?? "").slice(0, 80)}`);
    continue;
  }
  total += c;
  plan.push({ code, ...n, id: hits[0].id, corpusPath: corpus });
  console.log(`[${code}] ${hits[0].name} → ${hits[0].id}   ${c} caractères ≈ ${(c * USD_PER_CREDIT).toFixed(2)} $ en dépassement`);
}
console.log(`Total : ${total} caractères ≈ ${(total * USD_PER_CREDIT).toFixed(2)} $ en dépassement.`);
if (plan.length !== langs.length) console.log("Des voix sont à préciser : rien n'est lancé pour elles.");
if (!yes) {
  console.log("Devis seul. Relancer avec --yes pour générer.");
  process.exit(0);
}

for (const p of plan) {
  console.log(`\n== ${p.code} : ${p.name}`);
  const r = spawnSync(
    process.execPath,
    [join("scripts", "voice-train", "generate.mjs"), "--corpus", p.corpusPath, "--lang", p.lang, "--voice", p.id,
      "--out", join("voice-train", p.out), "--yes"],
    { stdio: "inherit" },
  );
  if (r.status !== 0) console.log(`[${p.code}] interrompu (code ${r.status}) : relancer, les phrases faites sont gardées.`);
}
