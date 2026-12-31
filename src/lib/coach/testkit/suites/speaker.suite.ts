/** Derek ou Nina : l'ingénieur s'accorde quand il parle de lui, jamais quand il parle au pilote (D-133). */
import de from "@/i18n/de";
import en from "@/i18n/en";
import es from "@/i18n/es";
import fr from "@/i18n/fr";
import it from "@/i18n/it";
import nl from "@/i18n/nl";
import pl from "@/i18n/pl";
import ptPT from "@/i18n/pt-PT";
import pt from "@/i18n/pt";
import ru from "@/i18n/ru";
import { banterMessages, keepDecent } from "@/lib/engineer/banter";
import { splitVariants } from "@/lib/engineer/variants";
import { feminine, feminineAround, speakerBrief, womanSpeaks } from "@/lib/speaker";
import { initVoicePersona } from "@/lib/voicePersona";
import { eq, ok, section } from "../assert";

type Dict = { live: Record<string, unknown>; coach: Record<string, unknown>; onboardingVoice: Record<string, unknown> };
const spoken = (d: unknown) => {
  const { live, coach, onboardingVoice } = d as Dict;
  // `q1`… : questions du pilote, à la première personne aussi.
  return Object.entries({ ...live, ...coach, ...onboardingVoice }).filter((e): e is [string, string] => typeof e[1] === "string" && !/^q\d/.test(e[0]));
};

export function run(): void {
  section("Derek ou Nina : accord de l'ingénieur");
  for (const [lang, from, to] of [
    ["fr", "Désolé, j'ai pas compris.", "Désolée, j'ai pas compris."],
    ["fr", "Du calme Cris, je suis ton ingénieur", "Du calme Cris, je suis ton ingénieure"],
    ["fr", "Un con, moi ? Je bosse pour toi.", "Une conne, moi ? Je bosse pour toi."],
    ["fr", "Désolée, prêt à partir", "Désolée, prêt à partir"],
    ["es", "Soy tu ingeniero", "Soy tu ingeniera"],
    ["it", "Sono il tuo ingegnere", "Sono la tua ingegnera"],
    ["de", "Ich bin dein Renningenieur", "Ich bin deine Renningenieurin"],
    ["pt-PT", "Sou o teu engenheiro", "Sou a tua engenheira"],
    ["ru", "Понял, молчу", "Поняла, молчу"],
    ["ru", "заезжай, когда будешь готов", "заезжай, когда будешь готов"],
    ["pl", "Nie zrozumiałem", "Nie zrozumiałam"],
    ["pl", "bądź gotowy do restartu", "bądź gotowy do restartu"],
    ["pl", "Zostawiłbym go", "Zostawiłabym go"],
    ["pl", "Jestem twoim inżynierem wyścigowym", "Jestem twoją inżynierką wyścigową"],
    ["it", "Non sono riuscito a caricare il setup 2", "Non sono riuscita a caricare il setup 2"],
    ["pt-PT", "Entendido, estou sempre atento", "Entendido, estou sempre atenta"],
    ["pt-PT", "Motor quente, fica atento", "Motor quente, fica atento"],
    ["en", "I'm your engineer", "I'm your engineer"],
  ] as const) eq(feminine(from, lang), to, `${lang} : ${from}`);

  // Une phrase ajoutée au masculin sans son pendant dans `speaker.ts` se voit ici.
  const masculine: [string, unknown, RegExp][] = [
    ["fr", fr, /(?<!\p{L})(désolé|je suis (sûr|certain|désolé|ton ingénieur)|je me suis \p{L}+é)(?!\p{L})/iu],
    ["es", es, /estoy (seguro|listo)|soy tu ingeniero(?!\p{L})/iu],
    ["it", it, /sono (sicuro|pronto|stato|riuscito|il tuo ingegnere)(?!\p{L})/iu],
    ["de", de, /ich bin dein /iu],
    ["pt", pt, /sou (o )?(seu|teu) engenheiro|(?<!\p{L})obrigado(?!\p{L})/iu],
    ["pt-PT", ptPT, /estou (sempre )?atento(?!\p{L})|sou (o )?(seu|teu) engenheiro|(?<!\p{L})obrigado(?!\p{L})/iu],
    ["ru", ru, /(?<!\p{L})я (бы |не |бы ничего не )?\p{L}{2,}л(?!\p{L})|(?<!\p{L})(понял|записал|запомнил)(?!\p{L})/iu],
    ["pl", pl, /(?<!\p{L})(?!ogółem|pedałem)\p{L}+ł(em|bym)(?!\p{L})|twoim inżynierem|inżynierką wyścigowym/iu],
  ];
  for (const [lang, dict, rx] of masculine)
    eq(spoken(dict).filter(([, v]) => rx.test(feminine(v, lang))).map(([k]) => k), [], `${lang} : plus rien au masculin dans la bouche de Nina`);
  for (const [lang, dict] of [["en", en], ["nl", nl]] as const) ok(spoken(dict).every(([, v]) => feminine(v, lang) === v), `${lang} : rien à accorder`);

  section("Répliques toutes prêtes : 12 par langue, toutes dicibles");
  for (const [lang, dict] of [["fr", fr], ["en", en], ["es", es], ["de", de], ["it", it], ["pt", pt], ["pt-PT", ptPT], ["ru", ru], ["pl", pl], ["nl", nl]] as const) {
    const lines = splitVariants((dict as unknown as Dict).coach.insultBackReplies as string);
    const idioms = splitVariants((dict as unknown as Dict).coach.insultBackIdioms as string);
    const [facts, names] = ["insultBackFacts", "insultBackNames"].map((k) => splitVariants((dict as unknown as Dict).coach[k] as string));
    eq(facts.map((l) => l.split("#").length - 1), [2, 1, 1, 0], `${lang} : phrases de course complètes`);
    ok(names.length >= 8 && [...facts, ...names].every((l) => keepDecent(l, lang) === l), `${lang} : gros mots dicibles`);
    ok(idioms.length >= 20 && idioms.every((l) => keepDecent(l, lang) === l), `${lang} : expressions dicibles`);
    eq([lines.length, lines.filter((l) => keepDecent(l, lang) !== l).length], [12, 0], `${lang} : le filtre n'en retire aucune`);
  }

  eq(feminineAround("Понял. Записал: здесь я понял торможение", "ru", ["здесь я понял торможение"]), "Поняла. Записала: здесь я понял торможение", "mots du pilote gardés tels quels");
  eq(feminineAround("Désolé Zoé, rien à dire", "fr", ["Zoé", 3, undefined]), "Désolée Zoé, rien à dire", "nom inséré : le reste s'accorde");
  initVoicePersona("nina");
  ok(["ru", "pl"].every((l) => /avoid gendered forms/.test(speakerBrief(l))), "russe et polonais : la consigne ne contredit plus le prompt");
  ok(womanSpeaks("fr") && /Nina, a woman/.test(speakerBrief("fr")), "Nina : l'IA le sait");
  initVoicePersona("derek");
  ok(!womanSpeaks("fr") && speakerBrief("fr") === "", "Derek : prompts inchangés");
  const who = (woman: boolean) => banterMessages({ name: "Alex", woman, language: "French", said: "ta gueule", line: "Tu fais pitié", swear: "", examples: [], past: [] })[0].content;
  ok(who(true).includes("on the radio: a woman") && who(false).includes("on the radio: a man"), "répartie : homme ou femme");
}
