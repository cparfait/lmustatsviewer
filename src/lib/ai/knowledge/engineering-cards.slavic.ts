/**
 * Fiches d'ingénieur en russe et en polonais : mots-clés et phrase radio, par id de
 * fiche (`engineering-cards.ts`). Mots-clés russes en cyrillique, ramenés en lettres
 * latines à la fusion ; polonais déjà sans accents. Mot seul = début de mot, mot
 * composé = suite exacte (d'où les formes déclinées écrites une à une).
 */

export interface SlavicCard {
  keywordsRu: string[];
  keywordsPl: string[];
  ru?: string;
  pl?: string;
}

export const SLAVIC_CARDS: Record<string, SlavicCard> = {
  understeer_entry: {
    keywordsRu: ["недостаточная поворачиваемость", "недостаточную поворачиваемость", "недостаточной поворачиваемости", "недостаточной поворачиваемостью", "андерстир", "недоворачив", "плужит", "не поворачивает", "не хочет поворачивать", "снос передка", "сносит перед", "сносит передок", "снос передней оси", "сносит морду"],
    keywordsPl: ["podsterown", "nie skreca", "nie chce skrecac", "nie chce skrecic", "wypycha przod", "ucieka przod", "przod ucieka", "plynie przod"],
    ru: "Недостаточная поворачиваемость на входе: плавнее отпускай тормоз, чтобы нагрузить перед, и заходи чуть медленнее. По настройкам поможет передний стабилизатор мягче на один щелчок.",
    pl: "Podsterowność na wejściu: łagodniej odpuszczaj hamulec, żeby dociążyć przód, i wjeżdżaj trochę wolniej. W ustawieniach pomoże przedni stabilizator o jeden klik bardziej miękki.",
  },
  oversteer_exit: {
    keywordsRu: ["избыточная поворачиваемость на выходе", "заносит на выходе", "занос на выходе", "срывает на выходе", "срывает зад на выходе", "зад срывает на выходе", "буксу", "пробуксов", "оверстир на выходе"],
    keywordsPl: ["nadsterownosc na wyjsciu", "zarzuca na wyjsciu", "tyl ucieka na wyjsciu", "ucieka tyl na wyjsciu", "zrywa tyl na wyjsciu", "buksuj", "mieli kolami"],
    ru: "Избыточная поворачиваемость на выходе: открывай газ плавнее и выпрямляй руль до полного газа. Если не проходит, добавь один щелчок трекшн-контроля.",
    pl: "Nadsterowność na wyjściu: dodawaj gazu łagodniej i wyprostuj kierownicę przed pełnym gazem. Jeśli to nie mija, podnieś kontrolę trakcji o jeden klik.",
  },
  oversteer_entry: {
    keywordsRu: ["избыточная поворачиваемость на входе", "заносит на входе", "занос на входе", "заносит на торможении", "заносит при торможении", "нестабильна на торможении", "нестабильная на торможении", "нестабильно на торможении", "нестабильна при торможении", "срывает зад на торможении", "зад срывает на торможении", "оверстир на входе"],
    keywordsPl: ["nadsterownosc na wejsciu", "zarzuca na wejsciu", "zarzuca przy hamowaniu", "tyl ucieka na wejsciu", "tyl ucieka przy hamowaniu", "ucieka tyl przy hamowaniu", "niestabilny przy hamowaniu", "niestabilne przy hamowaniu", "niestabilny na hamowaniu", "niestabilne na hamowaniu"],
    ru: "Нестабильно на торможении: сдвинь баланс тормозов на полпункта вперёд и спокойнее переключайся вниз. Тормози на прямых колёсах, потом поворачивай.",
    pl: "Niestabilnie przy hamowaniu: przesuń balans hamulców o pół punktu do przodu i spokojniej redukuj biegi. Hamuj na wprost, dopiero potem skręcaj.",
  },
  tyre_temp_spread: {
    keywordsRu: ["развал", "внутренняя температура", "наружная температура", "температура внутри", "температура снаружи", "разница температур", "разницу температур", "разброс температур"],
    keywordsPl: ["pochylenie kol", "pochylenia kol", "kat pochylenia", "temperatura wewnetrzna", "temperatura zewnetrzna", "temperatura wewnatrz", "temperatura na zewnatrz", "roznica temperatur", "roznice temperatur"],
    ru: "Смотри разницу по шине: внутри намного горячее, значит, развала слишком много; центр горячее краёв, давление слишком высокое; края горячее, давления мало.",
    pl: "Patrz na różnicę w oponie: strona wewnętrzna dużo gorętsza, za duże pochylenie; środek gorętszy niż brzegi, za wysokie ciśnienie; brzegi gorętsze, za niskie.",
  },
  rain_driving: {
    keywordsRu: ["дожд", "мокр", "сыро", "влажн", "аквапланир", "лужи"],
    keywordsPl: ["deszcz", "mokr", "wilgotn", "akwaplan", "kaluz"],
    ru: "В дождь: уходи с накатанной траектории, она скользкая; не трогай поребрики и разметку, тормози раньше и по прямой, всё делай очень плавно.",
    pl: "W deszczu: zjedź z nagumowanej linii, jest śliska; omijaj krawężniki i malowane linie, hamuj wcześniej i na wprost, wszystko rób bardzo płynnie.",
  },
  fuel_saving: {
    keywordsRu: ["экономи", "сэкономи", "беречь топливо", "сберечь топливо", "накатом"],
    keywordsPl: ["oszczedz", "oszczedn", "zaoszczedz", "odpuszczac gaz", "odpuscic gaz"],
    ru: "Чтобы экономить: отпускай газ чуть раньше точки торможения в конце длинных прямых и раньше переключайся вверх. Скорость в поворотах сохраняй.",
    pl: "Żeby oszczędzać: odpuszczaj gaz trochę przed punktem hamowania na końcu długich prostych i wcześniej wrzucaj wyższy bieg. Prędkość w zakrętach utrzymuj.",
  },
  cold_tyres_outlap: {
    keywordsRu: ["холодные шины", "холодных шин", "холодных шинах", "холодная резина", "холодной резине", "шины холодные", "резина холодная", "круг выезда", "выездной круг", "прогрев", "прогреть", "греть шины"],
    keywordsPl: ["zimne opony", "zimnych opon", "zimnych oponach", "opony zimne", "opony sa zimne", "okrazenie wyjazdowe", "okrazeniu wyjazdowym", "dogrzac", "rozgrzac", "rozgrzew"],
    ru: "Шины холодные: первые два круга аккуратно, без поребриков и резкого газа, и тормози чуть раньше, тормоза тоже холодные.",
    pl: "Zimne opony: pierwsze dwa okrążenia delikatnie, bez krawężników i gwałtownego gazu, i hamuj trochę wcześniej, hamulce też są zimne.",
  },
  traffic_multiclass: {
    keywordsRu: ["трафик", "обгон", "обогна", "обойти", "круговые", "круговых", "отстающ", "быстрее сзади", "быстрый класс"],
    keywordsPl: ["wyprzedz", "dublowa", "maruder", "w ruchu", "duzy ruch", "ruch na torze", "szybszy z tylu", "szybsza klasa"],
    ru: "Трафик: едь предсказуемо и держи траекторию, когда подходит более быстрый класс. Медленных обгоняй на прямой, а не на торможении.",
    pl: "Ruch: jedź przewidywalnie i trzymaj swoją linię, gdy dojeżdża szybsza klasa. Wolniejszych wyprzedzaj na prostej, nie na hamowaniu.",
  },
  brake_bias: {
    keywordsRu: ["баланс тормозов", "балансом тормозов", "тормозной баланс", "блокиру", "блокировк"],
    keywordsPl: ["balans hamulcow", "balansem hamulcow", "balansu hamulcow", "blokuj", "blokowan"],
  },
  undercut_overcut: {
    keywordsRu: ["андеркат", "оверкат", "заехать раньше", "остаться на трассе"],
    keywordsPl: ["podciecie", "zjechac wczesniej", "zostac na torze"],
  },
  tyre_pressure_lmu: {
    keywordsRu: ["давлени"],
    keywordsPl: ["cisnieni"],
  },
};
