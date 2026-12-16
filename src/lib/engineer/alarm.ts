/**
 * Réveil radio (module pur) : « réveille-moi à 14 h 30 », « préviens-moi dans
 * 20 minutes » — utile en endurance pour un changement de pilote, un repas, une
 * relève. Heure de l'horloge du PC (pas du jeu).
 */

/** Une alarme posée : échéance en millisecondes epoch. */
export interface Alarm {
  at: number;
  /** Libellé lu à l'échéance (« 14 h 30 », « 20 minutes »). */
  label: string;
}

/**
 * Lit l'échéance dans une phrase normalisée (`router.normalize`) :
 * « a 14 h 30 », « 14 30 », « at 2 30 pm », « dans 20 minutes », « in 20 minutes ».
 * `now` en ms epoch. `null` si rien de lisible.
 */
export function parseAlarm(norm: string, now: number): Alarm | null {
  const n = ` ${norm} `;
  if (SLAVIC_WAKE.test(n)) return slavicAlarm(n, now);
  if (DUTCH_WAKE.test(n)) return dutchAlarm(n, now);
  const rel = / (?:dans|in|en|em|tra|fra|entro|zwischen|daqui a|dentro de|d aqui a) (\d{1,3}) ?(minutes?|min|minutos?|minuten?|minut[oi]|heures?|hours?|horas?|stunden?|or[ae]) /.exec(n);
  if (rel) {
    const v = Number(rel[1]);
    const hours = /^(h|ho|st|or)/.test(rel[2]);
    const ms = v * (hours ? 3_600_000 : 60_000);
    if (ms <= 0 || ms > 24 * 3_600_000) return null;
    return { at: now + ms, label: `${v} ${hours ? "h" : "min"}` };
  }
  const abs = / (\d{1,2}) ?(?:h|heures?|hours?|uhr|:)? ?(\d{2})? ?(am|pm)? /.exec(n);
  if (!abs) return null;
  // Exige un indice d'heure (« à », « at », « h », « uhr »…) pour ne pas lire n'importe quel nombre.
  if (!/ (a|at|um|alle|las|pour|for) \d| \d{1,2} ?(h|heures?|uhr|hours?) | \d{1,2} \d{2} /.test(n)) return null;
  let h = Number(abs[1]);
  const m = abs[2] ? Number(abs[2]) : 0;
  if (abs[3] === "pm" && h < 12) h += 12;
  if (abs[3] === "am" && h === 12) h = 0;
  if (h > 23 || m > 59) return null;
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return { at: d.getTime(), label: `${h} h ${String(m).padStart(2, "0")}` };
}

/** « Разбуди меня », « obudź mnie »… (déjà en lettres latines, sans accents). */
const SLAVIC_WAKE = / (razbudi\w*|budilnik\w*|napomni\w*|obudz|zbudz|budzik|przypomnij) /;

/** Heure ou délai en russe et en polonais (« через 20 минут », « o 14 30 », « za godzinę »). */
function slavicAlarm(n: string, now: number): Alarm | null {
  const ru = / (razbudi\w*|budilnik\w*|napomni\w*) /.test(n);
  const after = (min: number): Alarm | null => {
    if (min <= 0 || min > 24 * 60) return null;
    const hours = min % 60 === 0;
    return { at: now + min * 60_000, label: hours ? `${min / 60} ${ru ? "ч" : "godz."}` : `${min} ${ru ? "мин" : "min"}` };
  };
  if (/ (?:cherez (?:polchasa|pol chasa)|za pol godziny) /.test(n)) return after(30);
  if (/ (?:cherez poltora chasa|za poltorej godziny) /.test(n)) return after(90);
  const rel = / (?:cherez|za) (?:(\d{1,3}) )?(minut\w*|min|chas|chasa|chasov|godzin\w*)(?: (?:i )?(\d{1,2}) minut\w*)? /.exec(n);
  if (rel) {
    const v = Number(rel[1] ?? 1);
    return after(/^m/.test(rel[2]) ? v : v * 60 + Number(rel[3] ?? 0));
  }
  // « na 20 okrążeniu », « na 20 kruge » : un tour, pas une heure.
  const abs =
    / (?:v|o|na|k) (\d{1,2})(?:[.:](\d{2}))?(?! ?(?:krug|okrazen|kolk|povorot|zakre|minut))(?: (?:chas|chasa|chasov))?(?: (?:i )?(\d{1,2}))?(?: minut\w*)?(?= )/.exec(n);
  if (!abs) return null;
  let h = Number(abs[1]);
  const m = Number(abs[2] ?? abs[3] ?? 0);
  if (h < 12 && / (dnya|vechera|po poludniu|wieczorem) /.test(n)) h += 12;
  if (h === 12 && / (nochi|w nocy) /.test(n)) h = 0;
  if (h > 23 || m > 59) return null;
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return { at: d.getTime(), label: `${h}:${String(m).padStart(2, "0")}` };
}

/** « Maak me wakker », « wek me », « herinner me », « alarm om 14 uur ». */
const DUTCH_WAKE = / (?:wakker|wek|wekker|herinner|herinneren) | alarm (?:\w+ ){0,2}(?:om|over) \d/;

/**
 * Heure ou délai en néerlandais (« over 20 minuten », « om 14 uur 30 », « om half 3 »,
 * « om kwart voor 3 »). L'heure se dit sur 12 : « om 3 uur » vise la prochaine des deux,
 * sauf moment du jour précisé.
 */
function dutchAlarm(n: string, now: number): Alarm | null {
  const rel = / (?:over|binnen|na) (\d{1,3}) (minuten|minuut|min|uur|uren)(?: en (\d{1,2}) (?:minuten|minuut))? (?!(?:half |voor |over )?\d)/.exec(n);
  if (rel) {
    const min = Number(rel[1]) * (rel[2].startsWith("u") ? 60 : 1) + Number(rel[3] ?? 0);
    if (min <= 0 || min > 24 * 60) return null;
    return { at: now + min * 60_000, label: min % 60 === 0 ? `${min / 60} uur` : `${min} min` };
  }
  let h: number;
  let m = 0;
  // « Kwart voor 3 », « 10 over half 4 », « half 3 » (= 2 h 30).
  const spoken = / (?:(\d{1,2}|kwart) (?:minuten |minuut )?(over|voor) )?(half )?(\d{1,2}) /;
  const said = / (?:om|rond|tegen) (.*)$/.exec(n);
  const part = said ? spoken.exec(` ${said[1]} `) : null;
  if (part && part.index === 0 && (part[1] || part[3])) {
    const shift = part[1] ? (part[1] === "kwart" ? 15 : Number(part[1])) * (part[2] === "voor" ? -1 : 1) : 0;
    const total = 60 * Number(part[4]) - (part[3] ? 30 : 0) + shift;
    if (Number(part[4]) > 24 || total < 0) return null;
    h = Math.floor(total / 60) % 24;
    m = total % 60;
  } else {
    // « Om ronde 20 », « om 20 ronden » : des tours, pas une heure.
    const abs =
      / (?:om|rond|tegen) (\d{1,2})(?:\.(\d{2}))?(?! (?:ronde|minu|seconde|bocht))(?: uur)?(?: (?:en )?(\d{1,2})(?! (?:ronde|seconde)))?(?= )/.exec(n) ??
      / (\d{1,2})() uur(?: (\d{1,2}))?(?= )/.exec(n);
    if (!abs) return null;
    h = Number(abs[1]);
    m = Number(abs[2] || abs[3] || 0);
  }
  if (h > 23 || m > 59) return null;
  const late = / s (?:middags|avonds) /.test(n);
  const early = / s (?:ochtends|morgens|nachts) /.test(n);
  if (late && h < 12) h += 12;
  if (early && h === 12) h = 0;
  const next = (hour: number) => {
    const d = new Date(now);
    d.setHours(hour, m, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  };
  let at = next(h);
  if (!late && !early && h >= 1 && h <= 12 && next((h + 12) % 24) < at) {
    h = (h + 12) % 24;
    at = next(h);
  }
  return { at, label: `${h}:${String(m).padStart(2, "0")}` };
}

/** Alarmes en attente (une seule par échéance). */
export class AlarmClock {
  private list: Alarm[] = [];

  add(a: Alarm) {
    if (!this.list.some((x) => Math.abs(x.at - a.at) < 30_000)) this.list.push(a);
  }

  clear() {
    this.list = [];
  }

  get pending(): Alarm[] {
    return [...this.list];
  }

  /** Alarmes échues (retirées de la liste). */
  due(now: number): Alarm[] {
    const done = this.list.filter((a) => a.at <= now);
    this.list = this.list.filter((a) => a.at > now);
    return done;
  }
}
