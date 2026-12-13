/**
 * Lecture à voix haute des fenêtres (règle du 2026-12-13, D-66) : toute fenêtre bâtie sur
 * `ModalCard` (`components/ui/modal.tsx`) lit son titre et son texte à l'ouverture, avec la
 * voix locale de l'app (Piper / voix système, `announceLocal`), dans la langue de l'interface.
 * Un bouton haut-parleur dans l'en-tête coupe le son ; ce choix vaut pour toutes les fenêtres
 * et est retenu d'un lancement à l'autre. La lecture s'arrête à la fermeture.
 */

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import i18n from "i18next";
import { announceLocal, cancelSpeech, onSpeechEvent } from "@/lib/voice";

const MUTED_KEY = "lmusv.modalSpeech.muted";
/** Au-delà, la lecture s'arrête à la fin de la phrase en cours (une fenêtre n'est pas un livre). */
const MAX_CHARS = 700;

const listeners = new Set<() => void>();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

let muted = readMuted();

export function isModalSpeechMuted(): boolean {
  return muted;
}

export function setModalSpeechMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem(MUTED_KEY, next ? "1" : "0");
  } catch {
    /* stockage indisponible : le choix vaut pour cette visite */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useModalSpeechMuted(): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(subscribe, isModalSpeechMuted, isModalSpeechMuted);
  return [value, setModalSpeechMuted];
}

/** Texte lisible d'une fenêtre : ni boutons, ni champs, ni icônes, ni ce qui est marqué `data-no-speech`. */
export function modalSpeechText(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll(
      "button, input, select, textarea, svg, canvas, img, [role='button'], [aria-hidden='true'], .sr-only, [data-no-speech]",
    )
    .forEach((n) => n.remove());
  // Titres jamais lus (demande de Cris), sauf ceux marqués `data-speak-title` (installation d'un mod).
  clone.querySelectorAll("h1, h2").forEach((h) => {
    if (!h.closest("[data-speak-title]")) h.remove();
  });
  // Blocs → fin de phrase, pour que la voix marque une pause entre titre, sous-titre, paragraphes.
  clone.querySelectorAll("h1, h2, h3, h4, p, li, dt, dd, label, tr").forEach((n) => {
    const s = n.textContent?.trim() ?? "";
    if (s && !/[.!?:…]$/.test(s)) n.append(". ");
    else n.append(" ");
  });
  const text = (clone.textContent ?? "").replace(/\s+/g, " ").replace(/(\s*\.\s*){2,}/g, ". ").trim();
  if (text.length <= MAX_CHARS) return text;
  const cut = text.slice(0, MAX_CHARS);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 80 ? cut.slice(0, end + 1) : cut;
}

/**
 * Lit la fenêtre `el` à l'ouverture, puis à chaque changement de titre (guides pas à pas).
 * S'arrête à la fermeture ou au clic sur « couper le son » ; relit quand on le rallume.
 */
export function useModalSpeech(el: HTMLElement | null, enabled = true) {
  const [isMuted] = useModalSpeechMuted();
  /** Texte en cours de lecture ou en file, tant qu'il n'est pas fini. */
  const pending = useRef<string | null>(null);
  const lastTitle = useRef<string | null>(null);

  const stop = useCallback(() => {
    if (pending.current === null) return;
    pending.current = null;
    // Garde les alertes critiques de l'ingénieur : seule la lecture de la fenêtre est coupée.
    cancelSpeech({ keepCritical: true });
  }, []);

  const read = useCallback(() => {
    if (!el || isModalSpeechMuted()) return;
    const text = modalSpeechText(el);
    if (!text) return;
    stop();
    pending.current = text;
    announceLocal(text, i18n.language || "fr");
  }, [el, stop]);

  // Fin de lecture : plus rien à couper à la fermeture (une annonce suivante reste intacte).
  useEffect(
    () =>
      onSpeechEvent((e) => {
        if (e.type === "end" && pending.current !== null && e.text === pending.current) pending.current = null;
      }),
    [],
  );

  useEffect(() => {
    if (!enabled || isMuted || !el) {
      stop();
      return;
    }
    // Laisse le contenu se poser (données chargées, traductions) avant de lire.
    // Titre visible : les guides empilent toutes leurs étapes, les cachées en `aria-hidden`.
    const visibleTitle = () =>
      Array.from(el.querySelectorAll("h2"))
        .filter((h) => !h.closest("[aria-hidden='true']"))
        .map((h) => h.textContent ?? "")
        .join("|");
    const first = window.setTimeout(() => {
      lastTitle.current = visibleTitle();
      read();
    }, 300);
    let again: number | undefined;
    const obs = new MutationObserver(() => {
      const title = visibleTitle();
      if (title === lastTitle.current) return;
      lastTitle.current = title;
      window.clearTimeout(again);
      again = window.setTimeout(read, 250);
    });
    obs.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-hidden"] });
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(again);
      obs.disconnect();
    };
  }, [el, enabled, isMuted, read, stop]);

  // Fermeture de la fenêtre : la voix se tait.
  useEffect(() => stop, [stop]);
}
