import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // Dossiers ignorés (build front, backend Rust, dépendances, service communautaire
  // — projet Node à part, vérifié par son propre `npm run typecheck`).
  { ignores: ["dist", "src-tauri", "node_modules", "community", ".coach-tests.*"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
      // `any` toléré mais signalé (à résorber progressivement).
      "@typescript-eslint/no-explicit-any": "warn",
      // Autorise les variables/args préfixés par `_` (inutilisés volontaires).
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);
