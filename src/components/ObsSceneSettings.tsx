/**
 * Parcours principal de la carte OBS (`ObsSettings`), en 3 étapes : ① relier
 * l'app à OBS, ② créer les scènes (capture du jeu + widgets), ③ choisir la scène
 * de chaque moment. L'app
 * bascule la scène d'OBS selon le moment de la séance (menus, garage, piste,
 * replay, après le damier, pause). Désactivé par défaut.
 *
 * Connexion par le serveur WebSocket d'OBS (v5, port 4455 par défaut). Le mot de
 * passe se saisit ici ou se lit dans la configuration d'OBS (« Lire depuis OBS ») ;
 * il reste côté Rust (coffre Windows), l'interface ne sait que s'il existe.
 * Si le streamer change de scène lui-même, l'app ne force plus jusqu'au prochain
 * moment (`src-tauri/src/commands/obs_scenes.rs`).
 */

import { useEffect, useState, type MutableRefObject } from "react";
import { useTranslation } from "react-i18next";
import { Download, Loader2, Wand2 } from "lucide-react";
import { Step } from "@/components/WidgetServerSettings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { isTauri } from "@/lib/api";
import { ensureWidgetServer } from "@/lib/widgetServer";
import {
  OBS_DEFAULT_PORT,
  OBS_MOMENTS,
  buildObsPlan,
  obsSceneSetup,
  obsScenes,
  type ObsConfig,
  type ObsMoment,
  type ObsState,
  type ObsStatus,
} from "@/lib/obsScenes";

export const STATE_TONE: Record<ObsState, string> = {
  off: "bg-muted text-muted-foreground",
  connecting: "bg-muted text-muted-foreground",
  connected: "bg-emerald-500/15 text-emerald-600",
  not_found: "bg-amber-500/15 text-amber-600",
  auth_failed: "bg-destructive/15 text-destructive",
  password_missing: "bg-destructive/15 text-destructive",
  error: "bg-amber-500/15 text-amber-600",
};

export function ObsSceneSettings({
  onStateChange,
  toggleRef,
}: {
  onStateChange?: (state: ObsState) => void;
  /** Interrupteur on / off posé dans l'en-tête de la carte OBS (`ObsSettings`). */
  toggleRef?: MutableRefObject<((on: boolean) => void) | null>;
}) {
  const { t } = useTranslation();
  const [cfg, setCfg] = useState<ObsConfig>({ enabled: false, port: OBS_DEFAULT_PORT, scenes: {} });
  const [hasPassword, setHasPassword] = useState(false);
  const [port, setPort] = useState(String(OBS_DEFAULT_PORT));
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<ObsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [createNote, setCreateNote] = useState("");

  useEffect(() => {
    if (!isTauri()) return;
    void obsScenes
      .get()
      .then((s) => {
        setCfg({ enabled: s.enabled, port: s.port, scenes: s.scenes ?? {} });
        setPort(String(s.port));
        setHasPassword(s.hasPassword);
      })
      .catch(() => {});
    const poll = () => void obsScenes.status().then(setStatus).catch(() => {});
    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, []);

  const save = async (next: ObsConfig, pw?: string) => {
    setBusy(true);
    setNote("");
    try {
      setCfg(next);
      setStatus(await obsScenes.save(next, pw));
      if (pw !== undefined) {
        setHasPassword(pw !== "");
        setPassword("");
      }
    } catch (e) {
      setNote(String(e));
    } finally {
      setBusy(false);
    }
  };

  // Crée les 6 scènes dans OBS (capture du jeu, overlays de l'app) et relie chaque moment.
  const createScenes = async () => {
    setBusy(true);
    setCreateNote("");
    try {
      const server = await ensureWidgetServer();
      const [w, h] = await obsSceneSetup.canvasSize();
      const plan = buildObsPlan({
        canvas: { w, h },
        widgetBase: server.url.replace(/\/+$/, ""),
        sceneName: (m) => `LMU · ${t(`overlays.obs.moments.${m}`).replace(/\s*\(.*\)$/, "")}`,
        overlayTitle: (id) => t(`overlays.items.${id}.title`),
        bigText: (m) => t(`overlays.obs.bigText.${m}`),
      });
      const r = await obsSceneSetup.create(plan);
      const fresh = await obsScenes.get();
      setCfg({ enabled: fresh.enabled, port: fresh.port, scenes: fresh.scenes ?? {} });
      setCreateNote(
        r.error
          ? t("overlays.obs.createError", { error: r.error })
          : t("overlays.obs.createDone", { created: r.created.length, existing: r.existing.length }),
      );
    } catch (e) {
      setCreateNote(t("overlays.obs.createError", { error: String(e) }));
    } finally {
      setBusy(false);
    }
  };

  const portValue = () => {
    const p = Number(port);
    return Number.isInteger(p) && p > 0 && p < 65536 ? p : OBS_DEFAULT_PORT;
  };

  const applyAccess = () => void save({ ...cfg, port: portValue() }, password !== "" ? password : undefined);

  const readFromObs = async () => {
    setBusy(true);
    setNote("");
    try {
      const r = await obsScenes.importPassword();
      if (!r.found) {
        setNote(t("overlays.obs.readNotFound"));
      } else {
        setHasPassword(r.hasPassword);
        if (r.port) {
          setPort(String(r.port));
          setCfg((c) => ({ ...c, port: r.port ?? c.port }));
        }
        setNote(r.hasPassword ? t("overlays.obs.readOk") : t("overlays.obs.readNoPassword"));
        setStatus(await obsScenes.status());
      }
    } catch (e) {
      setNote(String(e));
    } finally {
      setBusy(false);
    }
  };

  const setScene = (m: ObsMoment, scene: string) => {
    const scenes = { ...cfg.scenes };
    if (scene) scenes[m] = scene;
    else delete scenes[m];
    void save({ ...cfg, scenes });
  };

  const state: ObsState = cfg.enabled ? (status?.state ?? "connecting") : "off";
  useEffect(() => onStateChange?.(state), [state, onStateChange]);
  const obsList = status?.scenes ?? [];
  const sceneOptions = (current?: string) => {
    const opts = [{ value: "", label: t("overlays.obs.doNothing") }];
    for (const s of obsList) opts.push({ value: s, label: s });
    // Scène choisie mais absente d'OBS (renommée, OBS fermé) : gardée, signalée.
    if (current && !obsList.includes(current)) {
      opts.push({ value: current, label: `${current} · ${t("overlays.obs.missingScene")}` });
    }
    return opts;
  };

  const connected = state === "connected";
  if (toggleRef) toggleRef.current = (v: boolean) => void save({ ...cfg, enabled: v, port: portValue() });

  return (
    <div className="space-y-3">
      {/* ① Relier l'app à OBS (serveur WebSocket) */}
      <Step n={1} title={t("overlays.obsGroup.step1")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{t("overlays.obs.enableHint")}</p>
          <div className="flex items-center gap-2">
            {cfg.enabled && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE_TONE[state]}`}>
                {t(`overlays.obs.state.${state}`)}
              </span>
            )}
            {busy && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            {/* Sans en-tête pour la porter (utilisation seule) : l'interrupteur reste ici. */}
            {!toggleRef && (
              <Switch
                checked={cfg.enabled}
                disabled={busy}
                onCheckedChange={(v: boolean) => void save({ ...cfg, enabled: v, port: portValue() })}
              />
            )}
          </div>
        </div>
        {cfg.enabled && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-muted-foreground" htmlFor="obs-port">
                {t("overlays.obs.port")}
              </label>
              <Input
                id="obs-port"
                className="h-8 w-20 font-mono"
                inputMode="numeric"
                value={port}
                disabled={busy}
                onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))}
              />
              <label className="text-xs text-muted-foreground" htmlFor="obs-password">
                {t("overlays.obs.password")}
              </label>
              <Input
                id="obs-password"
                type="password"
                autoComplete="off"
                className="h-8 w-48"
                value={password}
                disabled={busy}
                placeholder={hasPassword ? t("overlays.obs.passwordSaved") : t("overlays.obs.passwordNone")}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button size="sm" variant="outline" disabled={busy} onClick={applyAccess}>
                {t("overlays.obs.apply")}
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={() => void readFromObs()}>
                <Download className="h-4 w-4" />
                {t("overlays.obs.readFromObs")}
              </Button>
              {hasPassword && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save({ ...cfg, port: portValue() }, "")}>
                  {t("overlays.obs.forget")}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t("overlays.obs.obsHint")}</p>
          </>
        )}
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </Step>

      {/* ② Créer les scènes (capture du jeu + widgets de l'app) */}
      <Step n={2} title={t("overlays.obsGroup.step2")}>
        {/* Bouton toujours à sa place (grisé tant qu'OBS n'est pas connecté) : la carte
            ne saute pas quand la connexion s'établit. */}
        <div className="flex min-h-8 flex-wrap items-center gap-3">
          <Button size="sm" className="w-fit gap-1.5" disabled={busy || !connected} onClick={() => void createScenes()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            {t("overlays.obs.createScenes")}
          </Button>
          {!cfg.enabled && <span className="text-xs text-amber-600">{t("overlays.obsGroup.needConnection")}</span>}
        </div>
        <p className="text-xs text-muted-foreground">{t("overlays.obs.createHint")}</p>
        {createNote && <p className="text-xs text-muted-foreground">{createNote}</p>}
      </Step>

      {/* ③ La scène de chaque moment : l'app bascule toute seule */}
      <Step n={3} title={t("overlays.obsGroup.step3")}>
        <p className="text-xs text-muted-foreground">{t("overlays.obsGroup.step3Hint")}</p>
        {obsList.length === 0 && <p className="text-xs text-muted-foreground">{t("overlays.obs.scenesEmpty")}</p>}
        {/* Une seule colonne, chaque liste collée à son moment : en deux colonnes
            étirées, la liste de gauche se lisait avec le libellé de droite. */}
        <div className="grid w-fit grid-cols-[auto_13rem] items-center gap-x-3 gap-y-2">
          {OBS_MOMENTS.map((m) => (
            <label key={m} className="contents text-sm">
              <span className={"text-sm " + (status?.moment === m && connected ? "font-semibold text-primary" : "")}>
                {t(`overlays.obs.moments.${m}`)}
              </span>
              <Select
                value={cfg.scenes[m] ?? ""}
                onValueChange={(v) => setScene(m, v)}
                ariaLabel={t(`overlays.obs.moments.${m}`)}
                className="h-8 w-full px-2.5 text-xs"
                options={sceneOptions(cfg.scenes[m])}
              />
            </label>
          ))}
        </div>
        {connected && status?.currentScene && (
          <p className="text-xs text-muted-foreground">{t("overlays.obs.current", { scene: status.currentScene })}</p>
        )}
        {connected && status?.manual && <p className="text-xs text-amber-600">{t("overlays.obs.manual")}</p>}
      </Step>
    </div>
  );
}
