// Essai de voix féminines Cartesia, une page d'écoute pour choisir (2026-12-13).
//
// Pour chaque langue : liste les voix féminines de la bibliothèque (gratuit), en garde jusqu'à
// --per (défaut 3), leur fait dire deux phrases de radio, puis écrit
// voice-train/out/feminines/index.html (ouvrir dans le navigateur).
//
//   node scripts/voice-train/voix-feminines.mjs            devis seul (liste, rien de payé)
//   node scripts/voice-train/voix-feminines.mjs --yes      génère les extraits
//
// Options : --langs fr,en,es,de,it,pt-BR,pt-PT,ru,pl,nl  --per 3  --model sonic-3.6
//           --genre homme   voix d'homme (Derek), page voice-train/out/masculines/index.html
// Clé : CARTESIA_API_KEY dans l'environnement, jamais écrite ni affichée.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const API = "https://api.cartesia.ai";
const API_VERSION = "2026-08-14";
/** Pro : 1 crédit par caractère, dépassement 65 $ le million (tarifs relevés le 2026-12-13). */
const USD_PER_CREDIT = 65 / 1_000_000;

const PHRASES = {
  fr: "Box box box. Rentre au stand ce tour-ci. Pneus tendres neufs et de l'essence pour douze tours.",
  en: "Box box box. Pit this lap. Fresh soft tyres and fuel for twelve laps.",
  es: "Box box box. Entra en boxes esta vuelta. Neumáticos blandos nuevos y combustible para doce vueltas.",
  de: "Box box box. Komm diese Runde rein. Neue weiche Reifen und Benzin für zwölf Runden.",
  it: "Box box box. Rientra ai box questo giro. Gomme morbide nuove e benzina per dodici giri.",
  "pt-BR": "Box box box. Entra nos boxes nesta volta. Pneus macios novos e combustível para doze voltas.",
  "pt-PT": "Box box box. Entra nas boxes nesta volta. Pneus macios novos e combustível para doze voltas.",
  ru: "Бокс, бокс, бокс. Заезжай в этом круге. Новые мягкие шины и топливо на двенадцать кругов.",
  pl: "Boks, boks, boks. Zjedź na tym okrążeniu. Nowe miękkie opony i paliwo na dwanaście okrążeń.",
  nl: "Box, box, box. Kom deze ronde binnen. Nieuwe zachte banden en brandstof voor twaalf ronden.",
};
const LABELS = { fr: "Français", en: "Anglais", es: "Espagnol", de: "Allemand", it: "Italien", "pt-BR": "Portugais (Brésil)", "pt-PT": "Portugais (Portugal)", ru: "Russe", pl: "Polonais", nl: "Néerlandais" };

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const yes = process.argv.includes("--yes");
const langs = String(arg("langs", Object.keys(PHRASES).join(","))).split(",");
const per = Number(arg("per", 3)) || 3;
const model = arg("model", "sonic-3.6");
const men = arg("genre", "femme") === "homme";
const title = men ? "Voix d'homme Cartesia" : "Voix féminines Cartesia";
const out = join("voice-train", "out", men ? "masculines" : "feminines");

const key = process.env.CARTESIA_API_KEY ?? "";
if (!key) {
  console.log("CARTESIA_API_KEY absente : la définir dans ce terminal puis relancer.");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${key}`, "Cartesia-Version": API_VERSION, "Content-Type": "application/json" };

/** Voix féminines de la langue ; pour le portugais, Brésil et Portugal séparés par l'accent ou la description. */
async function feminineVoices(lang) {
  const base = lang.slice(0, 2);
  const rows = [];
  let cursor;
  do {
    const url = `${API}/voices?limit=100&language=${base}` + (cursor ? `&starting_after=${encodeURIComponent(cursor)}` : "");
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const r = await res.json();
    for (const v of r.data ?? []) {
      if (!(men ? /^masc|^male/i : /^fem/i).test(String(v.gender ?? ""))) continue;
      if ((v.language ?? base) !== base) continue;
      if (base === "pt") {
        const hint = `${(v.accents ?? []).map((a) => a.locale).join(" ")} ${v.name} ${v.description ?? ""}`.toLowerCase();
        const br = /pt-br|brazil|brasil/.test(hint);
        const pt = /pt-pt|portugal|european|europe/.test(hint);
        if (lang === "pt-BR" ? !br || pt : !pt) continue;
      }
      rows.push({ id: v.id, name: v.name, description: String(v.description ?? "").slice(0, 120) });
    }
    cursor = r.has_more ? r.next_page : undefined;
  } while (cursor);
  return rows;
}

async function synth(text, lang, voice) {
  const res = await fetch(`${API}/tts/bytes`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model_id: model,
      transcript: text,
      voice: { id: voice },
      output_format: { container: "mp3", sample_rate: 44100, bit_rate: 128000 },
      language: lang.slice(0, 2),
      generation_config: { speed: 1.05 },
    }),
  });
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Corps d'erreur seulement : la requête contient la clé.
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${new TextDecoder().decode(bytes).slice(0, 160)}`);
  return bytes;
}

const picks = [];
for (const lang of langs) {
  const all = await feminineVoices(lang);
  const chosen = all.slice(0, per);
  console.log(`${LABELS[lang] ?? lang} : ${all.length} voix, essai de ${chosen.map((v) => v.name).join(", ") || "aucune"}`);
  for (const v of chosen) picks.push({ lang, ...v });
}
const credits = picks.reduce((n, p) => n + PHRASES[p.lang].length, 0);
console.log(`${picks.length} extraits, ${credits} crédits (≈ ${(credits * USD_PER_CREDIT).toFixed(2)} $ au tarif de dépassement).`);
if (!yes) {
  console.log("Devis seul : relancer avec --yes pour générer.");
  process.exit(0);
}

mkdirSync(out, { recursive: true });
const done = [];
for (const p of picks) {
  const file = `${p.lang}-${p.name.replace(/[^\p{L}\p{N}]+/gu, "_")}.mp3`;
  try {
    if (!existsSync(join(out, file))) writeFileSync(join(out, file), await synth(PHRASES[p.lang], p.lang, p.id));
    done.push({ ...p, file });
    console.log(`  ✓ ${p.lang} ${p.name}`);
  } catch (e) {
    console.log(`  ✗ ${p.lang} ${p.name} : ${String(e.message ?? e)}`);
    if (/HTTP 40[1-3]/.test(String(e))) break;
  }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const sections = langs
  .map((lang) => {
    const items = done.filter((d) => d.lang === lang);
    if (!items.length) return "";
    return `<h2>${esc(LABELS[lang] ?? lang)}</h2>\n<p class="t">${esc(PHRASES[lang])}</p>\n` +
      items.map((d) => `<div class="v"><b>${esc(d.name)}</b> <code>${esc(d.id)}</code><br><small>${esc(d.description)}</small><br><audio controls preload="none" src="${esc(d.file)}"></audio></div>`).join("\n");
  })
  .join("\n");
writeFileSync(
  join(out, "index.html"),
  `<!DOCTYPE html><meta charset="utf-8"><title>${title}</title>
<style>body{font:15px system-ui;max-width:820px;margin:2em auto;padding:0 1em}.v{margin:.8em 0;padding:.6em;border:1px solid #ccc;border-radius:8px}.t{color:#555;font-style:italic}code{font-size:11px;color:#888}audio{width:100%;margin-top:.4em}</style>
<h1>${title}</h1>\n${sections}\n`,
);
console.log(`Page d'écoute : ${join(out, "index.html")}`);
