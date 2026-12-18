/**
 * Coach par virage — restitution vocale (COACH-LIVE-SPEC.md §1/§9, P2.2).
 *
 * Démarre le **service coach autonome** (moteur de mesure + diagnostic, abonné au
 * flux `live-data` brut) et prononce les conseils que le service laisse passer :
 * un diagnostic qui a franchi sa **fenêtre de délivrance** (§1 : fenêtre calme +
 * fraîcheur) et l'**anti-spam** (§9). Le texte vient des gabarits i18n éditables
 * (`live.vCorner*`, groupe `corners` de la modale d'annonces), interpolés avec le
 * numéro de virage et l'unique chiffre du format radio (§1.2).
 *
 * Monté une seule fois (App.tsx), à côté de `useSpotter`/`useCoachVoice`. Tourne
 * si la voix est active (`voiceAnnouncements`, raccourci Mute) **ou** si le widget
 * « Coach virage » est affiché : voix coupée, il écrit dans le widget sans parler.
 * Ni l'un ni l'autre : le service s'arrête (aucun travail de fond inutile).
 * Priorité `coach` → ne coupe jamais le spotter.
 */

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { emit } from "@tauri-apps/api/event";
import { useAppStore } from "@/stores/app";
import { useOverlaysStore } from "@/stores/overlays";
import { isTauri } from "@/lib/api";
import { speak, prewarmSpeech, clearSpeechCache } from "@/lib/voice";
import { getSharedTone, PUSH_SUFFIXES } from "@/lib/engineer/tone";
import { VariantPicker, splitVariants } from "@/lib/engineer/variants";
import {
  startCoachService,
  stopCoachService,
  onCoachSpeak,
  coachTipUnsaid,
  onCoachPredict,
  onPredictTargets,
  onCoachReport,
  onCoachRecall,
  onCoachDrillVerdict,
  onCoachStint,
  onCoachRisk,
  onCoachLine,
  setDrillMode,
  setStintMode,
  setRiskMode,
  setCoachStrictLimits,
  setCoachConditionsNote,
  onCoachConditions,
  setCoachSilenceNote,
  onCoachSilence,
  setCoachPresence,
  setCoachMutedCodes,
  coachCornerEvent,
  type CoachCornerEvent,
} from "@/lib/coach";
import { cornerNamer } from "@/lib/engineer/cornerVoice";
import { mutedTipCodes } from "@/lib/coach/tipFamilies";
import { radioLog } from "@/lib/engineer/radioFeedback";
import { engineer } from "@/lib/engineer/state";
import { rowAmount, rowPhraseKey } from "@/lib/coach/conditionsDiff";

/**
 * Numéro officiel (et nom) du virage à la place du numéro du coach, quand le
 * circuit a une fiche officielle qui colle au tracé (réglage « noms de virages »).
 */
function withCornerName<T extends { corner_uid: string; vars: Record<string, string | number> }>(msg: T): T {
  if (!useAppStore.getState().radioExtras.cornerNames || !("n" in msg.vars)) return msg;
  const label = cornerNamer.forUid(msg.corner_uid);
  return label ? { ...msg, vars: { ...msg.vars, n: label } } : msg;
}

/** TTL vocal étendu du débrief (§11) : plusieurs phrases → ne pas couper trop tôt. */
const REPORT_TTL_MS = 15000;

export function useCornerCoach() {
  const { t, i18n } = useTranslation();
  // Le coach tourne si la voix est active OU si le widget « Coach virage » est
  // affiché (voix coupée : il écrit dans le widget sans parler).
  const voice = useAppStore((s) => s.voiceAnnouncements);
  const widgetOn = useOverlaysStore((s) => s.cfg.masterEnabled && !!s.cfg.overlays.cornercoach?.enabled);
  const enabled = voice || widgetOn;
  const drillMode = useAppStore((s) => s.coachDrill);
  const stintMode = useAppStore((s) => s.coachStint);
  const riskMode = useAppStore((s) => s.coachRisk);
  const strictLimits = useAppStore((s) => s.coachStrictLimits);
  const conditionsNote = useAppStore((s) => s.coachConditionsNote);
  const silenceNote = useAppStore((s) => s.coachSilenceNote);
  const presence = useAppStore((s) => s.coachPresence);
  const mutedTips = useAppStore((s) => s.coachMutedTips);

  // Refs « vivantes » : le handler de délivrance est enregistré une seule fois
  // mais doit lire la langue / les traductions courantes (comme `useSpotter`).
  const tRef = useRef(t);
  const langRef = useRef(i18n.language);
  tRef.current = t;
  langRef.current = i18n.language;
  // Formulations « A | B | C » : une variante par annonce, jamais deux fois de
  // suite la même pour un même message (comme l'ingénieur).
  const variantsRef = useRef(new VariantPicker());

  useEffect(() => {
    if (!enabled || !isTauri()) return;
    let disposed = false;
    // Voix coupée mais widget « Coach virage » affiché : le coach tourne, écrit dans
    // le widget et ne parle pas. Relu à chaque message (la voix a pu changer).
    const voiceOn = () => useAppStore.getState().voiceAnnouncements;
    const picker = variantsRef.current;
    picker.reset();
    const say = (suffix: string, vars?: Record<string, unknown>) =>
      picker.pick(suffix, tRef.current(`live.${suffix}`, vars));
    // Sortie voix commune à tous les canaux du coach : régime radio du pilote
    // (« tais-toi pour 3 tours », « on se bat »…), puis revue radio — chaque annonce est
    // journalisée sous sa propre clé, sinon « inutile » tombait sur un autre conseil.
    // Faux = rien dit ni affiché.
    const sayOut = (text: string, code: string, opts: { ttl?: number; always?: boolean } = {}): boolean => {
      const { coachMutedTips, coachTipsOff } = useAppStore.getState();
      if (mutedTipCodes(coachMutedTips).has(code)) return false;
      // Voix coupée, ou conseils coupés dans le menu des annonces : le widget seul.
      if (!voiceOn() || coachTipsOff) return true;
      if (!engineer.policy.coachAllowed()) return false;
      if (opts.always) radioLog.coachNote(code, text);
      else if (!radioLog.coachSay(code, text)) return false;
      speak(text, langRef.current, "coach", opts.ttl);
      return true;
    };

    // Abonnement synchrone (avant le démarrage async du service) → aucun message
    // manqué entre `startCoachService()` et l'installation du listener.
    const off = onCoachSpeak((raw) => {
      if (disposed) return;
      const msg = withCornerName(raw);
      // Arbitre de ton : un « pousse » (grip inexploité, trop lent à l'apex…)
      // se tait si le carburant, un pneu ou la mécanique commandent de gérer.
      if (PUSH_SUFFIXES.has(msg.suffix) && getSharedTone() === "prudent") return coachTipUnsaid(raw);
      const base = say(msg.suffix, msg.vars);
      if (!base) return coachTipUnsaid(raw);
      // Coach rigoureux : la 1ʳᵉ fois qu'un conseil est dit, on annonce qu'on va
      // vérifier son effet sur les prochains passages.
      const text = msg.follow ? `${base} ${say("vCornerWatching")}` : base;
      // Revue radio : le conseil est notable comme une annonce ; une famille
      // jugée surtout inutile ou fausse devient plus rare (jamais un positif).
      // Non dit (régime, famille jugée inutile) : le coach l'oublie, pas de verdict dessus.
      if (!sayOut(text, msg.kind, { always: msg.positive })) return coachTipUnsaid(raw);
      // Miroir visuel (P2.3) : le widget overlay `cornercoach` affiche le même
      // conseil + le détail chiffré exact que la voix n'énonce pas (§1.2). Porte
      // aussi les retours positifs §1.4 (`positive` → styling « validé »).
      void emit("coach-corner", coachCornerEvent(msg, text, cornerNamer.numberForUid(raw.corner_uid)));
    });

    // Callouts prédictifs Découverte (§8, P3.3) : repère ApexPoints prononcé avant
    // le freinage, joué depuis le tampon **pré-synthétisé** (aucune latence Piper).
    const offPredict = onCoachPredict((msg) => {
      if (disposed) return;
      const text = say(msg.suffix, msg.vars);
      if (!text) return;
      if (!sayOut(text, "predict", { always: true })) return;
      // Miroir widget : code `predict` (styling « repère à venir » côté overlay).
      const ev: CoachCornerEvent = {
        text,
        corner: msg.corner,
        code: "predict",
        magnitude: 0,
        unit: "",
        sign: 0,
        positive: false,
      };
      void emit("coach-corner", ev);
    });

    // (Re)calcul des cibles → pré-synthèse Piper des textes fixes au chargement du
    // combo (§8) : le callout jouera ensuite dans sa fenêtre « ≥ 2 s avant ».
    const offTargets = onPredictTargets((targets) => {
      if (disposed) return;
      // Chaque variante est pré-synthétisée : le callout dira l'une d'elles.
      const texts = targets.flatMap((tg) => splitVariants(tRef.current(`live.${tg.suffix}`, tg.vars)));
      if (voiceOn()) void prewarmSpeech(texts, langRef.current, "coach");
    });

    // Débrief de relais (§11, P4.1) : rapport « 1+1+1 » (progrès / chantier / cap).
    // Prononcé d'un bloc (TTL étendu) ; miroir widget = texte multi-lignes, badge
    // ancré sur le virage-chantier (code `report`).
    const offReport = onCoachReport((report) => {
      if (disposed) return;
      const texts = report.lines
        .map((l) => {
          if (!l.parts) return say(l.suffix, l.vars);
          const what = l.parts.map((p) => tRef.current(`live.${p.suffix}`, p.vars)).join(", ");
          return say(l.suffix, { ...l.vars, what });
        })
        .filter(Boolean);
      if (!texts.length) return;
      if (!sayOut(texts.join(" "), "report", { ttl: REPORT_TTL_MS, always: true })) return;
      const chantier = report.lines.find((l) => l.kind === "chantier");
      const ev: CoachCornerEvent = {
        text: texts.join("  •  "),
        corner: chantier?.corner ?? 0,
        code: "report",
        magnitude: 0,
        unit: "",
        sign: 0,
        positive: false,
      };
      void emit("coach-corner", ev);
    });

    // Conditions de la réf vs maintenant : « une partie de l'écart vient de là ».
    // Une phrase (verdict + jusqu'à trois écarts), miroir widget en style débrief.
    const offConditions = onCoachConditions((diff) => {
      if (disposed) return;
      const tr = tRef.current;
      const items = diff.rows
        .slice(0, 3)
        .map((r) => tr(`live.${rowPhraseKey(r)}`, { n: rowAmount(r) }));
      if (!items.length || diff.verdict === "none") return;
      const list =
        items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")}${tr("live.vCondAnd")}${items[items.length - 1]}`;
      const text = say(`vCond_${diff.verdict}`, { list });
      if (!text) return;
      if (!sayOut(text, "conditions", { ttl: REPORT_TTL_MS, always: true })) return;
      const ev: CoachCornerEvent = {
        text,
        corner: 0,
        code: "report",
        magnitude: 0,
        unit: "",
        sign: 0,
        positive: false,
      };
      void emit("coach-corner", ev);
    });

    // Silence motivé : après deux tours sans conseil, le coach dit pourquoi (une fois).
    const offSilence = onCoachSilence((why) => {
      if (disposed) return;
      const text = say(`vSilence_${why}`);
      if (!text) return;
      if (!sayOut(text, "silence", { always: true })) return;
      const ev: CoachCornerEvent = { text, corner: 0, code: "report", magnitude: 0, unit: "", sign: 0, positive: false };
      void emit("coach-corner", ev);
    });

    // Verdict de drill (§8, P4.2) : retour à chaque passage sur un virage travaillé
    // (propre / série verte, ou le diagnostic chiffré). Réactif (TTL nominal).
    const offDrill = onCoachDrillVerdict((msg) => {
      if (disposed) return;
      const text = say(msg.suffix, msg.vars);
      if (!text) return;
      if (!sayOut(text, msg.code)) return;
      const ev: CoachCornerEvent = {
        text,
        corner: msg.corner,
        code: msg.code,
        magnitude: msg.magnitude,
        unit: msg.unit,
        sign: msg.sign,
        positive: msg.clean, // passage propre → styling « validé » (vert)
      };
      void emit("coach-corner", ev);
    });

    // Conseils de stint (§12, P5.3) : dérive de la vitesse de passage (pneus qui
    // fatiguent), lift & coast (carburant ou énergie juste). Canal `coach`,
    // gabarits i18n éditables (groupe `corners`) ; miroir widget (code dédié).
    const offStint = onCoachStint((adv) => {
      if (disposed) return;
      const text = say(adv.suffix, adv.vars);
      if (!text) return;
      if (!sayOut(text, adv.kind)) return;
      const ev: CoachCornerEvent = {
        text,
        corner: adv.corner,
        code: adv.kind,
        magnitude: adv.magnitude,
        unit: adv.unit,
        sign: 0,
        positive: false,
      };
      void emit("coach-corner", ev);
    });

    // Trajectoire (corde manquée, piste inutilisée en sortie) : canal `coach`, même
    // forme que les conseils de relais ; miroir widget avec l'écart exact en mètres.
    const offLine = onCoachLine((raw) => {
      if (disposed) return;
      const adv = withCornerName(raw);
      const text = say(adv.suffix, adv.vars);
      if (!text) return;
      if (!sayOut(text, adv.kind)) return;
      const ev: CoachCornerEvent = {
        text,
        corner: adv.corner,
        code: adv.kind,
        magnitude: adv.magnitude,
        unit: adv.unit,
        sign: 0,
        positive: false,
      };
      void emit("coach-corner", ev);
    });

    // Coaching du risque + cible de classe (§12, P5.4) : coupures de piste répétées
    // (« pas rentable ») et écart de secteur vs le meilleur de ta classe. Canal `coach`.
    const offRisk = onCoachRisk((adv) => {
      if (disposed) return;
      // Arbitre de ton : pas de « vise là » quand une contrainte impose de gérer.
      if (PUSH_SUFFIXES.has(adv.suffix) && getSharedTone() === "prudent") return;
      const text = say(adv.suffix, adv.vars);
      if (!text) return;
      if (!sayOut(text, adv.kind)) return;
      const ev: CoachCornerEvent = {
        text,
        corner: adv.corner,
        code: adv.kind,
        magnitude: adv.magnitude,
        unit: adv.unit,
        sign: 0,
        positive: false,
      };
      void emit("coach-corner", ev);
    });

    // Rappel inter-sessions (§11, P4.1) : « la dernière fois, ton chantier était le
    // virage N » au 1ᵉʳ virage d'un combo connu (code `recall`).
    const offRecall = onCoachRecall((line) => {
      if (disposed) return;
      const text = say(line.suffix, line.vars);
      if (!text) return;
      if (!sayOut(text, "recall", { always: true })) return;
      const ev: CoachCornerEvent = {
        text,
        corner: line.corner,
        code: "recall",
        magnitude: 0,
        unit: "",
        sign: 0,
        positive: false,
      };
      void emit("coach-corner", ev);
    });

    void startCoachService();

    return () => {
      disposed = true;
      off();
      offPredict();
      offTargets();
      offReport();
      offConditions();
      offSilence();
      offRecall();
      offDrill();
      offStint();
      offRisk();
      offLine();
      stopCoachService();
      clearSpeechCache("coach"); // libère les callouts du combo, sans toucher à ceux de l'ingénieur
    };
  }, [enabled]);

  // Mode Drill (§8/§11, P4.2) : reflète l'interrupteur Config dans le service. Actif
  // seulement quand le coach tourne (voix ou widget) ; le service reprend son nominal à la coupure.
  useEffect(() => {
    setDrillMode(enabled && isTauri() ? drillMode : false);
  }, [enabled, drillMode]);

  // Coaching de stint (§12, P5.3) : reflète l'interrupteur Config dans le service.
  // Actif seulement quand le coach tourne ; à la coupure, le relais courant est oublié.
  useEffect(() => {
    setStintMode(enabled && isTauri() ? stintMode : false);
  }, [enabled, stintMode]);

  // Silence motivé : reflète Config.
  useEffect(() => {
    setCoachSilenceNote(silenceNote);
  }, [silenceNote]);

  // Conditions de la réf comparées à maintenant : reflète Config.
  useEffect(() => {
    setCoachConditionsNote(conditionsNote);
  }, [conditionsNote]);

  // Tours suspects (coupures de piste) écartés des références : reflète Config.
  useEffect(() => {
    setCoachStrictLimits(strictLimits);
  }, [strictLimits]);

  // Niveau de présence du coach en roulant : reflète le choix Config.
  useEffect(() => {
    setCoachPresence(presence);
  }, [presence]);

  // Conseils coupés un à un (menu « Ce que dit ton ingénieur ») : reflète Config.
  useEffect(() => {
    setCoachMutedCodes(mutedTipCodes(mutedTips));
  }, [mutedTips]);

  // Coaching du risque + cible de classe (§12, P5.4) : reflète l'interrupteur Config.
  useEffect(() => {
    setRiskMode(enabled && isTauri() ? riskMode : false);
  }, [enabled, riskMode]);
}
