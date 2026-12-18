// Bêta de relecture à dix langues (D-85) : russe, polonais et néerlandais ouverts dans l'app et
// dans l'installateur. La version publiée (`tauri:build`) garde ses sept langues.
// Numéro : celui de `version.json`, à changer avant et à remettre après.
import { spawnSync } from "node:child_process";

const r = spawnSync("npx tauri build --config src-tauri/tauri.langs.conf.json", {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, VITE_ALL_LANGS: "1" },
});
process.exit(r.status ?? 1);
