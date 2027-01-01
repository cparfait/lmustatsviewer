import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import { OverlayApp } from "./components/overlay/OverlayApp";
import { WidgetIndex, WidgetPage } from "./components/overlay/WidgetPage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { isTauri } from "./lib/api";
import { installGlobalErrorLogging, startHeartbeat, startMeasureCleanup } from "./lib/frontGuard";
import { i18nReady } from "./i18n";
import { startDisplayScale } from "./lib/displayScale";
import { mountWindowControls } from "./components/layout/WindowControls";
import { applyStartTheme } from "./stores/theme";
import "./index.css";

// Détecte la fenêtre courante : la fenêtre `overlay` (transparente, créée par le
// backend) charge le même bundle mais rend uniquement les overlays — sans Header,
// Footer, router ni les hooks globaux de l'app principale.
function currentWindowLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "main";
  }
}

// Erreurs JS non capturées → `app.log`, dans toutes les fenêtres de l'app, dès le
// chargement du module (avant même la fin de l'init i18n).
if (isTauri()) installGlobalErrorLogging(currentWindowLabel());
// Absent de la version publiée : seul React en version de dev remplit la mémoire.
if (import.meta.env.DEV) startMeasureCleanup();

// With i18next v26, init() is always async even with inline resources.
// We wait for the promise before the first render so t() always returns
// translated strings — never raw keys.
i18nReady.then(() => {
  const root = createRoot(document.getElementById("root")!);
  // Battement de la page principale : la sonde Rust la recharge si elle se fige.
  if (isTauri() && currentWindowLabel() === "main") startHeartbeat();
  if (!isTauri()) {
    // Hors de l'app : page servie par le serveur de widgets (VR OpenKneeboard,
    // OBS, navigateur) — un widget seul (`?w=<id>`) ou la liste des widgets.
    const w = new URLSearchParams(location.search).get("w");
    root.render(
      <StrictMode>
        <ErrorBoundary fallback={null}>{w ? <WidgetPage id={w} /> : <WidgetIndex />}</ErrorBoundary>
      </StrictMode>,
    );
  } else if (currentWindowLabel() === "overlay") {
    // Filet de sécurité : un crash de rendu ne doit pas laisser la fenêtre
    // overlay transparente et gelée pendant toute la course. Repli = rien
    // (`null`) plutôt que la carte plein écran de l'app principale.
    root.render(
      <StrictMode>
        <ErrorBoundary fallback={null}>
          <OverlayApp />
        </ErrorBoundary>
      </StrictMode>,
    );
  } else {
    applyStartTheme();
    startDisplayScale();
    mountWindowControls();
    root.render(
      <StrictMode>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </StrictMode>,
    );
  }
});
