/**
 * Hôte de hook minimal, hors React DOM : fait tourner un hook de l'app (ex.
 * `useVoiceCallouts`, la vraie boucle d'annonces de l'ingénieur) trame par trame
 * au banc de rejeu, sans dupliquer sa logique.
 *
 * Il installe un « dispatcher » React le temps d'un rendu (`render`), puis exécute
 * aussitôt, dans l'ordre et de façon synchrone, les effets dont les dépendances ont
 * changé (nettoyage d'abord, comme React). Hooks pris en charge : ceux qu'emploient
 * la boucle de l'ingénieur et les stores zustand (`useRef`, `useMemo`, `useCallback`,
 * `useEffect` et variantes, `useState`, `useReducer`, `useSyncExternalStore`,
 * `useContext`, `useDebugValue`, `useId`). Un autre hook lève une erreur explicite.
 *
 * Les mises à jour d'état (`setState`) sont gardées mais ne relancent pas de rendu :
 * le banc rend une fois par trame, ce qui suffit à la boucle (elle vit de refs).
 * Outil de banc uniquement : jamais importé par l'app.
 */

import * as React from "react";

type Deps = readonly unknown[] | undefined | null;

interface EffectSlot {
  kind: "effect";
  deps: Deps;
  cleanup: (() => void) | void;
}

interface Internals {
  H: unknown;
}

const internals = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: Internals })
  .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

function depsChanged(prev: Deps, next: Deps): boolean {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) if (!Object.is(prev[i], next[i])) return true;
  return false;
}

export class HookHost {
  private slots: unknown[] = [];
  private idx = 0;
  private queued: { slot: EffectSlot; create: () => (() => void) | void }[] = [];
  private disposed = false;

  /** Rend le hook une fois (`fn` appelle le hook), puis exécute ses effets à jour. */
  render(fn: () => void): void {
    if (!internals) throw new Error("HookHost : internes de React introuvables (version de React ?)");
    if (this.disposed) throw new Error("HookHost : déjà démonté");
    const prev = internals.H;
    internals.H = this.dispatcher;
    this.idx = 0;
    this.queued = [];
    try {
      fn();
    } finally {
      internals.H = prev;
    }
    const run = this.queued;
    this.queued = [];
    for (const e of run) {
      if (typeof e.slot.cleanup === "function") e.slot.cleanup();
      e.slot.cleanup = undefined;
    }
    for (const e of run) e.slot.cleanup = e.create();
  }

  /** Démontage : nettoyage de tous les effets (minuteries, gardes de la voix…). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.slots) {
      const e = s as EffectSlot | null;
      if (e && typeof e === "object" && e.kind === "effect" && typeof e.cleanup === "function") {
        try {
          e.cleanup();
        } catch {
          /* démontage : on continue */
        }
        e.cleanup = undefined;
      }
    }
  }

  private slot<T>(init: () => T): { first: boolean; value: T; i: number } {
    const i = this.idx++;
    if (i < this.slots.length) return { first: false, value: this.slots[i] as T, i };
    const value = init();
    this.slots.push(value);
    return { first: true, value, i };
  }

  private effect = (create: () => (() => void) | void, deps?: Deps): void => {
    const { first, value } = this.slot<EffectSlot>(() => ({ kind: "effect", deps: undefined, cleanup: undefined }));
    if (first || depsChanged(value.deps, deps)) {
      value.deps = deps;
      this.queued.push({ slot: value, create });
    }
  };

  private memo = <T>(factory: () => T, deps?: Deps): T => {
    const { first, value } = this.slot<{ deps: Deps; v: T }>(() => ({ deps, v: factory() }));
    if (!first && depsChanged(value.deps, deps)) {
      value.deps = deps;
      value.v = factory();
    }
    return value.v;
  };

  private reducer = <S, A>(reduce: (s: S, a: A) => S, initial: S): [S, (a: A) => void] => {
    const { value } = this.slot<{ s: S; dispatch: (a: A) => void }>(() => {
      const box = { s: initial, dispatch: (_a: A) => {} };
      box.dispatch = (a: A) => {
        box.s = reduce(box.s, a);
      };
      return box;
    });
    return [value.s, value.dispatch];
  };

  private readonly known: Record<string, unknown> = {
    useRef: <T>(init: T) => this.slot(() => ({ current: init })).value,
    useMemo: this.memo,
    useCallback: <T>(fn: T, deps?: Deps) => this.memo(() => fn, deps),
    useEffect: this.effect,
    useLayoutEffect: this.effect,
    useInsertionEffect: this.effect,
    useState: <S>(init: S | (() => S)) =>
      this.reducer<S, S | ((s: S) => S)>(
        (s, a) => (typeof a === "function" ? (a as (s: S) => S)(s) : a),
        typeof init === "function" ? (init as () => S)() : init,
      ),
    useReducer: <S, A>(reduce: (s: S, a: A) => S, arg: S, init?: (a: S) => S) => this.reducer(reduce, init ? init(arg) : arg),
    // Rendu à chaque trame : l'instantané courant suffit, pas d'abonnement.
    useSyncExternalStore: <T>(_subscribe: unknown, getSnapshot: () => T) => getSnapshot(),
    useContext: (ctx: { _currentValue?: unknown }) => ctx._currentValue,
    useDebugValue: () => {},
    useId: () => this.slot(() => `bench-${Math.random().toString(36).slice(2)}`).value,
  };

  private readonly dispatcher = new Proxy(this.known, {
    get: (o, k) => {
      if (typeof k === "string" && k in o) return o[k];
      if (typeof k === "string" && k.startsWith("use")) {
        return () => {
          throw new Error(`HookHost : hook ${k} non pris en charge au banc`);
        };
      }
      return undefined;
    },
  });
}
