/**
 * Suite « Routeur en russe et en polonais » : nombres déclinés, une ou plusieurs tournures
 * par intention, alertes, entités, silence, réveil, questions prises pour des ordres,
 * négations, phrases de la grammaire fermée.
 */

import { section, eq, ok } from "../assert";
import { extractEntities, normalize, parsePitCommand, route, type AnswerIntent } from "@/lib/engineer/router";
import { PIT_CMDS } from "@/lib/engineer/pitVoice";
import { parseAlarm } from "@/lib/engineer/alarm";
import { quietUntilLap, topicOf } from "@/lib/engineer/radioTopics";
import { buildGrammar, INTENTS, getPhrases, matchIntent } from "@/lib/spotterCommands";

type Cases = Partial<Record<AnswerIntent, string>>;

const RU: Cases = {
  status: "Как у нас дела?|Какая ситуация?|Дай сводку",
  ahead: "Кто впереди?|Кто передо мной?|Кто едет впереди меня?",
  behind: "Кто сзади?|Кто за мной?|Кто меня догоняет?",
  gap: "Какой отрыв?|Какое отставание?|Отрыв сзади|Сколько секунд до лидера?|Сколько до машины сзади?|Сколько до машины впереди?|А какой у меня отрыв от него?",
  closing: "Я догоняю?|Он меня догоняет?|Я его догоняю?|Он уезжает?",
  rival: "Мой соперник|С кем я борюсь?",
  position: "Какая у меня позиция?|На каком я месте?|Мы лидируем?|Какое место?",
  classLeader: "Кто лидирует?|Кто лидер?|Кто ведёт в LMP2?",
  sessionBest: "Лучший круг сессии|У кого лучший круг?|Кто самый быстрый?",
  pace: "Мой последний круг|Мой темп|Какое у меня время круга?|Лучший круг",
  stopsDone: "Сколько пит-стопов я сделал?|Сколько раз я заезжал в боксы?|Сколько остановок уже было?",
  stops: "Сколько пит-стопов осталось?|Сколько ещё остановок?",
  pitWindow: "Когда мне заезжать?|Когда пит-стоп?|На каком круге заезжать?|Скажи, когда мне заезжать|Окно пит-стопа",
  pit: "Где я выеду?|Если я заеду сейчас?|Если заехать сейчас, где окажусь?",
  fuel: "Сколько топлива осталось?|Хватит ли топлива до конца?|На сколько кругов хватит топлива?|Топлива хватит до финиша?|Какой у меня расход?|Сколько у меня бензина?",
  tyreTemp: "Температура шин|Шины прогрелись?|Шины холодные?",
  tyres: "Как мои шины?|Износ шин|Что с шинами?|Какой износ шин?",
  forecast: "Будет дождь?|Какой прогноз?|Когда пойдёт дождь?|Скоро дождь?",
  weather: "Какая погода?|Идёт дождь?|Температура трассы",
  traffic: "Что по трафику?|Круговые впереди?",
  coachLess: "Меньше подсказок|Дай мне просто ехать",
  coachMore: "Больше подсказок|Подсказывай чаще",
  spotterOff: "Выключи споттера|Отключи споттер",
  spotterOn: "Включи споттера|Верни споттера",
  spotterStart: "Споттер только на старте",
  thanks: "Спасибо|Большое спасибо|Это всё",
  damage: "Есть повреждения?|Что с машиной?|Какие у меня повреждения?",
  lapsDone: "Сколько кругов я проехал?|Какой сейчас круг?|На каком мы круге?",
  remaining: "Сколько кругов осталось?|Сколько времени до конца?|Когда финиш?|Сколько ещё кругов?|Слушай, а сколько кругов осталось до финиша?",
  battery: "Сколько энергии осталось?|Заряд батареи|Виртуальная энергия|На сколько кругов хватит энергии?",
  brakeBias: "Какой баланс тормозов?|Баланс тормозов",
  brakeTemp: "Температура тормозов|Тормоза перегреваются?",
  brakeWear: "Мои колодки|Износ колодок|Как тормоза?",
  rivalStops: "Когда лидер заедет?|Сколько пит-стопов у лидера?|Лидер уже заезжал?",
  tyreChange: "Какие шины ставить?|Дождевые или слики?|Менять шины?|Надо ли менять шины?",
  stayOut: "Я остаюсь на трассе|Не заезжаю|Мы не заезжаем",
  watchCancel: "Отмени оповещения|Отмени все предупреждения",
  ackBox: "Принято|Понял",
  yes: "Да|Подтверждаю|Да, давай",
  no: "Нет|Не надо|Отмена",
  radioBattle: "Боремся|Я в борьбе",
  radioHome: "Везём машину домой|Просто доедем",
  radioEssential: "Только главное|Говори меньше",
  radioQuiet: "Радиомолчание|Не говори со мной|Молчи до десятого круга|Не говори про погоду",
  radioNormal: "Можно говорить|Можешь снова говорить",
  lapPrefEvery: "Времена кругов каждый круг|Каждый круг",
  lapPrefBest: "Только мои лучшие круги|Только лучшие",
  lapPrefNone: "Без времён кругов|Не говори время круга",
  lapPrefAuto: "Как обычно|Времена кругов как раньше",
  coachMe: "Подскажи|Как мне ехать быстрее?|Дай совет по пилотажу",
  whereLose: "Где я теряю время?|В каком повороте я теряю?",
  pressures: "Какое у меня давление?|Давление спереди|Моё давление|Давление в передних шинах",
  lapValid: "Мой круг засчитан?|Круг аннулировали?",
  trackLimits: "Границы трассы|Сколько у меня предупреждений?",
  topSpeed: "Максимальная скорость|Какая у меня максималка?",
  trackRecord: "Мой рекорд здесь|Мой лучший круг на этой трассе",
  sectorsVs: "Где я проигрываю ему?|Где он быстрее?|Сравни сектора",
  penaltyStatus: "У меня есть штраф?|Какой штраф?|Я его отбыл?",
  finishPosition: "Где я финиширую?|Позиция на финише|На каком месте я финиширую?",
  canPush: "Можно атаковать?|Можно давить?|Могу ли я прибавить?",
  paceVerdict: "У меня хороший темп?|Я достаточно быстр?|Как мой темп?",
  extendStint: "Продли стинт|Сколько я ещё могу ехать?|Можно остаться на трассе?",
  adviseTc: "Какой TC?|Повысить ТС?|Какой ти си поставить?|Мне снизить трекшн?",
  adviseAbs: "Снизить ABS?|Какой АБС?",
  adviseBias: "Какой баланс тормозов поставить?|Сместить баланс тормозов вперёд?",
  adviseMap: "Какая карта?|Какую карту двигателя?",
  adviseWheel: "Что поменять на руле?",
  whyLock: "Почему я блокируюсь?|Блокируются передние|Почему блокирую колёса?",
  canOvertake: "Могу его обогнать?|Могу его обойти?",
  undercut: "Андеркат сработает?|Заехать раньше него?",
  gearing: "Передачи короткие?|Упираюсь в отсечку",
  repeat: "Повтори|Повтори, пожалуйста|Ещё раз",
  mute: "Тишина|Помолчи",
  rateUseful: "Полезно",
  rateUseless: "Бесполезно",
  rateLate: "Слишком поздно",
  rateWrong: "Это ошибка|Это неправда",
  pitLoss: "Сколько времени я потеряю на пит-стопе?|Сколько я теряю в боксе?",
  pitsOpen: "Пит-лейн открыт?|Боксы закрыты?",
  stopTime: "Сколько времени на ремонт?|Сколько длится пит-стоп?|Как долго стоим в боксах?",
  sideCheck: "Кто-то слева?|Справа чисто?|Кто-нибудь справа есть?|Можно перестроиться?|Кто слева?|Машина рядом?|Рядом никого?",
  alarm: "Разбуди меня в четырнадцать тридцать|Напомни через десять минут|Разбуди на 20-м круге",
  voiceNote: "Заметка для этого поворота: тормозить раньше",
  positionOf: "Кто на третьем месте?|Кто пятый?|Кто P6 в LMP2?|Отрыв до пятого места",
  carInfo: "Где машина семь?|Кто номер четырнадцать?|Отрыв до четырнадцатой|Где четырнадцатая?",
  pitTyresAll: "Смени все четыре шины|Поставь новые шины",
  pitTyresNone: "Шины не меняй|Не меняй шины|Без смены шин|Не меняй все четыре шины",
  pitFuelEnd: "Залей до конца|Заправь топлива до финиша",
  pitWet: "Поставь дождевые",
  pitDry: "Ставь слики",
  pitPlan: "План пит-стопа|Что мы делаем на пит-стопе?|Какой план на пит-стоп?",
  pitUndo: "Отмени последний приказ",
  pitServePenalty: "Отбудь штраф",
  pitNextStop: "Подготовь следующий пит-стоп|Следующую остановку подготовь|Примени стратегию",
};

const PL: Cases = {
  status: "Jak nam idzie?|Jaka jest sytuacja?|Daj raport",
  ahead: "Kto jest przede mną?|Kto z przodu?|Auto przede mną",
  behind: "Kto jest za mną?|Kto z tyłu?|Kto mnie goni?",
  gap: "Jaka strata?|Jaką mam przewagę?|Ile tracę do niego?|Różnica z tyłu|Ile mam do auta za mną?|Ile sekund do lidera?|Jaka jest strata do auta z przodu?",
  closing: "Czy go doganiam?|Dogania mnie?|Ucieka mi?|Zbliżam się?",
  rival: "Mój rywal|Z kim walczę?",
  position: "Jaka jest moja pozycja?|Na którym jestem miejscu?|Prowadzimy?|Które mam miejsce?",
  classLeader: "Kto prowadzi?|Kto jest liderem?|Kto prowadzi w LMP2?",
  sessionBest: "Najlepsze okrążenie sesji|Kto jest najszybszy?|Najszybsze okrążenie",
  pace: "Moje ostatnie okrążenie|Jakie mam tempo?|Mój czas okrążenia|Najlepsze okrążenie",
  stopsDone: "Ile pit stopów zrobiłem?|Ile razy zjeżdżałem?|Ile postojów już było?",
  stops: "Ile pit stopów zostało?|Ile jeszcze postojów?",
  pitWindow: "Kiedy mam zjechać?|Kiedy pit stop?|Na którym okrążeniu zjeżdżam?|Powiedz, kiedy mam zjechać|Okno postoju",
  pit: "Gdzie wyjadę?|Jeśli zjadę teraz?|Jak zjadę teraz, gdzie wrócę?",
  fuel: "Ile paliwa zostało?|Czy wystarczy paliwa do końca?|Na ile okrążeń starczy paliwa?|Starczy do mety?|Jakie mam zużycie?|Ile mam benzyny?|Czy mam dość paliwa?",
  tyreTemp: "Temperatura opon|Czy opony są dogrzane?|Opony zimne?",
  tyres: "Jak moje opony?|Zużycie opon|Co z oponami?|Jaki jest stan opon?",
  forecast: "Będzie padać?|Jaka prognoza?|Kiedy zacznie padać?|Nadchodzi deszcz?",
  weather: "Jaka pogoda?|Czy pada?|Temperatura toru",
  traffic: "Jaki ruch?|Dublowani przede mną?|Wolniejsze auta",
  coachLess: "Mniej wskazówek|Daj mi po prostu jechać",
  coachMore: "Więcej wskazówek|Podpowiadaj częściej",
  spotterOff: "Wyłącz spottera|Bez spottera",
  spotterOn: "Włącz spottera|Przywróć spottera",
  spotterStart: "Spotter tylko na starcie",
  thanks: "Dzięki|Dziękuję bardzo|To wszystko",
  damage: "Czy mam uszkodzenia?|Jakie uszkodzenia?|Co z autem?",
  lapsDone: "Ile okrążeń przejechałem?|Które to okrążenie?|Na którym jesteśmy okrążeniu?",
  remaining: "Ile okrążeń zostało?|Ile czasu do końca?|Kiedy meta?|Ile jeszcze okrążeń?",
  battery: "Ile energii zostało?|Poziom baterii|Energia wirtualna|Na ile okrążeń mam energii?",
  brakeBias: "Jaki mam balans hamulców?|Balans hamulców",
  brakeTemp: "Temperatura hamulców|Hamulce się przegrzewają?",
  brakeWear: "Moje klocki|Zużycie klocków|Jak hamulce?",
  rivalStops: "Kiedy zjedzie lider?|Ile pit stopów ma lider?|Czy lider już zjechał?",
  tyreChange: "Jakie opony założyć?|Deszczowe czy slicki?|Czy zmienić opony?|Mam zmienić opony?",
  stayOut: "Zostaję na torze|Nie zjeżdżam|Jeszcze nie zjeżdżam",
  watchCancel: "Anuluj alerty|Skasuj wszystkie powiadomienia",
  ackBox: "Przyjąłem|Zrozumiałam",
  yes: "Tak|Potwierdzam|Tak, dawaj",
  no: "Nie|Nie trzeba|Anuluj",
  radioBattle: "Walczymy|Jestem w walce",
  radioHome: "Dowieźmy auto do mety",
  radioEssential: "Tylko najważniejsze|Mów mniej",
  radioQuiet: "Cisza radiowa|Nie mów do mnie|Cisza do dziesiątego okrążenia|Nie mów o pogodzie",
  radioNormal: "Możesz znów mówić|Mów normalnie",
  lapPrefEvery: "Czasy okrążeń co okrążenie|Co okrążenie",
  lapPrefBest: "Tylko moje najlepsze okrążenia|Tylko najlepsze",
  lapPrefNone: "Bez czasów okrążeń|Nie podawaj czasów okrążeń",
  lapPrefAuto: "Jak zwykle|Czasy okrążeń jak wcześniej",
  coachMe: "Pomóż mi|Jak jechać szybciej?|Daj mi wskazówkę",
  whereLose: "Gdzie tracę czas?|W którym zakręcie tracę?",
  pressures: "Jakie mam ciśnienia?|Ciśnienia z przodu|Moje ciśnienia",
  lapValid: "Czy to okrążenie się liczy?|Skasowali mi okrążenie?|Czy moje okrążenie jest ważne?",
  trackLimits: "Limity toru|Ile mam ostrzeżeń?",
  topSpeed: "Prędkość maksymalna|Jaka jest moja prędkość maksymalna?",
  trackRecord: "Mój rekord tutaj|Moje najlepsze okrążenie na tym torze",
  sectorsVs: "Gdzie tracę do niego?|Gdzie on jest szybszy?|Porównaj sektory",
  penaltyStatus: "Czy mam karę?|Jaka kara?|Czy kara odbyta?",
  finishPosition: "Na którym miejscu dojadę?|Pozycja na mecie|Gdzie skończę?",
  canPush: "Mogę atakować?|Czy mogę przyspieszyć?|Mogę cisnąć?",
  paceVerdict: "Czy moje tempo jest dobre?|Czy jadę dość szybko?|Jak moje tempo?",
  extendStint: "Wydłuż stint|Jak długo mogę zostać na torze?|Czy mogę zostać na torze?",
  adviseTc: "Jakie TC?|Zwiększyć TC?|Mam zmniejszyć TC?",
  adviseAbs: "Czy zmniejszyć ABS?|Jaki ABS?",
  adviseBias: "Jaki balans hamulców ustawić?|Przesunąć balans do przodu?",
  adviseMap: "Jaka mapa?|Jaką mapę silnika ustawić?",
  adviseWheel: "Co zmienić na kierownicy?",
  whyLock: "Dlaczego blokuję?|Blokuje przód|Czemu koła się blokują?",
  canOvertake: "Czy mogę go wyprzedzić?|Dam radę go wyprzedzić?",
  undercut: "Czy undercut zadziała?|Zjechać przed nim?",
  gearing: "Biegi za krótkie?|Uderzam w ogranicznik",
  repeat: "Powtórz|Powtórz, proszę|Jeszcze raz",
  mute: "Cisza|Cicho",
  rateUseful: "Przydatne",
  rateUseless: "Bezużyteczne",
  rateLate: "Za późno",
  rateWrong: "To błąd|To nieprawda",
  pitLoss: "Ile stracę na pit stopie?|Ile czasu tracę w boksie?",
  pitsOpen: "Czy boksy są otwarte?|Pit lane jest zamknięte?",
  stopTime: "Ile czasu zajmie naprawa?|Jak długo potrwa pit stop?|Ile stoimy w boksie?",
  sideCheck: "Ktoś z lewej?|Czysto z prawej?|Jest ktoś po prawej?|Mogę zjechać?|Kto z lewej?|Auto obok mnie?",
  alarm: "Obudź mnie o czternastej trzydzieści|Przypomnij za dziesięć minut|Obudź mnie na 20. okrążeniu",
  voiceNote: "Notatka do tego zakrętu: hamuj wcześniej",
  positionOf: "Kto jest na trzecim miejscu?|Kto jest piąty?|Kto jest P6 w LMP2?|Strata do piątego miejsca",
  carInfo: "Gdzie jest auto siedem?|Kto to numer czternaście?|Strata do czternastki|Gdzie jest czternastka?",
  pitTyresAll: "Zmień wszystkie cztery opony|Załóż nowe opony",
  pitTyresNone: "Nie zmieniaj opon|Zostaw opony|Bez zmiany opon|Nie zmieniaj wszystkich czterech opon",
  pitFuelEnd: "Zatankuj do końca|Zatankuj paliwa do mety",
  pitWet: "Załóż deszczowe",
  pitDry: "Załóż slicki",
  pitPlan: "Plan postoju|Co robimy w boksie?|Jaki plan na pit stop?",
  pitUndo: "Anuluj ostatnie polecenie",
  pitServePenalty: "Odbądź karę",
  pitNextStop: "Przygotuj następny pit stop|Następny postój przygotuj|Zastosuj strategię",
};

/** Questions, négations et constats qui contiennent des mots du stand : jamais un ordre. */
const NOT_ORDERS: Record<string, string[]> = {
  ru: [
    "Надо ли менять все четыре шины?", "Мне менять все четыре шины?", "Когда менять четыре шины?", "Меняем все четыре шины?", "Ставим дождевые?",
    "Может, поставим дождевые?", "Хватит топлива до конца?", "Сколько залить до конца?", "Почему мы не меняем шины?", "Если пойдёт дождь, поставь дождевые",
    "Стоит ли ставить слики?", "Не заправляй до конца", "Не заливай двадцать литров", "Заливаем до конца?", "Я отбыл штраф?", "Дождь начинается", "Топливо заканчивается",
    "Сколько литров до конца?", "Можешь сказать, меняем все четыре шины?", "Сколько длится заправка до конца?",
  ],
  pl: [
    "Czy zmienić wszystkie cztery opony?", "Mam zmienić cztery opony?", "Kiedy zmienić cztery opony?", "Zmieniamy wszystkie cztery opony?", "Zakładamy deszczowe?",
    "Może założymy deszczowe?", "Starczy paliwa do końca?", "Ile zatankować do końca?", "Dlaczego nie zmieniamy opon?", "Jeśli zacznie padać, załóż deszczowe",
    "Czy warto założyć slicki?", "Nie tankuj do końca", "Nie dolewaj dwudziestu litrów", "Tankujemy do końca?", "Odbyłem karę?", "Idzie deszcz", "Paliwo się kończy",
    "Ile litrów do końca?", "Możesz powiedzieć, czy zmieniamy wszystkie cztery opony?",
  ],
};

export function run(): void {
  const got = (q: string, l: string) => {
    const r = route(q, l);
    return `${r.intent ?? `— (${r.ambiguous ? `ambigu ${r.candidates.slice(0, 3).join("/")}` : `devinée ${r.guess}`})`}`;
  };

  for (const [lang, table] of [["ru", RU], ["pl", PL]] as const) {
    section(`routeur ${lang} — une tournure au moins par intention`);
    for (const [intent, qs] of Object.entries(table)) {
      for (const q of qs.split("|")) {
        const r = route(q, lang);
        // Un ordre complet passe aussi bien par `pitOrder` (même réglage, autre chemin).
        const good = r.intent === intent || (intent.startsWith("pit") && intent !== "pitPlan" && r.intent === "pitOrder" && PIT_CMDS.has(intent));
        ok(good, `${lang} « ${q} » → ${intent} — reçu ${got(q, lang)} [${r.norm}]`);
        // Dictée Vosk : ni majuscule ni ponctuation.
        const bare = q.toLowerCase().replace(/[.,:?!]/g, "").replace(/-/g, " ");
        if (r.intent === intent && !/\d/.test(q)) eq(route(bare, lang).intent, r.intent, `${lang} sans ponctuation « ${bare} »`);
      }
    }

    section(`routeur ${lang} — questions, négations, constats : jamais un ordre`);
    for (const q of NOT_ORDERS[lang]) {
      const r = route(q, lang);
      const order = !!r.intent && PIT_CMDS.has(r.intent) && r.intent !== "pitTyresNone" && r.intent !== "pitPlan";
      const none = r.intent === "pitOrder" ? false : !order;
      ok(none, `${lang} « ${q} » n'est pas un ordre — reçu ${r.intent} [${r.norm}]`);
    }
  }
  eq(parsePitCommand(normalize("Не меняй все четыре шины", "ru"), "ru") === "pitTyresAll", false, "ru : « не меняй все четыре » ne change pas les pneus");
  eq(parsePitCommand(normalize("Nie zmieniaj czterech opon", "pl"), "pl") === "pitTyresAll", false, "pl : « nie zmieniaj czterech » ne change pas les pneus");

  section("normalisation russe et polonaise");
  const n = (s: string, l: string) => normalize(s, l);
  eq(n("двадцать пять литров", "ru"), "25 litrov", "ru : composé séparé");
  eq(n("до двадцати пяти", "ru"), "do 25", "ru : génitif");
  eq(n("сто шестьдесят пять", "ru"), "165", "ru : centaine");
  eq(n("на пятом круге", "ru"), "na 5 kruge", "ru : ordinal devant « круг »");
  eq(n("на двадцать пятом круге", "ru"), "na 25 kruge", "ru : ordinal composé");
  eq(n("в третьем повороте", "ru"), "v 3 povorote", "ru : virage");
  eq(n("на 20-м круге", "ru"), "na 20 kruge", "ru : « 20-м »");
  eq(n("до четырнадцатой", "ru"), "do nomer 14", "ru : féminin = voiture");
  eq(n("до шестой", "ru"), "do nomer 6", "ru : « до шестой » = voiture");
  eq(n("пятьдесят процентов", "ru"), n("50%", "ru"), "ru : « % » comme dit");
  eq(n("семёрка впереди", "ru"), "nomer 7 vperedi", "ru : « семёрка »");
  eq(n("я в тройке", "ru"), "ya v troyke", "ru : « в тройке » reste");
  eq(n("пять шесть", "ru"), "5 6", "ru : deux unités ne s'additionnent pas");
  eq(n("двадцать десять", "ru"), "20 10", "ru : dizaine puis dix");
  eq(n("dwadzieścia pięć litrów", "pl"), "25 litrow", "pl : composé séparé");
  eq(n("do dwudziestu pięciu", "pl"), "do 25", "pl : génitif");
  eq(n("sto sześćdziesiąt pięć", "pl"), "165", "pl : centaine");
  eq(n("do piątego okrążenia", "pl"), "do 5 okrazenia", "pl : ordinal devant « okrążenie »");
  eq(n("na dwudziestym piątym okrążeniu", "pl"), "na 25 okrazeniu", "pl : ordinal composé");
  eq(n("w zakręcie trzecim", "pl"), "w zakrecie 3", "pl : ordinal après « zakręt »");
  eq(n("o czternastej trzydzieści", "pl"), "o 14 30", "pl : heure");
  eq(n("czternastka", "pl"), "numer 14", "pl : « czternastka »");
  eq(n("dwudziestka piątka", "pl"), "numer 25", "pl : « dwudziestka piątka »");
  eq(n("pięćdziesiąt procent", "pl"), n("50%", "pl"), "pl : « % » comme dit");
  eq(n("włącz łącze", "pl"), "wlacz lacze", "pl : « ł »");
  eq(n("dwie dziesiąte", "pl"), "2 dziesiate", "pl : dixièmes");
  eq(n("quatre-vingt-treize", "fr"), "93", "fr inchangé");

  section("entités russes et polonaises");
  const e = (s: string, l: string) => extractEntities(normalize(s, l), l);
  eq(e("кто лидер в эл эм пэ два", "ru"), { cls: "LMP2" }, "ru : LMP2 épelé, pas P2");
  eq(e("кто пятый в гт3", "ru"), { cls: "GT3", pos: 5 }, "ru : cinquième en GT3");
  eq(e("кто первый среди гиперкаров", "ru"), { cls: "Hypercar", pos: 1 }, "ru : Hypercar");
  eq(e("машина номер сорок шесть", "ru").carNo, "46", "ru : n° 46");
  eq(e("кто двадцать пятый", "ru").pos, 25, "ru : 25e");
  eq(e("где я в абсолюте", "ru").overall, true, "ru : au général");
  eq(e("kto jest drugi w hipersamochodach", "pl"), { cls: "Hypercar", pos: 2 }, "pl : deuxième en Hypercar");
  eq(e("gdzie jest dziewięćdziesiątka trójka", "pl").carNo, "93", "pl : n° 93");
  eq(e("moja pozycja w generalce", "pl").overall, true, "pl : au général");
  eq(e("strata dwie dziesiąte", "pl").pos, undefined, "pl : dixièmes, pas une place");

  section("alertes russes et polonaises");
  const w = (s: string, l: string) => {
    const r = route(s, l);
    return r.intent === "watch" ? r.watch : r.intent;
  };
  eq(w("Скажи, когда пойдёт дождь", "ru"), { kind: "rain" }, "ru : pluie");
  eq(w("Скажи, когда лидер заедет в боксы", "ru"), { kind: "rivalPit", target: "leader" }, "ru : arrêt du leader");
  eq(w("Предупреди, когда машина впереди заедет в боксы", "ru"), { kind: "rivalPit", target: "ahead" }, "ru : arrêt devant");
  eq(w("Дай знать, когда четырнадцатая заедет в боксы", "ru"), { kind: "rivalPit", target: "entity" }, "ru : arrêt de la 14");
  eq(w("Скажи, когда батарея упадёт ниже 30 %", "ru"), { kind: "charge", of: "battery", below: 30 }, "ru : batterie sous 30 %");
  eq(w("Предупреди, когда батарея зарядится", "ru"), { kind: "charge", of: "battery", above: 95 }, "ru : batterie pleine");
  eq(w("Предупреди, когда энергия будет выше девяноста процентов", "ru"), { kind: "charge", of: "energy", above: 90 }, "ru : énergie au-dessus de 90 %");
  eq(w("Предупреди, когда топлива останется на три круга", "ru"), { kind: "fuelLaps", laps: 3 }, "ru : 3 tours d'essence");
  eq(w("Предупреди, когда останется десять минут", "ru"), { kind: "timeLeft", minutes: 10 }, "ru : 10 minutes");
  eq(w("Предупреди за пять минут до конца", "ru"), { kind: "timeLeft", minutes: 5 }, "ru : 5 minutes avant la fin");
  eq(w("Скажи, когда останется час", "ru"), { kind: "timeLeft", minutes: 60 }, "ru : une heure");
  eq(w("Скажи, когда останется пять кругов", "ru"), { kind: "lapsLeft", laps: 5 }, "ru : 5 tours");
  eq(w("Предупреди, когда до машины впереди будет меньше секунды", "ru"), { kind: "gapAhead", seconds: 1 }, "ru : à moins d'une seconde devant");
  eq(w("Предупреди, когда машина сзади будет ближе двух секунд", "ru"), { kind: "gapBehind", seconds: 2 }, "ru : à moins de 2 s derrière");
  eq(w("Daj znać, kiedy zacznie padać", "pl"), { kind: "rain" }, "pl : pluie");
  eq(w("Powiedz, kiedy lider zjedzie do boksów", "pl"), { kind: "rivalPit", target: "leader" }, "pl : arrêt du leader");
  eq(w("Daj znać, gdy auto za mną zjedzie do boksu", "pl"), { kind: "rivalPit", target: "behind" }, "pl : arrêt derrière");
  eq(w("Powiedz, gdy czternastka zjedzie", "pl"), { kind: "rivalPit", target: "entity" }, "pl : arrêt de la 14");
  eq(w("Powiedz, gdy bateria spadnie poniżej 30%", "pl"), { kind: "charge", of: "battery", below: 30 }, "pl : batterie sous 30 %");
  eq(w("Ostrzeż mnie, gdy energia przekroczy dziewięćdziesiąt procent", "pl"), { kind: "charge", of: "energy", above: 90 }, "pl : énergie au-dessus de 90 %");
  eq(w("Daj znać, gdy zostanie mi paliwa na trzy okrążenia", "pl"), { kind: "fuelLaps", laps: 3 }, "pl : 3 tours d'essence");
  eq(w("Uprzedź mnie, gdy zostanie dziesięć minut", "pl"), { kind: "timeLeft", minutes: 10 }, "pl : 10 minutes");
  eq(w("Daj znać, gdy zostanie godzina", "pl"), { kind: "timeLeft", minutes: 60 }, "pl : une heure");
  eq(w("Daj znać, jak zostanie pięć okrążeń", "pl"), { kind: "lapsLeft", laps: 5 }, "pl : 5 tours");
  eq(w("Daj znać, gdy będę mniej niż sekundę za autem z przodu", "pl"), { kind: "gapAhead", seconds: 1 }, "pl : à moins d'une seconde devant");
  eq(w("Daj znać, gdy auto za mną będzie bliżej niż dwie sekundy", "pl"), { kind: "gapBehind", seconds: 2 }, "pl : à moins de 2 s derrière");
  eq(w("préviens-moi quand il pleut", "fr"), { kind: "rain" }, "fr inchangé");

  section("silence, sujets et durées");
  const q = (s: string, l: string, lap = 4) => quietUntilLap(normalize(s, l), lap);
  eq(q("молчи до десятого круга", "ru"), 10, "ru : jusqu'au 10e tour");
  eq(q("молчи до третьего круга", "ru", 1), 3, "ru : jusqu'au 3e (génitif)");
  eq(q("молчи три круга", "ru"), 7, "ru : pendant 3 tours");
  eq(q("cisza do dziesiątego okrążenia", "pl"), 10, "pl : jusqu'au 10e tour");
  eq(q("cisza przez trzy okrążenia", "pl"), 7, "pl : pendant 3 tours");
  eq(q("cisza do okrążenia dwunastego", "pl"), 12, "pl : jusqu'au tour 12");
  eq(topicOf(normalize("не говори о погоде", "ru")), "weather", "ru : météo");
  eq(topicOf(normalize("не говори мне времена кругов", "ru")), "laptimes", "ru : chronos");
  eq(topicOf(normalize("меньше говори про отрывы", "ru")), "gaps", "ru : écarts");
  eq(topicOf(normalize("nie mów o limitach toru", "pl")), "penalties", "pl : limites de piste");
  eq(topicOf(normalize("nie mów o paliwie", "pl")), "fuel", "pl : carburant");
  eq(route("Меньше говори о погоде", "ru").intent, "radioEssential", "ru : moins de météo");
  eq(route("Mniej mów o pogodzie", "pl").intent, "radioEssential", "pl : moins de météo");

  section("réveil russe et polonais");
  const now = new Date(2026, 0, 10, 12, 0, 0).getTime();
  const at = (s: string, l: string) => {
    const a = parseAlarm(normalize(s, l), now);
    if (!a) return null;
    const d = new Date(a.at);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  eq(at("разбуди меня в четырнадцать тридцать", "ru"), "14:30", "ru : 14 h 30");
  eq(at("разбуди в 14:30", "ru"), "14:30", "ru : « 14:30 »");
  eq(at("разбуди меня в три часа дня", "ru"), "15:00", "ru : trois heures de l'après-midi");
  eq(at("напомни через двадцать минут", "ru"), "12:20", "ru : dans 20 minutes");
  eq(at("напомни через полчаса", "ru"), "12:30", "ru : dans une demi-heure");
  eq(at("напомни через час", "ru"), "13:00", "ru : dans une heure");
  eq(at("разбуди на двадцатом круге", "ru"), null, "ru : un tour n'est pas une heure");
  eq(at("obudź mnie o czternastej trzydzieści", "pl"), "14:30", "pl : 14 h 30");
  eq(at("obudź mnie o czternastej", "pl"), "14:00", "pl : 14 h");
  eq(at("przypomnij za dwadzieścia minut", "pl"), "12:20", "pl : dans 20 minutes");
  eq(at("przypomnij mi za pół godziny", "pl"), "12:30", "pl : dans une demi-heure");
  eq(at("przypomnij za godzinę", "pl"), "13:00", "pl : dans une heure");
  eq(at("obudź mnie na dwudziestym okrążeniu", "pl"), null, "pl : un tour n'est pas une heure");

  section("grammaire fermée russe et polonaise");
  for (const lang of ["ru", "pl"]) {
    for (const i of INTENTS) for (const p of getPhrases(lang, i)) eq(matchIntent(p, lang), i, `${lang} « ${p} »`);
    ok(buildGrammar(lang).every((p) => p === p.toLowerCase() && !/[?!.,]/.test(p)), `${lang} : minuscules, sans ponctuation`);
  }
  ok(buildGrammar("ru").every((p) => /^[а-яё ]+$/.test(p)), "ru : tout en cyrillique");
  eq(matchIntent("а сколько топлива осталось", "ru"), "fuel", "ru : phrase libre");
  eq(matchIntent("непонятный текст", "ru", true), null, "ru : rien");
}
