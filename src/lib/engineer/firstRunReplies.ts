import { latinRx, latinize } from "@/lib/latinize";
import { normalize } from "@/lib/engineer/router";
import { isRadioCheck, isThanks } from "@/lib/engineer/courtesy";

type BasicReply = "testGreeting" | "testIdentity" | "testCapabilities" | "testRadio" | "testThanks";
export type FirstRunReply = BasicReply | "testNeedsAi";

// Les correspondances portent sur la phrase entière pour laisser le routeur
// traiter une question de course, même quand elle commence par « salut ».
const aliases: Record<string, Record<BasicReply, RegExp>> = {
  fr: {
    testGreeting: /^(bonjour|bonsoir|coucou|salut|hello)$/,
    testIdentity: /^(qui (es|est) tu|tu es qui|t es qui|comment tu t appelles|quel est ton nom)$/,
    testCapabilities: new RegExp(`^(?:${[
      "que (peux|sais) tu faire",
      "qu est ce que tu (peux|sais) faire",
      "tu (peux|sais) faire quoi",
      "tu sers a quoi",
      "a quoi (tu sers|sers tu|est ce que tu sers|tu peux servir|peux tu servir)",
      "quel est ton role|c est quoi ton role|ton role c est quoi",
      "comment (peux tu|tu peux) m aider|tu peux m aider a quoi",
      "qu est ce que je peux te demander",
    ].join("|")})$`),
    testRadio: /^(tu m entends|est ce que tu m entends|test radio|radio check)$/,
    testThanks: /^(merci|merci beaucoup)$/,
  },
  en: {
    testGreeting: /^(hello|hi|hey|good morning|good evening)$/,
    testIdentity: /^(who are you|what s your name|what is your name)$/,
    testCapabilities: /^(what can you do|what are you for|what is your role|what s your role|how can you help( me)?|what can i ask you)$/,
    testRadio: /^(can you hear me|do you hear me|radio check)$/,
    testThanks: /^(thanks|thank you|thanks a lot)$/,
  },
  es: {
    testGreeting: /^(hola|buenas|buenos dias|buenas tardes|buenas noches)$/,
    testIdentity: /^(quien eres|como te llamas|cual es tu nombre)$/,
    testCapabilities: /^(que puedes hacer|que sabes hacer|para que sirves|cual es tu funcion|que te puedo preguntar|en que puedes ayudarme)$/,
    testRadio: /^(me oyes|me escuchas|prueba de radio|radio check)$/,
    testThanks: /^(gracias|muchas gracias)$/,
  },
  de: {
    testGreeting: /^(hallo|hi|hey|guten tag|guten morgen|guten abend)$/,
    testIdentity: /^(wer bist du|wie heisst du|was ist dein name)$/,
    testCapabilities: /^(was kannst du|was kannst du tun|wozu bist du da|was ist deine aufgabe|wie kannst du mir helfen|was kann ich dich fragen)$/,
    testRadio: /^(horst du mich|kannst du mich horen|funktest|radio check)$/,
    testThanks: /^(danke|vielen dank|danke schon)$/,
  },
  it: {
    testGreeting: /^(ciao|salve|buongiorno|buonasera)$/,
    testIdentity: /^(chi sei|come ti chiami|qual e il tuo nome)$/,
    testCapabilities: /^(che cosa puoi fare|cosa puoi fare|a cosa servi|qual e il tuo ruolo|come puoi aiutarmi|che cosa posso chiederti|cosa sai fare)$/,
    testRadio: /^(mi senti|mi ricevi|prova radio|radio check)$/,
    testThanks: /^(grazie|grazie mille|molte grazie)$/,
  },
  pt: {
    testGreeting: /^(ola|oi|e ai|bom dia|boa tarde|boa noite)$/,
    testIdentity: /^(quem e voce|quem (e|es) tu|qual (e )?(o )?seu nome|como (voce )?se chama|como te chamas)$/,
    testCapabilities: /^(o que (voce )?(pode|sabe) fazer|pra que (voce )?serve|para que (voce )?serve|qual (e )?(o )?seu papel|como (voce )?pode me ajudar|o que (eu )?posso te perguntar|o que (eu )?posso perguntar)$/,
    testRadio: /^(esta me ouvindo|ta me ouvindo|voce me ouve|me ouve|teste de radio|radio check)$/,
    testThanks: /^(obrigado|obrigada|muito obrigado|muito obrigada|valeu|valeu mesmo)$/,
  },
  ru: {
    testGreeting: latinRx("^(привет|приветствую|здравствуй|здравствуйте|добрый день|доброе утро|добрый вечер|здорово|хай|салют|алло)$"),
    testIdentity: latinRx("^((а )?ты кто( такой| такая)?|(а )?кто ты( такой| такая)?|как тебя зовут|как твое имя|как тебя звать|твое имя|представься)$"),
    testCapabilities: latinRx(
      "^(что (ты )?(умеешь|можешь)( делать)?|(а )?что ты (умеешь|можешь)( делать)?|чем (ты )?(можешь|умеешь) (мне )?помочь|как ты (можешь |мне )*(помочь|поможешь)|для чего ты( нужен| нужна)?|зачем ты( нужен| нужна)?|какая у тебя (роль|задача)|что (я )?(могу|можно) (у )?тебя спросить|о чем (я )?(могу|можно) (тебя )?спросить)$",
    ),
    testRadio: latinRx("^((ты )?меня слышишь|(ты )?слышишь меня|как слышно|меня слышно|проверка (связи|радио)|radio check)$"),
    testThanks: latinRx("^(спасибо|большое спасибо|спасибо большое|благодарю)$"),
  },
  pl: {
    testGreeting: /^(czesc|hej|hejka|siema|witaj|witam|dzien dobry|dobry wieczor|halo|elo)$/,
    testIdentity: /^((a )?kim (ty )?jestes|(a )?kto ty jestes|jak (sie nazywasz|masz na imie|ci na imie)|jakie jest twoje imie|przedstaw sie)$/,
    testCapabilities:
      /^(co (ty )?(potrafisz|umiesz|mozesz)( (z)?robic)?|(a )?co ty (potrafisz|umiesz|mozesz)( (z)?robic)?|do czego (sluzysz|jestes)|po co (ty )?jestes|jaka jest twoja rola|jak (mozesz|mi mozesz|mozesz mi) pomoc( mi)?|w czym (mozesz|mi mozesz|mozesz mi) pomoc( mi)?|o co (moge|mozna) (cie )?(za)?pytac)$/,
    testRadio: /^((czy )?mnie slyszysz|slyszysz mnie|(czy )?mnie slychac|jak mnie slychac|(test|proba) radia|radio check)$/,
    testThanks: /^(dzieki|dziekuje|dziekuje bardzo|bardzo dziekuje|wielkie dzieki)$/,
  },
  nl: {
    testGreeting: /^(hallo|hoi|hey|he|hi|hello|dag|goeiedag|goedendag|goedemorgen|goeiemorgen|goedemiddag|goeiemiddag|goedenavond|goeienavond|goeie)$/,
    testIdentity: /^(wie ben (je|jij)|wie zijt ge|hoe heet (je|jij)|wat is (je|jouw) naam|stel (je|jezelf)( eens)? voor)$/,
    testCapabilities:
      /^(wat (kun|kan) (je|jij)( allemaal)?( voor (me|mij))?( doen)?|wat doe (je|jij)( allemaal| precies)?|waar(voor| ?toe) dien (je|jij)|waar ben (je|jij) voor|wat is (je|jouw) (rol|taak|functie)|hoe (kun|kan) (je|jij) (me|mij) helpen|waar(mee)? (kun|kan) (je|jij) (me|mij) (mee )?helpen|wat (kan|mag) ik (je|jou|aan je) (allemaal )?vragen)$/,
    testRadio: /^(hoor je (me|mij)|(kun|kan) je (me|mij) horen|radio ?test|radio ?check|test radio)$/,
    testThanks: /^(bedankt|dank je|dank je wel|dankjewel|dank u wel|hartelijk dank|heel erg bedankt)$/,
  },
};

export function firstRunReply(question: string, lang: string): BasicReply | undefined {
  const patterns = aliases[lang.slice(0, 2).toLowerCase()] ?? aliases.en;
  const heard = normalize(latinize(question.replace(/[¿¡]/g, "")), lang);
  const exact = (Object.keys(patterns) as BasicReply[]).find((key) => patterns[key].test(heard));
  if (exact) return exact;
  // « Merci chef », « tu m'entends bien ? » : politesses autour du mot (`courtesy.ts`).
  if (isThanks(heard, lang)) return "testThanks";
  if (isRadioCheck(heard, lang)) return "testRadio";
  return undefined;
}
