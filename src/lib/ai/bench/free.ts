/**
 * Essai des fournisseurs gratuits (`npm run ai:bench -- free [fournisseur…]`) : chaque service reçoit ce que
 * l'app lui enverrait vraiment, une question radio, une analyse rapide et une analyse complète.
 * À relancer à chaque version : ces offres changent sans prévenir (D-125, D-126).
 *
 * Les clés sont demandées une par une, en saisie masquée. Elles restent en mémoire : ni
 * fichier, ni ligne de commande, et elles sont effacées des messages d'erreur.
 */

import type { SessionDetail } from "@/lib/api";
import { capContext, contextLimit } from "../context/budget";
import { buildPostRaceContext } from "../context/postrace-context";
import { defaultModel } from "../models";
import { POST_RACE_MAX_TOKENS, postRacePrompt, type PostRaceMode } from "../prompts/postrace";
import { languageLock, radioSystemPrompt, voiceUserMessage } from "../prompts/radio";
import { systemPrompt } from "../prompts/system";
import { FREE_PROVIDERS, zaiProvider } from "../providers/free";
import { googleProvider } from "../providers/google";
import { stripThinking } from "../thinking";
import type { AIMessage, AIProvider } from "../types";
import { BENCH_CASES, benchContext, judge } from "./reference";

const TIMEOUT_MS = 120_000;
/** Quota par minute : une demande lourde ne doit pas faire échouer la suivante. */
const PAUSE_MS = 62_000;
/** Google compte des centaines de milliers de jetons par minute : seul le rythme des appels y joue. */
const pauseOf = (p: AIProvider) => (p.id === googleProvider.id ? 10_000 : PAUSE_MS);
/** Google d'abord (offre mixte), la section gratuite, puis Z.ai : retiré, à revoir (D-128). */
const TARGETS: AIProvider[] = [googleProvider, ...FREE_PROVIDERS, zaiProvider];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Course inventée de 32 tours, avec une télémétrie par virage : taille d'une vraie analyse. */
export function benchRaceContext(): string {
  const laps = Array.from({ length: 32 }, (_, i) => {
    const n = i + 1;
    const time = 139.2 + ((i * 7) % 11) * 0.13 + (n === 1 ? 6 : 0);
    return {
      driver_name: "Pilote Test", lap_num: n, position: 9 - Math.floor(i / 6), lap_time: time,
      s1: time * 0.27, s2: time * 0.44, s3: time * 0.29, top_speed: 255 + (i % 4),
      fuel: 0.95 - i * 0.026, fuel_used: 0.026, twfl: 1 - i * 0.008, twfr: 1 - i * 0.007,
      twrl: 1 - i * 0.006, twrr: 1 - i * 0.006, fcompound: "0,Medium", rcompound: "0,Medium",
      is_pit: false, is_valid: n % 9 !== 0,
    };
  });
  const detail = {
    session: {
      id: 1, event_id: 1, session_type: "Race", timestamp: 1784000000, track: "Circuit de Spa-Francorchamps",
      track_course: "Circuit de Spa-Francorchamps", track_event: "", setting: "", game_version: "1.42", participants: 24,
      session_laps: 32, session_minutes: 0, track_length: 6981.6, race_time: 4480, mech_fail_rate: 0, damage_mult: 100,
      fuel_mult: 1, tire_mult: 1, vehicles_allowed: "", filename: "", server_name: "",
    },
    siblings: [],
    results: [{
      is_player: true, driver_name: "Pilote Test", car_class: "GT3", unique_car_name: "BMW M4 LMGT3", car_type: "BMW M4 LMGT3",
      position: 4, class_position: 4, grid_pos: 9, class_grid_pos: 9, laps_count: 32, laps_led: 0,
      finish_status: "Finished Normally", pitstops: 0, best_lap: 139.2, best_lap_s1: 37.6, best_lap_s2: 61.2, best_lap_s3: 40.4,
      abs_best_s1: 37.6, abs_best_s2: 61.2, abs_best_s3: 40.4, optimal_lap: 139.2, vmax: 258, progression: 5,
      total_laps_valid: 29, start_fuel: 95, finish_fuel: 12, median_lap: 139.8, std_dev: 0.4, avg_best_5: 139.3,
    }],
    laps,
    stream: [],
  } as unknown as SessionDetail;
  const corners = Array.from({ length: 19 }, (_, i) => {
    const loss = ((i * 5) % 7) * 0.03;
    return [
      `### Turn ${i + 1}`,
      `- Time against your best lap: +${loss.toFixed(2)} s on average over 29 clean laps (worst lap ${(i % 9) + 3}).`,
      `- Braking point: ${90 + i * 4} m before the corner on the best lap, ${98 + i * 4} m on average; peak brake pressure ${78 + (i % 5) * 3}%.`,
      `- Minimum speed: ${96 + i * 5} km/h on the best lap, ${93 + i * 5} km/h on average; throttle reapplied ${10 + (i % 6) * 3} m after the apex.`,
      `- Front left tyre ${84 + (i % 8)} °C, front right ${81 + (i % 7)} °C; steering corrections on exit: ${i % 4} laps out of 29.`,
    ].join("\n");
  });
  return `${buildPostRaceContext(detail).text}\n\n## Telemetry by corner\n${corners.join("\n")}`;
}

export function analysis(provider: AIProvider, mode: PostRaceMode): AIMessage[] {
  const context = capContext(benchRaceContext(), contextLimit(provider));
  return [
    { role: "system", content: systemPrompt("fr") },
    { role: "user", content: `${postRacePrompt(mode, "fr")}\n\n---\n${context}\n\n${languageLock("fr")}` },
  ];
}

interface Answer { text: string; first: number; total: number; stop: string }

/** Même corps que l'app, en flux comme sur la page Coach (`stream`) ou d'un bloc comme la radio. */
async function send(p: AIProvider, model: string, key: string, messages: AIMessage[], maxTokens: number, stream: boolean): Promise<Answer> {
  const start = Date.now();
  const secs = () => (Date.now() - start) / 1000;
  let body: unknown = p.buildBody(messages, model, maxTokens, stream);
  let plain = false;
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(stream ? p.streamChatUrl(model, key) : p.chatUrl(model, key), {
      method: "POST", headers: p.buildHeaders(key), body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) {
      const next = !plain && attempt < 2 && r.status === 400 ? p.fallbackBody?.(body) : null;
      if (!next) throw new Error(`HTTP ${r.status} ${(await r.text()).replace(/\s+/g, " ").slice(0, 260)}`);
      body = next;
      continue;
    }
    if (!stream) {
      const raw: unknown = await r.json();
      const end = p.parseStop?.(raw);
      if (end?.kind === "error") throw new Error(end.message);
      return { text: stripThinking(p.parseResponse(raw)).trim(), first: secs(), total: secs(), stop: end?.kind === "stop" ? end.reason : "" };
    }
    const out: Answer = { text: "", first: 0, total: 0, stop: "" };
    const decoder = new TextDecoder();
    let rest = "";
    const read = (line: string) => {
      const c = p.parseStreamChunk(line.trim());
      if (!c) return;
      if (c.kind === "error") throw new Error(c.message);
      if (c.kind === "stop") out.stop = c.reason;
      else {
        out.first ||= secs();
        out.text += c.text;
        if (c.stop) out.stop = c.stop;
      }
    };
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      rest += decoder.decode(chunk, { stream: true });
      const lines = rest.split("\n");
      rest = lines.pop() ?? "";
      lines.forEach(read);
    }
    read(rest);
    const text = stripThinking(out.text).trim();
    // Comme l'app (`streamOnce`) : réponse vide → une seule relance, sans réflexion.
    const again = text || plain ? null : p.noReasoningBody?.(body);
    if (again) {
      body = again;
      plain = true;
      continue;
    }
    return { ...out, text, total: secs() };
  }
}

/** Clés lues une par une. Terminal : rien n'est affiché. Entrée redirigée : une ligne par service. */
export async function readKeys(targets: AIProvider[]): Promise<Map<string, string>> {
  const keys = new Map<string, string>();
  const need = targets.filter((p) => p.needsKey);
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    let all = "";
    for await (const c of stdin) all += String(c);
    const lines = all.split(/\r?\n/);
    need.forEach((p, i) => keys.set(p.id, (lines[i] ?? "").trim()));
    return keys;
  }
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  for (const p of need) {
    stdout.write(`\n${p.name}\n  clé : ${p.keyUrl ?? p.docsUrl}\n  colle-la puis Entrée (Entrée seule = passer) : `);
    const key = await new Promise<string>((done) => {
      let typed = "";
      const onData = (data: string) => {
        // Collage encadré par le terminal (ESC[200~ … ESC[201~).
        for (const ch of data.split("\u001b[200~").join("").split("\u001b[201~").join("")) {
          if (ch === "\u0003") process.exit(130);
          if (ch === "\r" || ch === "\n") {
            stdin.off("data", onData);
            done(typed.trim());
            return;
          }
          typed = ch === "\u007f" || ch === "\b" ? typed.slice(0, -1) : typed + ch;
        }
      };
      stdin.on("data", onData);
    });
    keys.set(p.id, key);
    stdout.write(key ? `reçue (${key.length} caractères)\n` : "passé\n");
  }
  stdin.setRawMode(false);
  stdin.pause();
  return keys;
}

async function tryProvider(p: AIProvider, key: string): Promise<string[]> {
  const out: string[] = [];
  const clean = (s: string) => (key ? s.split(key).join("(clé)") : s);
  const note = (s: string) => {
    out.push(clean(s));
    console.log(clean(`  [${p.id}] ${s}`));
  };
  const step = async (name: string, run: () => Promise<Answer>, check?: (a: Answer) => string[]) => {
    try {
      const a = await run();
      const faults = [...(a.text ? [] : ["réponse vide"]), ...(a.stop ? [`coupée (${a.stop})`] : []), ...(a.text && check ? check(a) : [])];
      note(`${faults.length ? "✗" : "✓"} ${name} : ${a.total.toFixed(0)} s, premier mot à ${a.first.toFixed(1)} s, ${a.text.length} caractères${faults.map((f) => ` → ${f}`).join("")}`);
      return true;
    } catch (e) {
      note(`! ${name} : ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };

  let listed: ReturnType<AIProvider["parseModels"]>;
  try {
    const r = await fetch(p.modelsUrl(key), { headers: p.buildHeaders(key), signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).replace(/\s+/g, " ").slice(0, 200)}`);
    listed = p.parseModels(await r.json()).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  } catch (e) {
    note(`! liste des modèles : ${e instanceof Error ? e.message : String(e)}`);
    return out;
  }
  const missing = p.fallbackModels.filter((m) => !listed.some((l) => l.id === m.id)).map((m) => m.id);
  const model = p.id === zaiProvider.id ? p.fallbackModels[0].id : defaultModel(p, listed); // Z.ai : le modèle gratuit
  note(`${listed.length} modèles, choisi d'office : ${model}${missing.length ? ` ; connus de l'app mais absents : ${missing.join(", ")}` : ""}`);

  const fuel = BENCH_CASES[0];
  const live = benchContext(fuel);
  const radio: AIMessage[] = [
    { role: "system", content: radioSystemPrompt("fr") },
    { role: "user", content: voiceUserMessage({ question: fuel.ask.fr, contextText: live, lang: "fr", radio: true }) },
  ];
  const radioOk = await step("question radio", () => send(p, model, key, radio, 160, false), (a) => judge(fuel, "fr", a.text, live));
  if (!radioOk && /HTTP 40[13]/.test(out[out.length - 1])) return out; // clé refusée
  // Les autres modèles connus : une analyse rapide chacun, pour savoir lequel proposer.
  const others = p.fallbackModels.map((m) => m.id).filter((id) => id !== model && listed.some((l) => l.id === id)).slice(0, 2);
  for (const id of [model, ...others]) {
    await sleep(pauseOf(p));
    await step(`analyse rapide, ${id}`, () => send(p, id, key, analysis(p, "quick"), POST_RACE_MAX_TOKENS.quick, true));
  }
  await sleep(pauseOf(p));
  await step(`analyse complète, ${model}`, () => send(p, model, key, analysis(p, "full"), POST_RACE_MAX_TOKENS.full, true));
  return out;
}

export async function benchFree(only: string[] = []): Promise<number> {
  const targets = only.length ? TARGETS.filter((p) => only.includes(p.id)) : TARGETS;
  if (!targets.length) {
    console.error(`Fournisseurs : ${TARGETS.map((p) => p.id).join(", ")}`);
    return 2;
  }
  const keys = await readKeys(targets);
  const run = targets.filter((p) => !p.needsKey || keys.get(p.id));
  const size = analysis(targets[0], "full").reduce((n, m) => n + m.content.length, 0);
  console.log(`\nAnalyse complète : ${size} caractères envoyés. Services essayés ensemble, 5 minutes au plus en général.\n`);
  const results = await Promise.all(run.map(async (p) => ({ p, lines: await tryProvider(p, keys.get(p.id) ?? "") })));
  console.log("\n===== RÉSULTAT =====");
  for (const { p, lines } of results) console.log(`\n${p.name}\n${lines.map((l) => `  ${l}`).join("\n")}`);
  const skipped = targets.filter((p) => !run.includes(p)).map((p) => p.name);
  if (skipped.length) console.log(`\nPas essayés (sans clé) : ${skipped.join(", ")}`);
  console.log("\n===== FIN =====");
  return 0;
}
