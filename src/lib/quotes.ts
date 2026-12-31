/** Guillemets de la langue de l'app autour d'une phrase du pilote. */
const QUOTES: Record<string, [string, string]> = {
  fr: ["« ", " »"],
  es: ["«", "»"],
  it: ["«", "»"],
  ru: ["«", "»"],
  de: ["„", "“"],
  pl: ["„", "”"],
  en: ["“", "”"],
  nl: ["“", "”"],
  pt: ["“", "”"],
  "pt-PT": ["«", "»"],
};

export function quoted(text: string, lang: string): string {
  const [open, close] = QUOTES[lang] ?? QUOTES[lang.slice(0, 2)] ?? QUOTES.en;
  return `${open}${text}${close}`;
}
