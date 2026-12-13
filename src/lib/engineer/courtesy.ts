/**
 * Politesses du pilote (module pur) : « merci chef », « super, merci beaucoup »,
 * « tu m'entends bien ? ».
 *
 * Avant, `thanks` et le test radio étaient des listes de phrases exactes : « merci
 * pour l'info » ou « tu m'entends bien ? » partaient à l'IA ou en « pas compris ».
 * Ici, on retire **en tête et en queue** les mots d'adresse et de politesse (chef,
 * l'ami, pour l'info, beaucoup, ok, super…) ; ce qui reste doit être le mot de
 * remerciement (ou la question radio) lui-même. Une vraie question reste une
 * question : « merci, et l'écart ? » garde « et l'écart » après le merci.
 *
 * Le texte est déjà normalisé (`router.normalize` : minuscules, sans accents,
 * apostrophes et ponctuation → espaces).
 */

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

interface Lexicon {
  /** Mots d'adresse et de politesse retirés aux deux bouts (plusieurs mots possibles). */
  filler: string[];
  /** Le remerciement lui-même, une fois les politesses retirées. */
  thanks: string[];
  /** Le test radio lui-même (« tu m'entends »). */
  radio: string[];
}

const LEX: Record<string, Lexicon> = {
  fr: {
    filler: [
      "chef", "mec", "l ami", "mon ami", "ami", "mon pote", "pote", "vieux", "coach", "patron", "les gars", "l equipe",
      "pour l info", "pour l information", "pour les infos", "pour ca", "pour tout", "pour le point",
      "beaucoup", "bien", "mille fois", "infiniment", "vraiment", "encore", "a toi", "tout plein",
      "ok", "okay", "d accord", "super", "parfait", "top", "nickel", "cool", "genial", "impeccable", "bon", "ben", "bah",
      "alors", "ah", "oh", "recu", "bien recu", "compris", "c est note", "ca marche",
      "c est bon", "c est tout", "c est gentil", "allo",
    ],
    thanks: ["merci", "mille mercis", "mille merci", "grand merci", "je te remercie", "thanks"],
    radio: [
      "tu m entends", "est ce que tu m entends", "tu me recois", "est ce que tu me recois", "tu me captes",
      "test radio", "essai radio", "radio check", "la radio marche", "la radio fonctionne", "ca passe la radio",
      "tu es la", "t es la", "tu m ecoutes",
    ],
  },
  en: {
    filler: [
      "mate", "man", "buddy", "boss", "chief", "pal", "guys", "team", "mister", "dude", "bro",
      "for the info", "for the information", "for that", "for the update", "for everything", "for the heads up",
      "very much", "so much", "a lot", "a bunch", "again", "really",
      "ok", "okay", "great", "perfect", "cool", "nice", "awesome", "brilliant", "lovely", "good", "well",
      "copy", "copy that", "got it", "roger", "understood", "all good", "that s all", "that s it", "hello",
    ],
    thanks: ["thanks", "thank you", "cheers", "thx", "many thanks", "thanks a lot", "thank you very much"],
    radio: [
      "can you hear me", "do you hear me", "do you copy", "you hear me", "do you read me", "can you read me",
      "radio check", "radio test", "is the radio working", "are you there", "you there",
    ],
  },
  es: {
    filler: [
      "jefe", "tio", "amigo", "crack", "hombre", "colega", "equipo", "chicos",
      "por la info", "por la informacion", "por eso", "por todo", "por el aviso",
      "mucho", "muchas", "muchisimas", "de verdad", "otra vez",
      "vale", "ok", "perfecto", "genial", "super", "bien", "muy bien", "de acuerdo", "entendido", "recibido",
      "eso es todo", "hola",
    ],
    thanks: ["gracias", "mil gracias", "te lo agradezco"],
    radio: [
      "me oyes", "me escuchas", "me recibes", "me oyes bien", "prueba de radio", "radio check",
      "funciona la radio", "estas ahi",
    ],
  },
  de: {
    filler: [
      "chef", "kumpel", "mann", "alter", "jungs", "team", "leute",
      "fur die info", "fur die information", "dafur", "fur alles", "fur den hinweis",
      "sehr", "vielmals", "nochmal", "wirklich",
      "ok", "okay", "super", "perfekt", "gut", "sehr gut", "alles klar", "verstanden", "top", "prima", "klasse", "toll",
      "das wars", "das war s", "hallo",
    ],
    thanks: ["danke", "dankeschon", "danke schon", "vielen dank", "besten dank", "herzlichen dank", "merci"],
    radio: [
      "horst du mich", "hoerst du mich", "kannst du mich horen", "kannst du mich hoeren", "empfangst du mich",
      "funktest", "radio check", "funktioniert der funk", "bist du da",
    ],
  },
  it: {
    filler: [
      "capo", "amico", "ragazzi", "squadra", "bello",
      "per l info", "per l informazione", "per questo", "per tutto", "per l avviso",
      "mille", "tante", "tanto", "davvero", "ancora",
      "ok", "perfetto", "ottimo", "bene", "molto bene", "super", "va bene", "ricevuto", "capito", "e tutto", "ciao",
    ],
    thanks: ["grazie", "grazie mille", "molte grazie", "ti ringrazio"],
    radio: [
      "mi senti", "mi ricevi", "mi senti bene", "mi ascolti", "prova radio", "radio check",
      "funziona la radio", "ci sei",
    ],
  },
  pt: {
    filler: [
      "chefe", "cara", "mano", "amigo", "parceiro", "equipe", "pessoal", "malta",
      "pela info", "pela informacao", "por isso", "por tudo", "pelo aviso",
      "muito", "muitissimo", "mesmo", "de novo", "demais",
      "ok", "beleza", "perfeito", "otimo", "legal", "show", "entendido", "recebido", "certo", "fixe", "bom",
      "e so isso", "ola", "ai",
    ],
    thanks: ["obrigado", "obrigada", "valeu", "brigado", "muito obrigado", "muito obrigada", "agradeco"],
    radio: [
      "esta me ouvindo", "ta me ouvindo", "voce me ouve", "me ouve", "me ouves", "ouves me", "estas a ouvir me",
      "teste de radio", "radio check", "o radio funciona", "esta ai", "estas ai",
    ],
  },
};

/** Retire les politesses aux deux bouts ; le cœur de la phrase (peut être vide). */
function core(norm: string, lex: Lexicon): string {
  // Les plus longues d'abord : « bien recu » avant « bien ».
  const fillers = [...lex.filler].sort((a, b) => b.split(" ").length - a.split(" ").length);
  let w = norm.split(" ").filter(Boolean);
  for (let guard = 0; guard < 24 && w.length; guard++) {
    let cut = false;
    for (const f of fillers) {
      const fw = f.split(" ");
      if (fw.length > w.length) continue;
      if (fw.every((x, i) => w[i] === x)) {
        w = w.slice(fw.length);
        cut = true;
        break;
      }
      if (fw.every((x, i) => w[w.length - fw.length + i] === x)) {
        w = w.slice(0, w.length - fw.length);
        cut = true;
        break;
      }
    }
    if (!cut) break;
  }
  return w.join(" ");
}

/** Le cœur est-il une suite de formules de la liste (« merci merci », « thanks thank you ») ? */
function onlyOf(rest: string, list: string[]): boolean {
  if (!rest) return false;
  const sorted = [...list].sort((a, b) => b.length - a.length);
  let s = ` ${rest} `;
  for (let guard = 0; guard < 6 && s.trim(); guard++) {
    const hit = sorted.find((x) => s.startsWith(` ${x} `));
    if (!hit) return false;
    s = s.slice(hit.length + 1);
  }
  return !s.trim();
}

/** « Merci chef », « merci pour l'info », « super, merci beaucoup » : simple remerciement. */
export function isThanks(norm: string, lang: string): boolean {
  const lex = LEX[lng(lang)] ?? LEX.en;
  return onlyOf(core(norm, lex), lex.thanks);
}

/** « Tu m'entends bien ? », « radio check, chef » : test radio. */
export function isRadioCheck(norm: string, lang: string): boolean {
  const lex = LEX[lng(lang)] ?? LEX.en;
  return onlyOf(core(norm, lex), lex.radio);
}
