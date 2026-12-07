/**
 * Config → Audio / Voix : **voix en ligne avec ta propre clé** (bêta, désactivée
 * par défaut). Piper reste la voix de référence et le repli ; les alertes de
 * sécurité ne passent jamais par le réseau (cf. `lib/cloudVoice.ts`).
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Loader2 } from "lucide-react";
import i18n from "@/i18n";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import {
  CLOUD_VOICE_PROVIDERS,
  explainCloudError,
  getCloudVoiceProvider,
  LOCAL_TTS_DEFAULT_URL,
  providerDefaultVoice,
  type CloudVoiceOption,
  type CloudVoiceProviderId,
} from "@/lib/cloudVoiceProviders";
import {
  clearCloudVoiceCache,
  cloudVoiceSnapshot,
  refreshLocalServer,
  refreshLocalInstall,
  installLocalVoice,
  startLocalServer,
  stopLocalServer,
  effectiveVoice,
  listCloudVoices,
  setCloudVoiceFor,
  setCloudVoiceKey,
  subscribeCloudVoice,
  updateCloudVoice,
  type CloudNumbersMode,
} from "@/lib/cloudVoice";
import { isTauri } from "@/lib/api";
import { cn } from "@/lib/utils";
import { previewCloudVoice } from "@/lib/voice";
import { PrepareVoice, Row } from "@/components/CloudVoicePrepare";
import { CloudVoiceBench } from "@/components/CloudVoiceBench";
import { confirmVoiceCost } from "@/lib/useCostNotice";
import { toastError, toastSuccess } from "@/stores/dialogs";

/** Champ texte enregistré à la sortie (ou sur Entrée). */
function CommitInput(props: {
  value: string;
  placeholder?: string;
  type?: string;
  onCommit: (v: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(props.value);
  useEffect(() => setDraft(props.value), [props.value]);
  const commit = () => {
    if (draft.trim() !== props.value) props.onCommit(draft.trim());
  };
  return (
    <Input
      type={props.type ?? "text"}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
      placeholder={props.placeholder}
      aria-label={props.ariaLabel}
      autoComplete="off"
      spellCheck={false}
      // Invite grisée et en italique : on ne la prend pas pour une valeur déjà saisie.
      className={cn(
        "h-8 w-56 text-sm shrink-0 placeholder:italic placeholder:text-muted-foreground/50",
        props.className,
      )}
    />
  );
}

/**
 * Choix de la voix pour la langue de l'app : liste du fournisseur (recherche par
 * nom), ou identifiant saisi à la main. Mémorisé par langue.
 */
function VoicePicker() {
  const { t, i18n: i18nInst } = useTranslation();
  const snap = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const { settings, hasKey } = snap;
  const lang = i18nInst.language.slice(0, 2).toLowerCase();
  const provider = getCloudVoiceProvider(settings.provider);
  const current = settings.voiceByLang[lang] ?? "";
  // Texte tapé dans le champ = **recherche** (vide au repos : le nom de la voix
  // utilisée s'affiche en indice). Seul un choix dans la liste, ou un identifiant
  // inconnu de la liste saisi en entier, change la voix.
  const [draft, setDraft] = useState("");
  const [voices, setVoices] = useState<CloudVoiceOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  /** Filtre par pays (locale « fr-FR », « fr-CA »…) ; vide = tous. */
  const [country, setCountry] = useState("");
  useEffect(() => setDraft(""), [current, lang, settings.provider]);

  // Liste rechargée au changement de fournisseur, de clé, d'adresse locale ou de
  // langue (gratuit chez tous les fournisseurs : aucune synthèse).
  useEffect(() => {
    if (!isTauri() || (!provider.staticVoices && !hasKey)) {
      setVoices(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError("");
    listCloudVoices(lang)
      .then((v) => alive && setVoices(v))
      .catch((e) => {
        if (!alive) return;
        setVoices(null);
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [provider, hasKey, lang, reload, settings.localUrl]);

  const commit = (v: string) => {
    if (v.trim() !== current) void setCloudVoiceFor(lang, v);
  };
  // Sortie du champ / Entrée sans choix dans la liste : une recherche en cours
  // (qui trouve des voix) est abandonnée ; un texte sans espace qui ne trouve rien
  // est pris comme identifiant saisi à la main (voix absente de la liste).
  const finishTyping = () => {
    const q = draft.trim();
    setDraft("");
    if (!q) return;
    const ql = q.toLowerCase();
    const found = (voices ?? []).some(
      (o) =>
        o.id.toLowerCase().includes(ql) || o.label.toLowerCase().includes(ql),
    );
    if (!found && !/\s/.test(q) && q.length >= 3) commit(q);
  };
  const active = effectiveVoice(lang);
  const activeName = voices?.find((v) => v.id === active)?.label ?? active;

  // Pays présents dans la liste ; à son chargement, le filtre se cale sur le pays
  // de la voix utilisée (le changer reste libre, « Tous les pays » compris).
  const locales = [
    ...new Set(
      (voices ?? []).map((v) => v.locale).filter((l): l is string => !!l),
    ),
  ].sort();
  useEffect(() => {
    const own = voices?.find((v) => v.id === active)?.locale;
    setCountry(
      own && voices && voices.filter((v) => v.locale === own).length > 1
        ? own
        : "",
    );
    // Recalé seulement quand la liste change, pas à chaque choix de voix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voices]);
  const regionName = (loc: string) => {
    const region = loc.split("-")[1];
    try {
      const name = region
        ? new Intl.DisplayNames([i18nInst.language], { type: "region" }).of(
            region,
          )
        : "";
      return name ? `${name} (${loc})` : loc;
    } catch {
      return loc;
    }
  };
  const shown = country
    ? (voices ?? []).filter((v) => v.locale === country)
    : (voices ?? []);

  let desc = provider.voiceExamples || t("config.cloudVoiceVoiceId");
  if (loading) desc = t("config.cloudVoiceVoicesLoading");
  else if (error)
    desc = t("config.cloudVoiceVoicesError", {
      error: explainCloudError(error, provider.name, t),
    });
  else if (voices)
    desc = t("config.cloudVoiceVoicesCount", { n: shown.length });

  return (
    <div className="space-y-1.5">
      {/* Titre + actions, puis pays et recherche sur toute la largeur. */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium leading-tight">{`${t("config.cloudVoiceVoice")} · ${lang.toUpperCase()}`}</div>
          <div className="text-xs text-muted-foreground/80 mt-0.5">{desc}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {/* Seulement si la voix choisie n'est pas déjà celle par défaut (sinon le clic ne change rien). */}
          {current && current !== providerDefaultVoice(provider, lang) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => commit("")}
            >
              {t("config.cloudVoiceVoiceReset")}
            </Button>
          )}
          {provider.listVoices && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              disabled={loading || !hasKey}
              onClick={() => setReload((n) => n + 1)}
            >
              {t("config.cloudVoiceReload")}
            </Button>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {locales.length > 1 && (
          <Select
            value={country}
            onValueChange={setCountry}
            ariaLabel={t("config.cloudVoiceCountry")}
            className="h-8 shrink-0 px-2.5"
            options={[
              { value: "", label: t("config.cloudVoiceAllCountries") },
              ...locales.map((l) => ({ value: l, label: regionName(l) })),
            ]}
          />
        )}
        <div
          className="relative min-w-0 flex-1"
          onBlur={finishTyping}
          onKeyDown={(e) => {
            if (e.key === "Enter") finishTyping();
          }}
        >
          <Combobox
            value={draft}
            onChange={(v) => {
              // Voix choisie dans la liste : retenue tout de suite, champ vidé.
              if (voices?.some((o) => o.id === v)) {
                setDraft("");
                commit(v);
              } else setDraft(v);
            }}
            options={shown.map((v) => ({ value: v.id, label: v.label }))}
            // La voix retenue s'affiche dans le champ (en texte normal) ; taper lance
            // la recherche. Sans voix retenue : invite à chercher ou à saisir.
            placeholder={
              active
                ? activeName
                : voices?.length
                  ? t("config.cloudVoiceSearch")
                  : t("config.cloudVoiceVoiceRequired")
            }
            ariaLabel={t("config.cloudVoiceVoice")}
            className={cn(
              "h-8 w-full rounded-md border border-input bg-background pl-2.5 pr-7 text-sm focus:outline-none focus:ring-1 focus:ring-ring",
              // Voix choisie par le joueur : texte normal ; voix par défaut du fournisseur
              // (un exemple) : grisée comme une invite.
              current &&
                "placeholder:text-foreground focus:placeholder:text-muted-foreground",
            )}
          />
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        </div>
      </div>
      {active && (
        <div className="text-xs text-muted-foreground/80 text-right break-words">
          {t("config.cloudVoiceVoiceActive", { name: activeName })}
        </div>
      )}
    </div>
  );
}

/** Voix locale : pastille, état en quelques mots et une seule action (installer, démarrer, arrêter). */
function LocalVoiceCard() {
  const { t } = useTranslation();
  const {
    settings,
    localInstall: install,
    localServer: server,
  } = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const managed = settings.localCommand.trim() !== "" || install.installed;
  // État relu régulièrement (arrêt pour inactivité décidé côté Rust, fin d'installation).
  useEffect(() => {
    void refreshLocalInstall();
    void refreshLocalServer();
    const id = setInterval(() => {
      void refreshLocalInstall();
      void refreshLocalServer();
    }, 3000);
    return () => clearInterval(id);
  }, []);
  const install_ = () =>
    void installLocalVoice().catch((e) =>
      toastError(
        t("config.cloudVoiceLocalInstallFailed", { error: String(e) }),
      ),
    );
  const start = () => void startLocalServer().catch(() => {});

  type View = {
    key: string;
    dot: string;
    busy?: boolean;
    action?: { label: string; run: () => void; primary?: boolean };
  };
  const view: View = install.installing
    ? { key: "installing", dot: "animate-pulse bg-amber-500", busy: true }
    : !managed
      ? install.failed
        ? {
            key: "failed",
            dot: "bg-destructive",
            action: {
              label: t("config.localVoiceRetry"),
              run: install_,
              primary: true,
            },
          }
        : {
            key: "none",
            dot: "bg-muted-foreground/50",
            action: {
              label: t("config.localVoiceInstall"),
              run: install_,
              primary: true,
            },
          }
      : server.state === "ready"
        ? {
            key: "ready",
            dot: "bg-success",
            action: server.managed
              ? {
                  label: t("config.cloudVoiceLocalStop"),
                  run: () => void stopLocalServer(),
                }
              : undefined,
          }
        : server.state === "starting"
          ? { key: "starting", dot: "animate-pulse bg-amber-500", busy: true }
          : server.state === "error"
            ? {
                key: "error",
                dot: "bg-destructive",
                action: {
                  label: t("config.cloudVoiceLocalStart"),
                  run: start,
                  primary: true,
                },
              }
            : {
                key: "off",
                dot: "bg-destructive",
                action: {
                  label: t("config.cloudVoiceLocalStart"),
                  run: start,
                  primary: true,
                },
              };

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-input p-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", view.dot)} />
        <div className="min-w-0">
          <div className="text-sm font-medium leading-tight">
            {t("config.localVoiceTitle")}
          </div>
          <div className="break-words text-xs text-muted-foreground">
            {t(`config.localVoice_${view.key}`, { error: server.error ?? "" })}
          </div>
        </div>
      </div>
      {view.busy ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
      ) : (
        view.action && (
          <Button
            variant={view.action.primary ? "default" : "outline"}
            size="sm"
            className="h-8 shrink-0"
            onClick={view.action.run}
          >
            {view.action.label}
          </Button>
        )
      )}
    </div>
  );
}

/** Voix locale, réglages avancés (repliés) : réinstaller, serveur installé autrement ou lancé à la main. */
function LocalVoiceAdvanced() {
  const { t } = useTranslation();
  const { settings, localInstall: install } = useSyncExternalStore(
    subscribeCloudVoice,
    cloudVoiceSnapshot,
  );
  return (
    <details className="text-xs">
      <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
        {t("config.cloudVoiceLocalAdvanced")}
      </summary>
      <div className="mt-2 space-y-3">
        {install.installed && (
          <Row
            label={t("config.localVoiceReinstallLabel")}
            desc={t("config.localVoiceReinstallDesc")}
          >
            <Button
              variant="outline"
              size="sm"
              className="h-8 shrink-0"
              disabled={install.installing}
              onClick={() =>
                void installLocalVoice().catch((e) => toastError(String(e)))
              }
            >
              {t("config.cloudVoiceLocalReinstall")}
            </Button>
          </Row>
        )}
        {/* Pack installé par l'app : adresse et commande déjà connues, rien à saisir. */}
        {install.installed &&
        !settings.localCommand.trim() &&
        !settings.localUrl.trim() ? (
          <div className="text-xs text-muted-foreground/80">
            {t("config.localVoicePackAuto")}
          </div>
        ) : (
          <>
            <Row
              label={t("config.cloudVoiceLocalUrl")}
              tip={t("config.cloudVoiceLocalUrlTip")}
            >
              <CommitInput
                value={settings.localUrl}
                placeholder={t("config.cloudVoiceExample", {
                  value: LOCAL_TTS_DEFAULT_URL,
                })}
                ariaLabel={t("config.cloudVoiceLocalUrl")}
                onCommit={(v) => void updateCloudVoice({ localUrl: v })}
              />
            </Row>
            <div className="space-y-1.5">
              <div className="text-sm font-medium leading-tight">
                {t("config.cloudVoiceLocalCommand")}
              </div>
              <div className="text-xs text-muted-foreground/80">
                {t("config.cloudVoiceLocalCommandDesc")}
              </div>
              <CommitInput
                value={settings.localCommand}
                placeholder={t("config.cloudVoiceExample", {
                  value: t("config.cloudVoiceLocalCommandExample"),
                })}
                ariaLabel={t("config.cloudVoiceLocalCommand")}
                onCommit={(v) => void updateCloudVoice({ localCommand: v })}
                className="w-full font-mono text-xs"
              />
            </div>
          </>
        )}
      </div>
    </details>
  );
}

/** `hideToggle` : sans l'interrupteur général, quand la voix est choisie au-dessus (`VoiceChooser`). */
export function CloudVoiceSettings({
  hideToggle = false,
}: { hideToggle?: boolean } = {}) {
  const { t } = useTranslation();
  const snap = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const { settings, hasKey, usage, lastError } = snap;
  const provider = getCloudVoiceProvider(settings.provider);
  const [testing, setTesting] = useState(false);
  const [benchOpen, setBenchOpen] = useState(false);
  const test = async () => {
    setTesting(true);
    try {
      const ms = await previewCloudVoice(
        t("config.voiceTestPhrase"),
        i18n.language,
      );
      toastSuccess(t("config.cloudVoiceTestOk", { ms }));
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      toastError(
        t("config.cloudVoiceTestFail", {
          error: explainCloudError(raw, provider.name, t),
        }),
      );
    } finally {
      setTesting(false);
    }
  };

  const openKeyPage = () => {
    void import("@tauri-apps/plugin-opener")
      .then(({ openUrl }) => openUrl(provider.keyUrl))
      .catch(() => {});
  };

  return (
    <div className="space-y-3 rounded-md border border-dashed border-input p-2.5">
      {!hideToggle && (
        <Row
          label={t("config.cloudVoice")}
          tip={t("config.cloudVoiceTip")}
          desc={t("config.cloudVoiceDesc")}
        >
          <Switch
            checked={settings.enabled}
            onCheckedChange={async (v) => {
              if (v && !(await confirmVoiceCost(settings.provider))) return;
              void updateCloudVoice({ enabled: v });
            }}
            className="shrink-0"
          />
        </Row>
      )}
      {settings.enabled && (
        <>
          <Row
            label={t("config.cloudVoiceProvider")}
            tip={t("config.cloudVoiceProviderTip")}
          >
            <Select
              value={settings.provider}
              onValueChange={async (v) => {
                if (v !== settings.provider && !(await confirmVoiceCost(v as CloudVoiceProviderId))) return;
                void updateCloudVoice({ provider: v as CloudVoiceProviderId });
              }}
              ariaLabel={t("config.cloudVoiceProvider")}
              className="h-8 px-2.5"
              options={CLOUD_VOICE_PROVIDERS.map((p) => ({
                value: p.id,
                label: p.local ? t("config.cloudVoiceLocalName") : p.name,
              }))}
            />
          </Row>
          {provider.local ? (
            // Serveur sur ce PC : une pastille, l'état en quelques mots, un seul bouton.
            <LocalVoiceCard />
          ) : (
            <Row
              label={t("config.cloudVoiceKey")}
              tip={t("config.cloudVoiceKeyTip")}
              desc={
                provider.id === "google"
                  ? t("config.cloudVoiceGoogleHint")
                  : hasKey
                    ? undefined
                    : t("config.cloudVoiceKeyMissing")
              }
            >
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs"
                onClick={openKeyPage}
              >
                {t("config.cloudVoiceGetKey")}
              </Button>
              <CommitInput
                type="password"
                value={hasKey ? "••••••••" : ""}
                placeholder={t("config.cloudVoiceKeyPlaceholder")}
                ariaLabel={t("config.cloudVoiceKey")}
                onCommit={(v) => {
                  if (v !== "••••••••")
                    void setCloudVoiceKey(v).catch(() =>
                      toastError(t("errorBoundary.saveFailed")),
                    );
                }}
              />
            </Row>
          )}
          {provider.local && <LocalVoiceAdvanced />}
          {!provider.noModel && !provider.local && (
            <Row
              label={t("config.cloudVoiceModel")}
              tip={t("config.cloudVoiceModelTip")}
            >
              <CommitInput
                value={settings.model}
                placeholder={t("config.cloudVoiceExample", {
                  value: provider.defaultModel,
                })}
                ariaLabel={t("config.cloudVoiceModel")}
                onCommit={(v) => void updateCloudVoice({ model: v })}
              />
            </Row>
          )}
          {/* En local, le serveur prend la voix de la langue de l'app : pas de choix ici. */}
          {!provider.local && <VoicePicker />}
          <Row
            label={t("config.cloudVoiceAlertsLocal")}
            tip={t("config.cloudVoiceAlertsLocalTip")}
            desc={t("config.cloudVoiceAlertsLocalDesc")}
          >
            <Switch
              checked={settings.alertsLocal}
              onCheckedChange={(v) => void updateCloudVoice({ alertsLocal: v })}
              className="shrink-0"
            />
          </Row>
          <Row
            label={t("config.cloudVoiceNumbers")}
            tip={t("config.cloudVoiceNumbersTip")}
            desc={t("config.cloudVoiceNumbersDesc")}
          >
            <Select
              value={settings.numbers}
              onValueChange={(v) =>
                void updateCloudVoice({ numbers: v as CloudNumbersMode })
              }
              ariaLabel={t("config.cloudVoiceNumbers")}
              className="h-8 px-2.5"
              options={[
                { value: "alerts", label: t("config.cloudVoiceNumbersAlerts") },
                { value: "all", label: t("config.cloudVoiceNumbersAll") },
                { value: "off", label: t("config.cloudVoiceNumbersOff") },
              ]}
            />
          </Row>
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground/80">
              {t("config.cloudVoiceUsage", {
                chars: usage.chars.toLocaleString(i18n.language),
                hits: usage.cacheHits,
                fallbacks: usage.fallbacks,
              })}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() =>
                  void clearCloudVoiceCache()
                    .then((n) =>
                      toastSuccess(t("config.cloudVoiceCacheCleared", { n })),
                    )
                    .catch(() => {})
                }
              >
                {t("config.cloudVoiceClearCache")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                disabled={testing || !hasKey}
                onClick={test}
              >
                {t("config.voiceTest")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                title={t("config.cloudBenchHint")}
                onClick={() => setBenchOpen(true)}
              >
                {t("config.cloudBench")}
              </Button>
            </div>
          </div>
          <PrepareVoice />
          {benchOpen && <CloudVoiceBench onClose={() => setBenchOpen(false)} />}
          {lastError && !snap.prep?.running && (
            <div className="text-xs text-amber-500 break-words">
              {t("config.cloudVoiceLastError", {
                error: explainCloudError(lastError, provider.name, t),
              })}
            </div>
          )}
          <div className="text-xs text-muted-foreground/70">
            {t(
              settings.alertsLocal
                ? "config.cloudVoiceSafetyLocal"
                : "config.cloudVoiceSafety",
            )}
          </div>
        </>
      )}
    </div>
  );
}
