/**
 * Changement de scène OBS automatique (page Overlays, sous les widgets) : l'app
 * bascule la scène d'OBS selon le moment de la séance (menus, garage, piste,
 * replay, après le damier, pause). Désactivé par défaut.
 *
 * Connexion par le serveur WebSocket d'OBS (v5, port 4455 par défaut). Le mot de
 * passe se saisit ici ou se lit dans la configuration d'OBS (« Lire depuis OBS ») ;
 * il reste côté Rust (coffre Windows), l'interface ne sait que s'il existe.
 * Si le streamer change de scène lui-même, l'app ne force plus jusqu'au prochain
 * moment (`src-tauri/src/commands/obs_scenes.rs`).
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Clapperboard, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { isTauri } from "@/lib/api";
import {
  OBS_DEFAULT_PORT,
  OBS_MOMENTS,
  obsScenes,
  type ObsConfig,
  type ObsMoment,
  type ObsState,
  type ObsStatus,
} from "@/lib/obsScenes";

const STATE_TONE: Record<ObsState, string> = {
  off: "bg-muted text-muted-foreground",
  connecting: "bg-muted text-muted-foreground",
  connected: "bg-emerald-500/15 text-emerald-600",
  not_found: "bg-amber-500/15 text-amber-600",
  auth_failed: "bg-destructive/15 text-destructive",
  password_missing: "bg-destructive/15 text-destructive",
  error: "bg-amber-500/15 text-amber-600",
};

export function ObsSceneSettings() {
  const { t } = useTranslation();
  const [cfg, setCfg] = useState<ObsConfig>({ enabled: false, port: OBS_DEFAULT_PORT, scenes: {} });
  const [hasPassword, setHasPassword] = useState(false);
  const [port, setPort] = useState(String(OBS_DEFAULT_PORT));
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<ObsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [expanded, setExpanded] = useState(false);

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

  return (
    <Card className="space-y-4 p-4">
      <button
        type="button"
        className="flex w-full items-start gap-3 text-left"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <Clapperboard className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="flex flex-wrap items-center gap-2 font-semibold">
            {t("overlays.obs.title")}
            {cfg.enabled && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE_TONE[state]}`}>
                {t(`overlays.obs.state.${state}`)}
              </span>
            )}
          </h3>
          <p className="text-sm text-muted-foreground">{t("overlays.obs.desc")}</p>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
          {expanded ? t("overlays.web.hide") : t("overlays.web.show")}
          <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </span>
      </button>

      {expanded && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
            <p className="text-xs text-muted-foreground">{t("overlays.obs.enableHint")}</p>
            <div className="flex items-center gap-2">
              {busy && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              <Switch
                checked={cfg.enabled}
                disabled={busy}
                onCheckedChange={(v: boolean) => void save({ ...cfg, enabled: v, port: portValue() })}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-sm font-medium">{t("overlays.obs.access")}</p>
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
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
          </div>

          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-sm font-medium">{t("overlays.obs.mapping")}</p>
            {obsList.length === 0 && <p className="text-xs text-muted-foreground">{t("overlays.obs.scenesEmpty")}</p>}
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {OBS_MOMENTS.map((m) => (
                <label key={m} className="flex items-center justify-between gap-2 text-sm">
                  <span className={status?.moment === m && state === "connected" ? "font-semibold text-primary" : ""}>
                    {t(`overlays.obs.moments.${m}`)}
                  </span>
                  <Select
                    value={cfg.scenes[m] ?? ""}
                    onValueChange={(v) => setScene(m, v)}
                    ariaLabel={t(`overlays.obs.moments.${m}`)}
                    className="h-8 w-52 px-2.5 text-xs"
                    options={sceneOptions(cfg.scenes[m])}
                  />
                </label>
              ))}
            </div>
            {state === "connected" && status?.currentScene && (
              <p className="text-xs text-muted-foreground">
                {t("overlays.obs.current", { scene: status.currentScene })}
              </p>
            )}
            {state === "connected" && status?.manual && (
              <p className="text-xs text-amber-600">{t("overlays.obs.manual")}</p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
