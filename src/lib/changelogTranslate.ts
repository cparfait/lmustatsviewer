/** « Traduire » une version du journal, pour les langues qui n'y ont pas de texte. */
import { normalizeItem, pickLang, type ChangelogEntry } from "@/lib/changelog";

/** Langues de l'app sans texte dans le journal (elles lisent l'anglais) : « Traduire » toujours proposé. */
const NO_TEXT = new Set(["nl", "pl", "ru"]);

export const readsEnglishLog = (lang: string): boolean => NO_TEXT.has(lang.slice(0, 2));

/** Ouvre Google Traduction, dans le navigateur, avec le texte anglais des versions données. */
export async function translateEntries(entries: readonly ChangelogEntry[], targetLang: string): Promise<void> {
  const text = entries
    .flatMap((e) => e.sections.flatMap((s) => s.items.map((it) => pickLang(normalizeItem(it).text, "en"))))
    .join("\n");
  if (!text.trim()) return;
  const url = `https://translate.google.com/?sl=en&tl=${targetLang.slice(0, 2)}&text=${encodeURIComponent(text)}&op=translate`;
  // `window.open` est bloqué dans la webview Tauri → on passe par le plugin opener.
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } catch {
    window.open(url, "_blank");
  }
}
