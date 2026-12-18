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
      // Seulement ce qui compose la page : `src`, `public` et les fichiers de la racine
      // (index.html, version.json, configurations). Tout autre dossier du dépôt est ignoré,
      // y compris ceux à venir : la surveillance ouvre chaque fichier un par un, et les voix
      // (près de 80 000 fichiers) laissaient la page blanche plus d'une minute au lancement.
      // Elle plantait aussi (EBUSY) sur les fichiers verrouillés d'autres outils.
      ignored: [
        (file: string) => {
          const [top, ...rest] = path.relative(__dirname, file).split(/[\\/]/);
          if (top === "" || top === "src" || top === "public") return false;
          return rest.length > 0 || !!fs.statSync(file, { throwIfNoEntry: false })?.isDirectory();
        },
        "**/.*.tmpdir/**",
        "**/.*.tmp",
        "**/*.md",
      ],
    },
  },

  envPrefix: ["VITE_", "TAURI_ENV_*"],
}));
