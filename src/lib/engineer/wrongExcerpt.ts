import { appLog, isTauri } from "@/lib/api";
import { excerptBuffer } from "@/lib/replay/excerpt";
import { radioLog } from "./radioFeedback";

/** Écrit l'extrait autour d'une phrase jugée fausse ; chemin du fichier, ou null. */
export async function keepWrongExcerpt(wrong: { at: number; key: string; text: string }): Promise<string | null> {
  if (!isTauri()) return null;
  const said = radioLog.entries.map((e) => ({ at: e.at, key: e.key, text: e.text }));
  const i = said.findIndex((e) => e.at === wrong.at && e.key === wrong.key);
  const lines = i >= 0 ? said.map((e, k) => (k === i ? { ...e, wrong: true } : e)) : [...said, { ...wrong, wrong: true }];
  const content = excerptBuffer.export(lines, wrong.at);
  if (!content) return null;
  try {
    return await appLog.saveExcerpt(content);
  } catch (e) {
    void appLog.write("warn", "radio", `extrait non gardé : ${String(e)}`).catch(() => {});
    return null;
  }
}
