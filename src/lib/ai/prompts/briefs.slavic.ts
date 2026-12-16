/**
 * Sujet d'une question ouverte et demande de détail en russe et en polonais (`briefs.ts`).
 * Comparés à la phrase normalisée, en lettres latines et entourée de blancs : chaque motif
 * prend un mot entier. Motifs russes écrits en cyrillique (`latinRx`), polonais sans accents.
 */

import { latinize } from "@/lib/latinize";

type Kind = "setup" | "rules" | "rivals" | "strategy" | "driving";

const rx = (ru: string, pl: string) => new RegExp(` (?:${latinize(ru)}|${pl}) `);

export const SLAVIC_KIND_RX: Record<Kind, RegExp> = {
  setup: rx(
    "сетап\\w*|настройк\\w*|настроить|антикрыл\\w*|прижимн\\w*|стабилизатор\\w*|пружин\\w*|амортизатор\\w*|развал\\w*|схождени\\w*|клиренс\\w*|дифференциал\\w*|баланс\\w* тормозов|тормозной баланс",
    "ustawieni\\w*|setupu|setupie|setupem|skrzydl\\w*|docisk\\w*|sprezyn\\w*|amortyzator\\w*|stabilizatory|stabilizatora|pochyleni\\w* kol|zbieznosc\\w*|przeswit\\w*|balans\\w* hamulcow",
  ),
  rules: rx(
    "штраф\\w*|границ\\w* трассы|лимит\\w* трассы|правил\\w*|регламент\\w*|флаг\\w*|сейфти кар\\w*|машин\\w* безопасности|проезд\\w* по боксам",
    "kary|kare|kar|kara za|limit\\w* toru|przepis\\w*|regulamin\\w*|flag[aeiy]|samochod\\w* bezpieczenstwa|przejazd\\w* przez boksy",
  ),
  rivals: rx(
    "номер\\w* \\d{1,3}|соперник\\w*|конкурент\\w*|впереди|передо мной|сзади|позади|за мной|лидер\\w*",
    "numer\\w* \\d{1,3}|rywal\\w*|przeciwnik\\w*|przede mna|przed mna|z przodu|za mna|z tylu|lidera|liderem|prowadzac\\w*",
  ),
  strategy: rx(
    "стратеги\\w*|бокс\\w*|пит|пит стоп\\w*|остановк\\w*|стинт\\w*|топлив\\w*|бензин\\w*|энерги\\w*|шины|шин|шинах|шинами|резин\\w*|андеркат\\w*|оверкат\\w*|дотян\\w*|хватит|доехать|финиш\\w*|бак|баке",
    "taktyk\\w*|(?:jaka|nasza|moja|inna) strategi\\w*|boks\\w*|pit stopu|zjechac|zjazd\\w*|postoj\\w*|stintu|stincie|paliw\\w*|benzyn\\w*|energi[aei]|opony|opon|oponach|oponami|mety|mecie|dojade|dojechac|wystarczy|zbiornik\\w*|tankowa\\w*",
  ),
  driving: rx(
    "тормоз\\w*|торможени\\w*|траектори\\w*|апекс\\w*|поворот\\w*|скорост\\w*|занос\\w*|заносит|сносит|недостаточн\\w* поворачиваемост\\w*|избыточн\\w* поворачиваемост\\w*|буксу\\w*|пробуксов\\w*|блокиру\\w*|пилотаж\\w*|теряю|потер\\w*|медленн\\w*",
    "hamowa\\w*|hamuj\\w*|hamulc\\w*|lini[aei]|szczyt\\w*|zakret\\w*|predkosc\\w*|podsterown\\w*|nadsterown\\w*|zarzuca|slizga\\w*|buksuj\\w*|blokuj\\w*|trace|jazd[ayzi]\\w*|wolniej|wolny",
  ),
};

export const SLAVIC_DETAIL_RX = rx(
  "объясни\\w*|подробн\\w*|детальн\\w*|в деталях|почему|отчего|расскажи",
  "wyjasnij|wyjasnic|wytlumacz|szczegolow\\w*|szczegoly|dokladniej|dlaczego|czemu|opowiedz",
);
