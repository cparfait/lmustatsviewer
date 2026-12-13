/**
 * Suite « erreurs JS globales » : bornage des lignes envoyées au journal
 * (`errorThrottle.ts`) — longueur, une fois par minute par message, comptage des
 * répétitions tues, plafond global, pile courte.
 */

import { section, eq, ok } from "../assert";
import { clip, createErrorThrottle, shortStack } from "@/lib/errorThrottle";

export function run(): void {
  section("frontGuard — bornage des erreurs JS");

  let t = 0;
  const now = () => t;

  // Longueur : 400 caractères au plus, pile comprise.
  const th = createErrorThrottle({ now });
  const long = th.take("x".repeat(1000), "Error: x\n    at a (app.js:1:2)\n    at b (app.js:3:4)");
  ok(long !== null && long.length <= 400, "ligne bornée à 400 caractères");
  eq(clip("abc", 10), "abc", "texte court intact");
  eq(clip("a\n  b", 10), "a b", "blancs réduits");
  eq(clip("abcdef", 4), "abc…", "coupe avec points de suspension");

  // Répétitions : une ligne par minute, les suivantes comptées.
  t = 0;
  const r = createErrorThrottle({ now });
  ok(r.take("boom") === "boom", "première occurrence écrite");
  t = 1_000;
  eq(r.take("boom"), null, "répétition < 1 min tue");
  t = 30_000;
  eq(r.take("boom"), null, "répétition < 1 min tue (2)");
  ok(r.take("autre") !== null, "un autre message passe");
  t = 61_000;
  eq(r.take("boom"), "boom (+2 répétitions tues)", "répétitions annoncées après 1 min");
  t = 62_000;
  eq(r.take("boom"), null, "nouvelle fenêtre d'une minute");
  t = 130_000;
  eq(r.take("boom"), "boom (+1 répétition tue)", "singulier");

  // Plafond global par minute.
  t = 0;
  const cap = createErrorThrottle({ now, maxPerWindow: 3 });
  const out = [1, 2, 3, 4, 5].map((i) => cap.take(`m${i}`));
  eq(out.filter((x) => x !== null).length, 3, "3 lignes au plus par minute");
  t = 60_000;
  ok(cap.take("m6") !== null, "le plafond se rouvre après 1 min");

  // Mémoire bornée.
  t = 0;
  const mem = createErrorThrottle({ now, maxKeys: 2, maxPerWindow: 100 });
  mem.take("a");
  mem.take("b");
  mem.take("c");
  ok(mem.take("a") !== null, "message oublié (le plus ancien) réécrit");

  // Pile courte.
  const st = shortStack("TypeError: x is undefined\n    at f (http://tauri.localhost/a.js:1:10)\n    at g (a.js:2:3)\n    at h (a.js:3:3)\n    at i (a.js:4:3)\n    at j (a.js:5:3)");
  ok(!st.includes("TypeError"), "pile sans la ligne du message");
  eq(st.split(" ← ").length, 4, "4 lignes de pile au plus");
  eq(shortStack(undefined), "", "pas de pile");
}
