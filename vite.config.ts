import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import fs from "node:fs";

const host = process.env.TAURI_DEV_HOST;

const versionJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "version.json"), "utf-8")
);

export default defineConfig(async () => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },

  define: {
    __APP_VERSION__: JSON.stringify(versionJson.version),
  },

  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host
      ? { protocol: "ws", host, port: 1421 }
      : undefined,
    watch: {
      // `maquettes/` : essais hors dépôt (dont des profils Chrome temporaires aux
      // fichiers verrouillés, qui font planter la surveillance avec EBUSY).
      // `*-chrome-*` : profils Chrome temporaires créés à la racine par des outils de capture.
      // `docs/` : analyses écrites par d'autres outils (fichiers temporaires verrouillés, EBUSY).
      // `.*.tmpdir` / `.*.tmp` : écritures atomiques d'éditeurs (journal, notes)
      // qui laissent des fichiers verrouillés et font planter la surveillance (EBUSY).
      // `*.md` : aucun Markdown n'est importé par l'app.
      ignored: [
        "**/src-tauri/**",
        "**/maquettes/**",
        "**/*-chrome-*/**",
        "**/docs/**",
        "**/.*.tmpdir/**",
        "**/.*.tmp",
        "**/*.md",
      ],
    },
  },

  envPrefix: ["VITE_", "TAURI_ENV_*"],
}));
