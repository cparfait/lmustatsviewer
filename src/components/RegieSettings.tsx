/**
 * Régie tablette (idée ⑪) : réglages + hôte de démarrage.
 *
 * Désactivée par défaut. Une fois activée, l'app écoute sur l'adresse du réseau
 * local ; la tablette ouvre l'adresse (QR code) et saisit le code à 6 chiffres.
 * Lecture seule. `useRegieAutostart` (`lib/regie.ts`, monté dans App) la relance
 * au démarrage si elle était activée. L'app peut imposer un écran à toutes les
 * tablettes (« Écran affiché sur les tablettes ») ; elles peuvent ensuite en changer.
 */

import { useEffect, useState, type ReactNode } from "react";
import { HelpTip } from "@/components/ui/tooltip";
import { useTranslation } from "react-i18next";
import { Loader2, MonitorSmartphone } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { config, isTauri } from "@/lib/api";
import { confirmDialog, toastError, toastSuccess } from "@/stores/dialogs";
import {
  regie,
  regiePort as portOf,
  REGIE_DEFAULT_PORT,
  REGIE_SCREENS,
  REGIE_STATUS_EVENT,
  regiePending,
  setRegieDevicePaused,
  type RegieStatusEvent,
  type RegieDevice,
  type RegieScreen,
  type RegieStatus,
} from "@/lib/regie";

/** Une tablette muette depuis plus longtemps est affichée « hors ligne ». */
const DEVICE_OFFLINE_S = 10;

/** Pictos des écrans : les mêmes tracés que les onglets de la tablette (`ICONS` de `regie.html`). */
const SCREEN_ICONS: Record<RegieScreen, ReactNode> = {
  timing: <path d="M4 6h16M4 12h16M4 18h16" />,
  relative: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="12" cy="12" r="2.4" fill="currentColor" />
    </>
  ),
  engineer: <path d="M3.5 18a9 9 0 1 1 17 0M12 14l4-4" />,
  flags: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  inputs: <path d="M7 20V9M12 20V5M17 20v-7" />,
  gear: (
    <>
      <path d="M6 5v14M12 5v14M18 5v7M6 12h12" />
      <circle cx="6" cy="5" r="1.4" />
      <circle cx="12" cy="5" r="1.4" />
      <circle cx="18" cy="5" r="1.4" />
    </>
  ),
  tyres: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  map: <path d="M7 4h7a5 5 0 0 1 0 10H9a3 3 0 0 0 0 6h9" />,
  duel: <path d="M5 8h13l-3-3M19 16H6l3 3" />,
  tv: <path d="M3 5h18v12H3zM8 21h8" />,
  pit: <path d="M14.5 5.5a4 4 0 0 0-5.2 5.2L4 16v4h4l5.3-5.3a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.4-.6-.6-2.4z" />,
};

/** Picto devant chaque écran de la liste (et dans le champ). */
function screenIcon(value: string) {
  const icon = SCREEN_ICONS[value as RegieScreen];
  if (!icon) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-muted-foreground"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {icon}
    </svg>
  );
}

/** Une tablette : nom (modifiable ici, enregistré sur la tablette), écran affiché, envoi d'un écran. */
function DeviceRow({
  device,
  options,
  onSend,
}: {
  device: RegieDevice;
  options: { value: string; label: string }[];
  onSend: (screen: RegieScreen) => void;
}) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<RegieScreen>(
    (REGIE_SCREENS as readonly string[]).includes(device.screen) ? (device.screen as RegieScreen) : "timing",
  );
  const offline = device.seen_s > DEVICE_OFFLINE_S;
  // Affiché tout de suite ; le relevé suivant confirme.
  const [paused, setPaused] = useState(device.paused);
  useEffect(() => setPaused(device.paused), [device.paused]);
  const togglePaused = (on: boolean) => {
    setPaused(!on);
    void setRegieDevicePaused(device.id, !on).catch((e) => {
      setPaused(device.paused);
      toastError(String(e));
    });
  };
  const rename = (v: string) => {
    const name = v.trim().slice(0, 40);
    if (name === device.name) return;
    void regie.renameDevice(device.id, name).catch((e) => toastError(String(e)));
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-2.5 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className={offline ? "h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40" : "h-2 w-2 shrink-0 rounded-full bg-success"} />
        <Input
          // Remonté quand le nom change ailleurs (sur la tablette) : le champ suit.
          key={device.name}
          defaultValue={device.name}
          placeholder={t("config.regieDeviceUnnamed")}
          aria-label={t("config.regieDeviceName")}
          maxLength={40}
          className="h-8 w-44"
          onBlur={(e) => rename(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <span className="truncate text-xs text-muted-foreground">
          {offline
            ? t("config.regieDeviceOffline")
            : device.screen
              ? t("config.regieDeviceShows", { screen: t(`config.regieScreens.${device.screen}`) })
              : device.ip}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Select
          value={target}
          onValueChange={(v) => setTarget(v as RegieScreen)}
          ariaLabel={t("config.regieScreen")}
          className="h-8 w-40 px-2.5"
          options={options}
          decorate={screenIcon}
        />
        <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={offline || paused} onClick={() => onSend(target)}>
          <MonitorSmartphone className="h-3.5 w-3.5" />
          {t("config.regieScreenSend")}
        </Button>
        <Switch
          checked={!paused}
          onCheckedChange={togglePaused}
          className="data-[state=unchecked]:bg-destructive"
          aria-label={t("config.homeRegieScreenOn", { name: device.name || device.ip })}
          title={t("config.homeRegieScreenOn", { name: device.name || device.ip })}
        />
      </div>
    </div>
  );
}

export function RegieSettings() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<RegieStatus | null>(null);
  const [port, setPort] = useState(String(REGIE_DEFAULT_PORT));
  const [busy, setBusy] = useState(() => regiePending() != null);
  /** État demandé pendant un démarrage / arrêt en cours (affiché sans attendre). */
  const [pending, setPending] = useState<boolean | null>(() => regiePending()?.on ?? null);
  const [error, setError] = useState("");
  const [screen, setScreen] = useState<RegieScreen>("timing");

  const pushScreen = async (target: RegieScreen, device?: string) => {
    try {
      await regie.pushScreen(target, device);
      toastSuccess(t("config.regieScreenSent"));
    } catch (e) {
      toastError(String(e));
    }
  };
  // Les appareils restent connectés d'un lancement à l'autre : ici, on les oublie tous.
  const forgetDevices = async () => {
    if (!(await confirmDialog({ message: t("config.regieForgetConfirm"), confirmLabel: t("config.regieForget"), destructive: true }))) return;
    try {
      await regie.forgetDevices();
      toastSuccess(t("config.regieForgetDone"));
    } catch (e) {
      toastError(String(e));
    }
  };
  const screenOptions = REGIE_SCREENS.map((k) => ({ value: k, label: t(`config.regieScreens.${k}`) }));

  useEffect(() => {
    if (!isTauri()) return;
    void config.get("regie_port").then((p) => setPort(String(portOf(p))));
    const poll = () => void regie.status().then(setStatus).catch(() => {});
    poll();
    const id = setInterval(poll, 3000);
    // Démarrage lancé depuis la Vue d'ensemble : interrupteur tout de suite dans le bon état.
    const onEvent = (e: Event) => {
      const d = (e as CustomEvent<RegieStatusEvent>).detail;
      setBusy(d.pending);
      setPending(d.pending ? d.on : null);
      if (d.status) setStatus(d.status);
      else if (!d.pending) poll();
    };
    window.addEventListener(REGIE_STATUS_EVENT, onEvent);
    return () => {
      clearInterval(id);
      window.removeEventListener(REGIE_STATUS_EVENT, onEvent);
    };
  }, []);

  const toggle = async (on: boolean) => {
    setBusy(true);
    setPending(on);
    setError("");
    try {
      const p = portOf(port);
      await config.set("regie_enabled", on ? "1" : "0");
      await config.set("regie_port", String(p));
      setStatus(on ? await regie.start(p) : await regie.stop());
    } catch (e) {
      setError(String(e));
      await config.set("regie_enabled", "0").catch(() => {});
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const running = pending ?? status?.running ?? false;

  // Port validé (sortie du champ ou Entrée) : enregistré ; régie allumée sur un autre port →
  // redémarrage sur le nouveau, sans devoir la couper soi-même.
  const applyPort = async () => {
    const p = portOf(port);
    setPort(String(p));
    await config.set("regie_port", String(p)).catch(() => {});
    const current = status?.running ? Number(new URL(status.url).port) : null;
    if (current == null || current === p) return;
    setBusy(true);
    setError("");
    try {
      await regie.stop();
      setStatus(await regie.start(p));
    } catch (e) {
      setError(String(e));
      void regie.status().then(setStatus).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Titre et explication (`config.pageDesc_regie`) : en-tête de la page de la Config. */}
      <div>
      <div className="cfg-row flex items-center justify-between gap-4 rounded-md border border-border p-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium"><HelpTip content={t("config.regieEnableTip")}>{t("config.regieEnable")}</HelpTip></p>
          <p className="cfg-desc text-xs text-muted-foreground">{t("config.regieEnableHint")}</p>
        </div>
        <div className="flex items-center gap-2">
          {busy && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          <Switch checked={running} disabled={busy} onCheckedChange={(v: boolean) => void toggle(v)} />
        </div>
      </div>

      <div className="cfg-row flex items-center justify-between gap-4 rounded-md border border-border p-3">
        <label className="text-sm font-medium" htmlFor="regie-port">
          {t("config.regiePort")}
        </label>
        <Input
          id="regie-port"
          className="h-8 w-28 font-mono"
          inputMode="numeric"
          value={port}
          disabled={busy}
          onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))}
          onBlur={() => void applyPort()}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      </div>
      </div>

      {error && <p className="text-sm text-destructive">{t("config.regieError", { error })}</p>}

      {running && status && (
        <div className="flex flex-wrap items-center gap-6 rounded-md border border-border p-4">
          <div
            className="rounded bg-white p-2 [&_svg]:h-44 [&_svg]:w-44"
            aria-label={status.url}
            // SVG produit par le backend (crate `qrcode`) à partir de l'adresse locale.
            dangerouslySetInnerHTML={{ __html: status.qr_svg }}
          />
          <div className="space-y-3">
            <div>
              <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("config.regieAddress")}</p>
              <p className="font-mono text-lg">{status.url}</p>
            </div>
            <div>
              <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("config.regieCode")}</p>
              <p className="font-mono text-3xl font-bold tracking-[0.3em]">{status.code}</p>
            </div>
            <p className="text-xs text-muted-foreground">{t("config.regieClients", { count: status.clients })}</p>
            <Button size="sm" variant="outline" className="h-8" onClick={() => void forgetDevices()}>
              {t("config.regieForget")}
            </Button>
          </div>
        </div>
      )}

      {running && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium"><HelpTip content={t("config.regieScreenTip")}>{t("config.regieScreen")}</HelpTip></p>
            <p className="text-xs text-muted-foreground">{t("config.regieScreenHint")}</p>
          </div>
          <div className="w-full space-y-1.5">
            {/* Toutes les tablettes, puis chaque appareil (nom modifiable, écran à lui). */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-2.5 py-1.5">
              <span className="text-sm font-medium"><HelpTip content={t("config.regieAllDevicesTip")}>{t("config.regieAllDevices")}</HelpTip></span>
              <div className="flex items-center gap-2">
                <Select
                  value={screen}
                  onValueChange={(v) => setScreen(v as RegieScreen)}
                  ariaLabel={t("config.regieScreen")}
                  className="h-8 w-40 px-2.5"
                  options={screenOptions}
                  decorate={screenIcon}
                />
                <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => void pushScreen(screen)}>
                  <MonitorSmartphone className="h-3.5 w-3.5" />
                  {t("config.regieScreenSend")}
                </Button>
              </div>
            </div>
            {(status?.devices ?? []).length === 0 && (
              <p className="px-1 text-xs text-muted-foreground">{t("config.regieDevicesNone")}</p>
            )}
            {(status?.devices ?? []).map((d) => (
              <DeviceRow key={d.id} device={d} options={screenOptions} onSend={(s) => void pushScreen(s, d.id)} />
            ))}
          </div>
        </div>
      )}

      {/* Remarques utiles une fois la régie en marche (pare-feu, réseau, écrans). */}
      {running && (
      <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
        <li>{t("config.regieNoteFirewall")}</li>
        <li>{t("config.regieNoteReadOnly")}</li>
        <li>{t("config.regieNoteNetwork")}</li>
        <li>{t("config.regieNoteTemplates")}</li>
      </ul>
      )}
    </section>
  );
}
