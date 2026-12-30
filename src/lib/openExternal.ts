/** Ouvre un lien dans le navigateur du système (dans un nouvel onglet hors de l'app). */
export function openExternal(url: string): void {
  void import("@tauri-apps/plugin-opener")
    .then(({ openUrl }) => openUrl(url))
    .catch(() => window.open(url, "_blank"));
}
