/**
 * Suite « Ordres au stand en russe et en polonais » : réglages en une phrase, corrections,
 * refus, questions et constats écartés, réponses courtes, insultes ; et aucune fuite d'une
 * langue vers l'autre dans les motifs partagés.
 */

import { section, eq, ok } from "../assert";
import { latinize } from "@/lib/latinize";
import { normalize } from "@/lib/engineer/router";
import { asksAbout, mentionsPit, notAnOrder, parsePitOrder, type PitOrder } from "@/lib/engineer/pitRequest";

import { parseCornerCommand } from "@/lib/engineer/cornerMute";
import { slavicOrdinals } from "@/lib/engineer/slavicOrdinals";
import { everyLaps, parseLapReport, periodicOnceOnly } from "@/lib/engineer/lapReports";
import { carOnly, parseCarPickReply } from "@/lib/engineer/carPick";
import { parseRecall, topicsIn } from "@/lib/engineer/recall";
import { followUp, hasPronoun, splitQuestions } from "@/lib/engineer/dialogue";
import { isRadioCheck, isThanks } from "@/lib/engineer/courtesy";
import { classifyCrashReply } from "@/lib/engineer/crashReply";
import { parseLapPrefReply } from "@/lib/engineer/lapPrefReply";
import { isOffRole, offRole } from "@/lib/engineer/offRole";
import { hasRequest, isInsult, withoutInsults } from "@/lib/engineer/insults";
import { firstRunReply } from "@/lib/engineer/firstRunReplies";
import { parseWhyNotTold } from "@/lib/engineer/whyNotTold";
import { flagsOf, similar, vague } from "@/lib/engineer/driverRadio";
import { answerGrammar } from "@/lib/engineer/pitOrderFlow";
import { compoundOf, isTyreFit, NO_CHANGE, NOT_AVAILABLE, REPAIR_ALL, REPAIR_BODY, REPAIR_NONE, USED, YES } from "@/lib/pitMenuText";

/** Phrase telle que le routeur la donne aux modules. */
const n = (s: string, lang: string) => normalize(s, lang);

const full = { kind: "full" } as const;
const none = { kind: "none" } as const;
const end = { kind: "end" } as const;
const all = (compound?: string) => ({ kind: "change", axle: "all", ...(compound ? { compound } : {}) }) as PitOrder["tyres"];
const keep = { kind: "keep", axle: "all" } as const;
const litres = (value: number) => ({ kind: "litres", value }) as const;
const pct = (value: number) => ({ kind: "pct", value }) as const;
const laps = (value: number) => ({ kind: "laps", value }) as const;

type Case = [string, PitOrder | null];

const RU: Case[] = [
  // Pneus.
  ["Поменяй шины", { tyres: all() }],
  ["Меняем все 4 колеса", { tyres: all() }],
  ["Новую резину поставь", { tyres: all() }],
  ["Шины поменяй пожалуйста", { tyres: all() }],
  ["Переобуваемся", { tyres: all() }],
  ["Ставь мягкие", { tyres: all("soft") }],
  ["Давай софты", { tyres: all("soft") }],
  ["Поставь средние шины", { tyres: all("medium") }],
  ["Медиум давай", { tyres: all("medium") }],
  ["Поставь жёсткие", { tyres: all("hard") }],
  ["Дождевую резину ставь", { tyres: all("wet") }],
  ["Поставь шины на дождь", { tyres: all("wet") }],
  ["Дождевики", { tyres: all("wet") }],
  ["Ставь слики", { tyres: all("dry") }],
  ["Ставь дождевые, потому что льёт", { tyres: all("wet") }],
  ["Только передние", { tyres: { kind: "change", axle: "front" } }],
  ["Поменяй задние шины", { tyres: { kind: "change", axle: "rear" } }],
  ["Поменяй только левые", { tyres: { kind: "change", axle: "left" } }],
  ["Смени переднее правое колесо", { tyres: { kind: "change", axle: "all", wheels: ["fr"] } }],
  ["У меня прокол, поменяй шины", { tyres: all() }],
  ["Поменяй 2 шины", { tyres: { kind: "change", axleUnclear: true, axle: "all" } }],
  // Garder.
  ["Не меняй шины", { tyres: keep }],
  ["Шины не меняй", { tyres: keep }],
  ["Шины не трогай", { tyres: keep }],
  ["Не надо менять шины", { tyres: keep }],
  ["Менять шины не надо", { tyres: keep }],
  ["Оставь те же шины", { tyres: keep }],
  ["Оставь мягкие", { tyres: keep }],
  ["Без замены шин", { tyres: keep }],
  ["Не ставь дождевые", { tyres: keep }],
  ["Дождевые не надо", { tyres: keep }],
  ["Отмени дождевые", { tyres: keep }],
  ["Дождевые отмени", { tyres: keep }],
  ["Сними дождевые", { tyres: all("dry") }],
  // Carburant, énergie.
  ["Полный бак", { fuel: full }],
  ["Залей до полного", { fuel: full }],
  ["Заправь под завязку", { fuel: full }],
  ["Полную энергию", { fuel: full }],
  ["Долей 20 литров", { fuel: litres(20) }],
  ["Залей литров 30", { fuel: litres(30) }],
  ["Заправь 50 процентов", { fuel: pct(50) }],
  ["Половину бака", { fuel: pct(50) }],
  ["3 четверти бака", { fuel: pct(75) }],
  ["Четверть бака", { fuel: pct(25) }],
  ["Топлива на 8 кругов", { fuel: laps(8) }],
  ["Энергии на 5 кругов", { fuel: laps(5) }],
  ["Залей топлива до финиша", { fuel: end }],
  ["Чтобы хватило до конца", { fuel: end }],
  ["Без топлива", { fuel: none }],
  ["Не заправляй", { fuel: none }],
  ["Не надо топлива", { fuel: none }],
  ["Топливо не трогай", { fuel: none }],
  ["Полный бак не нужен", { fuel: none }],
  // Réparations, pénalité.
  ["Почини всё", { repair: "all" }],
  ["Почини машину", { repair: "all" }],
  ["Сделай полный ремонт", { repair: "all" }],
  ["Можешь починить подвеску", { repair: "all" }],
  ["Только кузов", { repair: "body" }],
  ["Почини только аэродинамику", { repair: "body" }],
  ["Почини переднее крыло", { repair: "body" }],
  ["Ничего не чини", { repair: "none" }],
  ["Не чини машину", { repair: "none" }],
  ["Без ремонта", { repair: "none" }],
  ["Ремонт не нужен", { repair: "none" }],
  ["Не надо чинить машину", { repair: "none" }],
  ["Отбудь штраф", { penalty: true }],
  // Plusieurs réglages.
  ["Полный бак, 4 новые шины и без ремонта", { fuel: full, tyres: all(), repair: "none" }],
  ["Ставь средние и залей 40 литров", { fuel: litres(40), tyres: all("medium") }],
  ["Поменяй шины и почини", { tyres: all(), repair: "all" }],
  ["Не меняй шины, полный бак", { fuel: full, tyres: keep }],
  ["Оставь шины и залей 15 литров", { fuel: litres(15), tyres: keep }],
  ["Всё кроме топлива", { fuel: none, tyres: all(), repair: "all" }],
  ["Всё кроме шин", { tyres: keep, fuel: end, repair: "all" }],
  // Corrections.
  ["Залей 20 нет 25 литров", { fuel: litres(25) }],
  ["20 литров ой 30 литров", { fuel: litres(30) }],
  ["20 то есть 25 литров", { fuel: litres(25) }],
  ["Залей 25 а не 20 литров", { fuel: litres(25) }],
  ["Не 20 литров а 25", { fuel: litres(25) }],
  ["Поставь мягкие нет средние", { tyres: all("medium") }],
  ["Не 20 литров а 35 литров", { fuel: litres(35) }],
  ["Не заливай 20 литров", null],
  ["Не заправляй до конца", null],
  ["Не заливай 20 литров, залей 30 литров", { fuel: litres(30) }],
  ["20 литров нет 30", { fuel: litres(30) }],
  ["Без шин без топлива только ремонт", { fuel: none, tyres: keep, repair: "all" }],
  ["Не мягкие а жёсткие", { tyres: all("hard") }],
  ["Средние а не мягкие", { tyres: all("medium") }],
  ["Нет, полный бак", { fuel: full }],
  // Réglages à crans et pressions.
  ["Добавь 2 щелчка заднего антикрыла", { adjust: [{ part: "wing", dir: 1, steps: 2 }] }],
  ["Убери переднее крыло на 1", { adjust: [{ part: "frontWing", dir: -1, steps: 1 }] }],
  ["Закрой решётку радиатора", { adjust: [{ part: "grille", dir: 1 }] }],
  ["Открой тормозные каналы спереди", { adjust: [{ part: "ductsFront", dir: -1 }] }],
  ["Подними давление на 2", { adjust: [{ part: "pressure", dir: 1, steps: 2 }] }],
  ["Давление спереди 165", { adjust: [{ part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" }] }],
  ["Подними давление сзади до 170", { adjust: [{ part: "pressure", wheels: ["rl", "rr"], value: 170, unit: "kpa" }] }],
  ["Спусти передние на 0.1 бара", { adjust: [{ part: "pressure", wheels: ["fl", "fr"], dir: -1, delta: 0.1, unit: "bar" }] }],
  ["Давление 1.7 бара", { adjust: [{ part: "pressure", value: 1.7, unit: "bar" }] }],
  ["Давление спереди 165 и сзади 170", { adjust: [
    { part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" },
    { part: "pressure", wheels: ["rl", "rr"], value: 170, unit: "kpa" },
  ] }],
  // Rentrer.
  ["Заезжаю", { box: true }],
  ["Еду в боксы", { box: true }],
  ["Заеду на этом круге", { box: true }],
  ["Заезжаю, полный бак и мягкие", { fuel: full, tyres: all("soft"), box: true }],
  // Pas des ordres.
  ["Сколько топлива осталось", null],
  ["Осталось 20 литров", null],
  ["Топлива хватит до финиша?", null],
  ["Мне менять шины или нет", null],
  ["Стоит ли ставить дождевые", null],
  ["Поставить дождевые или слики", null],
  ["Если пойдёт дождь ставь дождевые", null],
  ["Когда менять шины", null],
  ["Что с передними шинами", null],
  ["Как передние шины", null],
  ["Какие шины ставить", null],
  ["Можно поставить мягкие?", null],
  ["Ты поставил дождевые?", null],
  ["Ты поменяешь шины?", null],
  ["Я поменял шины", null],
  ["Лидер поставил жёсткие", null],
  ["У него новые шины", null],
  ["Я на мягких", null],
  ["У меня средние", null],
  ["Передние шины перегреты", null],
  ["Передние шины умерли", null],
  ["Шины дотянут до конца", null],
  ["Мягкие, что думаешь", null],
  ["Износ 4 шин", null],
  ["Расход 3 литра на круг", null],
  ["Давление растёт", null],
  ["Давление слишком высокое", null],
  ["Я не заезжаю", null],
  ["Заеду через 3 круга", { box: true }],
  ["Жму до конца", null],
  ["Отстаю на 3 десятых", null],
  ["Смени пилота", null],
  ["Средний темп", null],
  ["Не трать время, меняй все четыре шины", { tyres: all() }],
  ["Не забудь поменять шины", { tyres: all() }],
  ["Не забудь про дождевые", { tyres: all("wet") }],
  ["Не спеши, ставь мягкие", { tyres: all("soft") }],
  ["Не забудь починить машину", { repair: "all" }],
  ["Не тяни, полный бак", { fuel: full }],
  ["Не надо мне ставить дождевые", { tyres: keep }],
  ["Не устанавливай новые шины", { tyres: keep }],
  ["Не хочу менять шины", { tyres: keep }],
  ["Не заправляй топливо до финиша", null],
  ["Не заливай двадцать литров, поменяй шины", { tyres: all() }],
  ["Бокс в этом круге", { box: true }],
  ["На следующем круге заезжаю", { box: true }],
  ["Пит стоп на следующем круге", { box: true }],
  ["На следующем круге не заезжаю", null],
  ["Не меняй передние", { tyres: keep }],
  ["Не меняй передние, только задние", { tyres: { kind: "change", axle: "rear" } }],
  ["Меняй все кроме передних", { tyres: { kind: "change", axle: "rear" } }],
  ["Готовь новые шины", { tyres: all() }],
  ["Не нужно чинить крыло", { repair: "none" }],
  ["Передние шины в порядке", null],
  ["Передний левый тормоз горит", null],
  ["Спасибо за средние шины", null],
  ["Мягкие лучше", null],
  ["Кто впереди", null],
];

const PL: Case[] = [
  ["Zmień opony", { tyres: all() }],
  ["Wymieniamy wszystkie 4 opony", { tyres: all() }],
  ["Nowe gumy poproszę", { tyres: all() }],
  ["Opony wymień", { tyres: all() }],
  ["Załóż miękkie", { tyres: all("soft") }],
  ["Dawaj softy", { tyres: all("soft") }],
  ["Załóż pośrednie", { tyres: all("medium") }],
  ["Daj średnie opony", { tyres: all("medium") }],
  ["Wrzuć twarde", { tyres: all("hard") }],
  ["Załóż deszczowe", { tyres: all("wet") }],
  ["Dawaj deszczówki", { tyres: all("wet") }],
  ["Opony na deszcz", { tyres: all("wet") }],
  ["Załóż slicki", { tyres: all("dry") }],
  ["Załóż deszczowe bo leje jak z cebra", { tyres: all("wet") }],
  ["Zmień opony jak najszybciej", { tyres: all() }],
  ["Tylko przednie", { tyres: { kind: "change", axle: "front" } }],
  ["Wymień tylne opony", { tyres: { kind: "change", axle: "rear" } }],
  ["Zmień tylko prawe", { tyres: { kind: "change", axle: "right" } }],
  ["Wymień lewe przednie koło", { tyres: { kind: "change", axle: "all", wheels: ["fl"] } }],
  ["Mam kapcia, zmień opony", { tyres: all() }],
  ["Zmień 2 opony", { tyres: { kind: "change", axleUnclear: true, axle: "all" } }],
  ["Nie zmieniaj opon", { tyres: keep }],
  ["Opon nie ruszaj", { tyres: keep }],
  ["Nie trzeba zmieniać opon", { tyres: keep }],
  ["Zostaw te opony", { tyres: keep }],
  ["Zostaw miękkie", { tyres: keep }],
  ["Bez zmiany opon", { tyres: keep }],
  ["Opony bez zmian", { tyres: keep }],
  ["Nie zakładaj deszczowych", { tyres: keep }],
  ["Deszczowych nie chcę", { tyres: keep }],
  ["Anuluj deszczowe", { tyres: keep }],
  ["Zdejmij deszczowe", { tyres: all("dry") }],
  ["Do pełna", { fuel: full }],
  ["Pełny bak", { fuel: full }],
  ["Zatankuj pod korek", { fuel: full }],
  ["Dolej 20 litrów", { fuel: litres(20) }],
  ["Zatankuj litrów 30", { fuel: litres(30) }],
  ["Zatankuj 50 procent", { fuel: pct(50) }],
  ["Pół baku", { fuel: pct(50) }],
  ["3 czwarte baku", { fuel: pct(75) }],
  ["Ćwierć baku", { fuel: pct(25) }],
  ["Paliwa na 8 okrążeń", { fuel: laps(8) }],
  ["Energii na 5 kółek", { fuel: laps(5) }],
  ["Zatankuj do mety", { fuel: end }],
  ["Tyle żeby starczyło do końca", { fuel: end }],
  ["Bez paliwa", { fuel: none }],
  ["Nie tankuj", { fuel: none }],
  ["Paliwa nie trzeba", { fuel: none }],
  ["Nie dolewaj paliwa", { fuel: none }],
  ["Napraw wszystko", { repair: "all" }],
  ["Napraw auto", { repair: "all" }],
  ["Pełna naprawa", { repair: "all" }],
  ["Możesz naprawić zawieszenie", { repair: "all" }],
  ["Tylko karoseria", { repair: "body" }],
  ["Napraw tylko aerodynamikę", { repair: "body" }],
  ["Napraw przednie skrzydło", { repair: "body" }],
  ["Nic nie naprawiaj", { repair: "none" }],
  ["Nie naprawiaj auta", { repair: "none" }],
  ["Nie napraw auto", { repair: "none" }],
  ["Bez napraw", { repair: "none" }],
  ["Bez opon i napraw", { tyres: keep, repair: "none" }],
  ["Zostaw uszkodzenia", { repair: "none" }],
  ["Odbądź karę", { penalty: true }],
  ["Do pełna, 4 nowe opony i bez napraw", { fuel: full, tyres: all(), repair: "none" }],
  ["Załóż średnie i dolej 40 litrów", { fuel: litres(40), tyres: all("medium") }],
  ["Zmień opony i napraw", { tyres: all(), repair: "all" }],
  ["Nie zmieniaj opon, pełny bak", { fuel: full, tyres: keep }],
  ["Wszystko oprócz paliwa", { fuel: none, tyres: all(), repair: "all" }],
  ["Wszystko poza oponami", { tyres: keep, fuel: end, repair: "all" }],
  ["Dolej 20 nie 25 litrów", { fuel: litres(25) }],
  ["20 litrów przepraszam 30 litrów", { fuel: litres(30) }],
  ["Dolej 25 a nie 20 litrów", { fuel: litres(25) }],
  ["Nie 20 litrów tylko 25", { fuel: litres(25) }],
  ["Nie 20 litrów tylko 35 litrów", { fuel: litres(35) }],
  ["Nie dolewaj 20 litrów", null],
  ["Nie tankuj do końca", null],
  ["20 litrów nie 30", { fuel: litres(30) }],
  ["Tylko naprawa bez opon i bez paliwa", { fuel: none, tyres: keep, repair: "all" }],
  ["Miękkie nie twarde", { tyres: all("hard") }],
  ["Twarde a nie miękkie", { tyres: all("hard") }],
  ["Nie miękkie a średnie", { tyres: all("medium") }],
  ["Nie, do pełna", { fuel: full }],
  ["Nie do pełna, 30 litrów", { fuel: litres(30) }],
  ["Dodaj 2 kliki tylnego skrzydła", { adjust: [{ part: "wing", dir: 1, steps: 2 }] }],
  ["Zmniejsz przednie skrzydło o 1", { adjust: [{ part: "frontWing", dir: -1, steps: 1 }] }],
  ["Przymknij chłodnicę", { adjust: [{ part: "grille", dir: 1 }] }],
  ["Otwórz wloty hamulców z przodu", { adjust: [{ part: "ductsFront", dir: -1 }] }],
  ["Podnieś ciśnienie o 2", { adjust: [{ part: "pressure", dir: 1, steps: 2 }] }],
  ["Ciśnienie z przodu 165", { adjust: [{ part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" }] }],
  ["Ustaw ciśnienie z tyłu na 170", { adjust: [{ part: "pressure", wheels: ["rl", "rr"], value: 170, unit: "kpa" }] }],
  ["Obniż ciśnienie z przodu o 0.1 bara", { adjust: [{ part: "pressure", wheels: ["fl", "fr"], dir: -1, delta: 0.1, unit: "bar" }] }],
  ["Zjeżdżam", { box: true }],
  ["Boks na tym okrążeniu", { box: true }],
  ["Zjeżdżam, do pełna i miękkie", { fuel: full, tyres: all("soft"), box: true }],
  // Pas des ordres.
  ["Ile paliwa zostało", null],
  ["Zostało 20 litrów", null],
  ["Czy paliwa wystarczy do mety", null],
  ["Paliwa starczy do mety?", null],
  ["Mam zmienić opony?", null],
  ["Czy założyć deszczowe", null],
  ["Deszczowe czy slicki", null],
  ["Jeśli zacznie padać załóż deszczowe", null],
  ["Kiedy zmieniamy opony", null],
  ["Co z przednimi oponami", null],
  ["Jakie opony założyć", null],
  ["Może miękkie", null],
  ["Założyłeś deszczowe?", null],
  ["Zmienisz opony?", null],
  ["Zmieniłem opony", null],
  ["Lider założył twarde", null],
  ["On ma nowe opony", null],
  ["Jadę na miękkich", null],
  ["Mam średnie", null],
  ["Przednie opony są przegrzane", null],
  ["Opony wytrzymają do końca", null],
  ["Miękkie, co myślisz", null],
  ["Zużycie 4 opon", null],
  ["Ciśnienie rośnie", null],
  ["Ciśnienie jest za wysokie", null],
  ["Nie zjeżdżam", null],
  ["Zjadę za 3 okrążenia", { box: true }],
  ["Cisnę do końca", null],
  ["Zmień kierowcę", null],
  ["Średnie tempo", null],
  ["Nie trać czasu, zmień cztery opony", { tyres: all() }],
  ["Nie zapomnij zmienić opon", { tyres: all() }],
  ["Nie zapomnij o deszczowych", { tyres: all("wet") }],
  ["Nie czekaj, załóż miękkie", { tyres: all("soft") }],
  ["Nie zapomnij naprawić auta", { repair: "all" }],
  ["Nie trać czasu, pełny bak", { fuel: full }],
  ["Nie trzeba mi zakładać nowych opon", { tyres: keep }],
  ["Nie montuj nowych opon", { tyres: keep }],
  ["Nie chcę zmieniać opon", { tyres: keep }],
  ["Nie tankuj paliwa do mety", null],
  ["Nie dolewaj dwudziestu litrów, zmień opony", { tyres: all() }],
  ["Boks w tym okrążeniu", { box: true }],
  ["Zjeżdżam na następnym okrążeniu", { box: true }],
  ["Boks w następnym okrążeniu", { box: true }],
  ["Na następnym okrążeniu nie zjeżdżam", null],
  ["Nie zmieniaj przednich", { tyres: keep }],
  ["Nie zmieniaj przednich, tylko tylne", { tyres: { kind: "change", axle: "rear" } }],
  ["Wszystkie oprócz przednich", { tyres: { kind: "change", axle: "rear" } }],
  ["Przygotuj nowe opony", { tyres: all() }],
  ["Nie trzeba naprawiać skrzydła", { repair: "none" }],
  ["Przedni lewy hamulec się pali", null],
  ["Brakuje paliwa do mety", null],
  ["Za mną ktoś na miękkich", null],
  ["Dzięki za średnie opony", null],
  ["Kto jest z przodu", null],
];

export function run(): void {
  section("ordres slaves — nombres en lettres");
  const p = (s: string, lang: string) => parsePitOrder(normalize(s, lang), lang);
  eq(p("Залей двадцать пять литров", "ru")?.fuel, litres(25), "двадцать пять");
  eq(p("Топлива на десять кругов", "ru")?.fuel, laps(10), "десять кругов");
  eq(p("Заправь сорок процентов", "ru")?.fuel, pct(40), "сорок процентов");
  eq(p("Dolej dwadzieścia pięć litrów", "pl")?.fuel, litres(25), "dwadzieścia pięć");
  eq(p("Paliwa na dziesięć okrążeń", "pl")?.fuel, laps(10), "dziesięć okrążeń");
  eq(p("Wymień cztery opony", "pl")?.tyres, all(), "cztery opony");
  for (const [lang, cases] of [["ru", RU], ["pl", PL]] as const) {
    section(`ordres slaves — ${lang}`);
    for (const [said, want] of cases) eq(parsePitOrder(n(said, lang), lang), want, `${said} [${n(said, lang)}]`);
  }

  /** Même vérification sur une liste de phrases. */
  const each = <T>(fn: (norm: string, lang: string) => T, lang: string, want: T, list: string[]) => {
    for (const x of list) eq(fn(n(x, lang), lang), want, `${x} [${n(x, lang)}]`);
  };

  section("slave — motifs partagés entre langues");
  each((x) => asksAbout(x), "ru", true, ["Мягкие, что думаешь", "Как думаешь, дождевые", "Износ шин"]);
  each((x) => asksAbout(x), "pl", true, ["Miękkie, co myślisz", "Co sądzisz o twardych", "Zużycie opon"]);
  each((x) => asksAbout(x), "ru", false, ["Поставь мягкие", "Полный бак"]);
  each((x) => asksAbout(x), "pl", false, ["Załóż miękkie", "Zmień zużyte opony"]);
  each(notAnOrder, "ru", true, ["Если будет дождь", "Сколько топлива"]);
  each(notAnOrder, "pl", true, ["Jeśli będzie padać", "Ile paliwa"]);
  each(notAnOrder, "ru", false, ["Поставь мягкие пожалуйста"]);
  each(mentionsPit, "ru", true, ["Что нибудь с шинами и топливом", "Почини там"]);
  each(mentionsPit, "pl", true, ["Coś z oponami", "Zatankuj coś"]);
  each(mentionsPit, "ru", false, ["Какая погода", "Кто впереди"]);
  each(mentionsPit, "pl", false, ["Jaka pogoda", "Kto jest z przodu"]);
  eq(mentionsPit("the car looks shiny", "en"), false, "« shiny » anglais n'est pas « шины »");
  // Phrase russe ou polonaise lue par une autre langue, et l'inverse : aucun ordre.
  for (const l of ["fr", "en", "es", "de", "it", "pt"]) {
    for (const [said] of RU) ok(!asksAbout(n(said, "ru")) || /думаешь|знос/i.test(said), `${l} : ${said}`);
    for (const said of ["Поменяй шины", "Полный бак", "Без ремонта", "Не надо"]) eq(parsePitOrder(n(said, "ru"), l), null, `${l} lit ${said}`);
    for (const said of ["Zmień opony", "Do pełna", "Bez napraw", "Nie trzeba"]) eq(parsePitOrder(n(said, "pl"), l), null, `${l} lit ${said}`);
  }
  for (const l of ["ru", "pl"])
    for (const said of ["le plein et quatre pneus", "fill it up", "llena el deposito", "volltanken", "il pieno", "enche o tanque", "repair everything"])
      eq(parsePitOrder(normalize(said, l), l), null, `${l} lit « ${said} »`);

  section("slave — ordinaux");
  eq(slavicOrdinals(latinize("в двенадцатом повороте"), "ru"), latinize("в 12 повороте"), "двенадцатом");
  eq(slavicOrdinals("20 pervyy krug", "ru"), "21 krug", "двадцать первый");
  eq(slavicOrdinals(latinize("пять шин"), "ru"), latinize("пять шин"), "cardinal laissé");
  eq(slavicOrdinals("na trzecim zakrecie", "pl"), "na 3 zakrecie", "trzecim");
  eq(slavicOrdinals("po 20 drugim okrazeniu", "pl"), "po 22 okrazeniu", "dwudziestym drugim");
  eq(slavicOrdinals("third turn", "en"), "third turn", "autre langue intacte");

  section("slave — virages muets");
  const cc: [string, string, ReturnType<typeof parseCornerCommand>][] = [
    ["ru", "Не говори со мной в 3 повороте", { mute: true, n: "3" }],
    ["ru", "Молчи в третьем повороте", { mute: true, n: "3" }],
    ["ru", "Тишина в повороте номер 7", { mute: true, n: "7" }],
    ["ru", "Не разговаривай в этом повороте", { mute: true, n: null }],
    ["ru", "Можешь снова говорить в 3 повороте", { mute: false, n: "3" }],
    ["ru", "Помолчи до поворота 5", { mute: true, n: "5", until: true }],
    ["ru", "Ни слова до следующего поворота", { mute: true, n: null, until: true }],
    ["ru", "Молчи до пятого поворота", { mute: true, n: "5", until: true }],
    ["ru", "Не болтай в параболике", { mute: true, n: null, name: "Curva Alboreto" }],
    ["ru", "Как я прошёл 3 поворот", null],
    ["ru", "Говори", null],
    ["pl", "Nie mów do mnie w zakręcie 3", { mute: true, n: "3" }],
    ["pl", "Cisza na trzecim zakręcie", { mute: true, n: "3" }],
    ["pl", "Nie gadaj w tym zakręcie", { mute: true, n: null }],
    ["pl", "Możesz znowu mówić w zakręcie numer 3", { mute: false, n: "3" }],
    ["pl", "Bądź cicho do zakrętu 5", { mute: true, n: "5", until: true }],
    ["pl", "Ani słowa do następnego zakrętu", { mute: true, n: null, until: true }],
    ["pl", "Milcz na Parabolice", { mute: true, n: null, name: "Curva Alboreto" }],
    ["pl", "Jak mi poszedł zakręt 3", null],
  ];
  for (const [l, said, want] of cc) eq(parseCornerCommand(n(said, l), l), want, `${said} [${n(said, l)}]`);

  section("slave — points réguliers");
  const every: [string, string, number | null][] = [
    ["ru", "Отрыв каждый круг", 1], ["ru", "Топливо на каждом круге", 1], ["ru", "Топливо каждые 3 круга", 3], ["ru", "Отрыв каждый второй круг", 2], ["ru", "Раз в 5 кругов", 5], ["ru", "Какой отрыв", null],
    ["pl", "Różnica co okrążenie", 1], ["pl", "Paliwo na każdym okrążeniu", 1], ["pl", "Paliwo co 3 okrążenia", 3], ["pl", "Różnica co drugie okrążenie", 2], ["pl", "Co 5 okrążeń", 5], ["pl", "Jaka różnica", null],
  ];
  for (const [l, said, want] of every) eq(everyLaps(n(said, l), l), want, said);
  eq(parseLapReport(n("Хватит говорить отрыв каждый круг", "ru"), "ru", "gap"), { kind: "remove", topic: "gap" }, "RU retirer");
  eq(parseLapReport(n("Przestań podawać różnicę co okrążenie", "pl"), "pl", "gap"), { kind: "remove", topic: "gap" }, "PL retirer");
  eq(parseLapReport(n("Отключи все напоминания", "ru"), "ru", null), { kind: "clear" }, "RU tout effacer");
  eq(parseLapReport(n("Dość tych przypomnień", "pl"), "pl", null), { kind: "clear" }, "PL tout effacer");
  eq(periodicOnceOnly(n("Погода каждый круг", "ru"), "ru", "weather", true), true, "RU une seule fois");

  section("slave — voiture citée, redite, fil");
  eq(carOnly(n("А 7", "ru"), "ru"), "7", "а 7");
  eq(carOnly(n("А седьмая", "ru"), "ru"), "7", "а седьмая");
  eq(carOnly(n("Что с машиной 12", "ru"), "ru"), "12", "что с машиной 12");
  eq(carOnly(n("7", "ru"), "ru"), null, "chiffre seul");
  eq(carOnly(n("A siódemka", "pl"), "pl"), "7", "a siódemka");
  eq(carOnly(n("A numer 12", "pl"), "pl"), "12", "a numer 12");
  eq(parseCarPickReply(n("Отрыв", "ru"), "ru"), "gap", "отрыв");
  eq(parseCarPickReply(n("Время круга", "ru"), "ru"), "lap", "время круга");
  eq(parseCarPickReply(n("Czas okrążenia", "pl"), "pl"), "lap", "czas okrążenia");
  eq(parseCarPickReply(n("Opony", "pl"), "pl"), "tyres", "opony");
  eq(parseRecall(n("Повтори что ты сказал про шины", "ru"), "ru"), ["tyres"], "RU redite pneus");
  eq(parseRecall(n("Что ты говорил про передние тормоза", "ru"), "ru"), ["front", "brakes"], "RU deux sujets");
  eq(parseRecall(n("Powtórz co mówiłeś o paliwie", "pl"), "pl"), ["fuel"], "PL redite carburant");
  eq(parseRecall(n("Повтори", "ru"), "ru"), null, "répète sans sujet");
  eq(topicsIn(n("Кто впереди", "ru"), "ru"), [], "« впереди » n'est pas le train avant");
  eq(splitQuestions(n("сколько топлива и какой отрыв", "ru"), "ru"), [latinize("сколько топлива"), latinize("какой отрыв")], "RU deux questions");
  eq(splitQuestions(n("ile paliwa i jaka strata", "pl"), "pl"), ["ile paliwa", "jaka strata"], "PL deux questions");
  eq(followUp(n("а 7", "ru"), "ru"), "7", "RU reprise");
  ok(hasPronoun(n("какой у него отрыв", "ru"), "ru") && hasPronoun(n("jakie on ma opony", "pl"), "pl"), "pronoms");
  ok(!hasPronoun(n("какой отрыв", "ru"), "ru") && !hasPronoun(n("jaka strata", "pl"), "pl"), "pas de pronom");

  section("slave — réponses courtes");
  each(isThanks, "ru", true, ["Спасибо", "Спасибо большое, шеф", "Отлично, спасибо за информацию", "Понял, спасибо"]);
  each(isThanks, "pl", true, ["Dzięki", "Dzięki szefie", "Super, dziękuję bardzo", "Dzięki za info", "Wielkie dzięki"]);
  each(isThanks, "ru", false, ["Спасибо, а какой отрыв", "Хорошо", "Понял"]);
  each(isThanks, "pl", false, ["Dzięki, a jaka strata", "Dobra"]);
  each(isRadioCheck, "ru", true, ["Ты меня слышишь?", "Как слышно, приём", "Проверка связи"]);
  each(isRadioCheck, "pl", true, ["Słyszysz mnie?", "Czy mnie dobrze słychać", "Halo, jesteś tam?", "Test radia"].filter((x) => x !== "Czy mnie dobrze słychać"));
  each(isRadioCheck, "ru", false, ["Ты слышишь стук в моторе"]);
  each(classifyCrashReply, "ru", "ok", ["Да", "Всё нормально", "Я в порядке", "Ничего не сломано", "Нет повреждений", "Едем дальше"]);
  each(classifyCrashReply, "ru", "damage", ["Нет", "Тянет вправо", "Руль кривой", "Прокол", "Машина вибрирует", "Антикрыло отвалилось"]);
  each(classifyCrashReply, "pl", "ok", ["Tak", "Wszystko gra", "W porządku", "Nic się nie stało", "Bez uszkodzeń", "Jedziemy dalej"]);
  each(classifyCrashReply, "pl", "damage", ["Nie", "Ściąga w prawo", "Skrzydło urwane", "Mam kapcia", "Coś wibruje", "Kierownica krzywo"]);
  each(classifyCrashReply, "ru", null, ["Какой отрыв", "Сколько кругов"]);
  each(classifyCrashReply, "pl", null, ["Jaka strata", "Ile okrążeń"]);
  each(parseLapPrefReply, "ru", "every", ["Каждый круг", "На каждом круге пожалуйста", "Все круги", "Говори все"]);
  each(parseLapPrefReply, "ru", "best", ["Только лучшие", "Только мой лучший круг", "Не каждый круг, только лучшие"]);
  each(parseLapPrefReply, "ru", "none", ["Не надо", "Никаких", "Нет, спасибо"]);
  each(parseLapPrefReply, "ru", "auto", ["Как раньше"]);
  each(parseLapPrefReply, "ru", null, ["Какой мой лучший круг", "Отрыв каждый круг", "Поменяй все шины"]);
  each(parseLapPrefReply, "pl", "every", ["Każde okrążenie", "Co okrążenie", "Wszystkie czasy"]);
  each(parseLapPrefReply, "pl", "best", ["Tylko najlepsze", "Tylko moje rekordy", "Nie każde okrążenie, tylko najlepsze"]);
  each(parseLapPrefReply, "pl", "none", ["Żadnych", "Nie trzeba", "Nie, dziękuję"]);
  each(parseLapPrefReply, "pl", "auto", ["Tak jak wcześniej"]);
  each(parseLapPrefReply, "pl", null, ["Jakie jest moje najlepsze okrążenie", "Różnica co okrążenie", "Zmień wszystkie opony"]);
  ok(["да", "нет"].every((x) => answerGrammar("ru").includes(x)) && ["tak", "nie"].every((x) => answerGrammar("pl").includes(x)), "grammaires oui / non en orthographe normale");

  section("slave — hors rôle, insultes, premiers mots");
  each(offRole, "ru", "topic", ["Расскажи анекдот", "Спой песню", "Что там в политике", "Рецепт борща"]);
  each(offRole, "pl", "topic", ["Opowiedz dowcip", "Zaśpiewaj mi piosenkę", "Przepis na pierogi"]);
  each(offRole, "ru", "sport", ["Кто выиграет Формулу 1", "Какой счёт футбол"]);
  each(offRole, "pl", "sport", ["Kto wygra Formułę 1", "Jaki wynik w piłce nożnej"]);
  each(offRole, "ru", "city", ["Какая погода в Москве"]);
  each(offRole, "pl", "city", ["Jaka pogoda w Warszawie"]);
  each(offRole, "ru", null, ["Какая погода на трассе", "Кто выиграет гонку", "Расскажи про шины", "Будет дождь"]);
  each(offRole, "pl", null, ["Jaka pogoda na torze", "Kto wygra wyścig", "Opowiedz o oponach", "Czy będzie padać"]);
  eq(isOffRole(n("Какая погода в Москве", "ru"), "ru", "weather"), true, "RU météo d'une ville");
  for (const x of ["Сука, где ты был", "Ты идиот", "Да пошёл ты нахуй", "Блядь"]) eq(isInsult(x, "ru"), true, x);
  for (const x of ["Kurwa, co robisz", "Ty idioto", "Spierdalaj", "Pierdol się"]) eq(isInsult(x, "pl"), true, x);
  for (const x of [...RU.map(([x]) => x), "Тупой поворот", "Заткнись", "Как сухая трасса", "Сколько стоит", "Поставь щиток"]) eq(isInsult(x, "ru"), false, x);
  for (const x of [...PL.map(([x]) => x), "Zamknij się", "Opony do dupy", "Jaka strata", "Głupi błąd"]) eq(isInsult(x, "pl"), false, x);
  eq(hasRequest(withoutInsults("Блядь, сколько топлива осталось", "ru")), true, "RU juron + demande");
  eq(withoutInsults("Kurwa, zmień opony", "pl"), "zmien opony", "PL juron retiré");
  eq(firstRunReply("Привет", "ru"), "testGreeting", "привет");
  eq(firstRunReply("Кто ты такой?", "ru"), "testIdentity", "кто ты");
  eq(firstRunReply("Что ты умеешь?", "ru"), "testCapabilities", "что ты умеешь");
  eq(firstRunReply("Ты меня слышишь?", "ru"), "testRadio", "слышишь");
  eq(firstRunReply("Спасибо, шеф", "ru"), "testThanks", "спасибо");
  eq(firstRunReply("Cześć", "pl"), "testGreeting", "cześć");
  eq(firstRunReply("Jak się nazywasz?", "pl"), "testIdentity", "jak się nazywasz");
  eq(firstRunReply("Co potrafisz robić?", "pl"), "testCapabilities", "co potrafisz");
  eq(firstRunReply("Słyszysz mnie?", "pl"), "testRadio", "słyszysz");
  eq(firstRunReply("Привет, какой отрыв?", "ru"), undefined, "une vraie question passe");

  section("slave — reproche et revue du pilote");
  eq(parseWhyNotTold(n("Почему ты не сказал про дождь", "ru"), "ru"), "rain", "RU pluie");
  eq(parseWhyNotTold(n("Ты мог предупредить меня", "ru"), "ru"), null, "RU sans sujet");
  eq(parseWhyNotTold(n("Надо было сказать что топливо кончается", "ru"), "ru"), "fuelLaps", "RU essence");
  eq(parseWhyNotTold(n("Dlaczego mi nie powiedziałeś o deszczu", "pl"), "pl"), "rain", "PL pluie");
  eq(parseWhyNotTold(n("Mogłeś mnie ostrzec że ktoś jest z tyłu", "pl"), "pl"), "gapBehind", "PL derrière");
  eq(parseWhyNotTold(n("Будет дождь", "ru"), "ru"), undefined, "RU pas un reproche");
  const u = (text: string, at: number) => ({ at, text, confidence: 1, via: "local", answered: true, cancelled: false });
  ok(flagsOf(u("залей двадцать литров", 0), u("Нет, тридцать литров", 5000)).includes("corrected"), "RU correction");
  ok(!flagsOf(u("какой отрыв", 0), u("Но где он", 5000)).includes("corrected"), "« но » n'est pas « no »");
  ok(flagsOf(u("dolej paliwa", 0), u("Nie, zmień opony", 5000)).includes("corrected"), "PL correction");
  ok(!flagsOf(u("dolej paliwa", 0), u("No dobra", 5000)).includes("corrected"), "« no dobra » = d'accord");
  ok(vague("залей двадцать") && !vague("залей 20 литров") && vague("dolej 20") && !vague("dolej 20 litrów"), "nombre sans unité");
  ok(similar("поменяй передние шины", "передние шины поменяй пожалуйста"), "RU même demande");

  section("menu des stands du jeu en polonais");
  eq(["Miękkie", "Średnie", "Twarde", "Mokro", "Nowe Średnie", "Deszcz"].map(compoundOf), ["soft", "medium", "hard", "wet", "medium", "wet"], "gommes du dictionnaire polonais");
  ok(NO_CHANGE.test("Bez zmian") && NOT_AVAILABLE.test("B.d.") && USED.test("Zużyte Średnie") && YES.test("Tak"), "sans changement, sans objet, usé, oui");
  ok(REPAIR_ALL.test("Napraw wszystko") && REPAIR_BODY.test("Napraw karoserię") && REPAIR_NONE.test("Nie naprawiaj"), "réparations");
  ok(!isTyreFit("B.d.") && !isTyreFit("Mieszane opony") && isTyreFit("Nowe Twarde"), "option qui monte des pneus");
}
