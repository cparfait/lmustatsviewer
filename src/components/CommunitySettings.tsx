/**
 * Configuration → Communauté : partage des meilleurs tours (COMMUNITY-SPEC.md, lot 2).
 *
 * - Désactivé par défaut ; l'activation passe par un écran explicite (ce qui part / ce
 *   qui ne part jamais, nom LMU affiché en clair avec « Rester anonyme » sur le même
 *   écran — exigence RGPD art. 25-2, spec §9).
 * - Le nom affiché est le nom de pilote écrit par le jeu : non modifiable ici.
 * - Transparence : aperçu exact d'un envoi ; suppression réelle des données du serveur.
 * - « Rester anonyme » est décoché par défaut (décision mainteneur 2026-09-27) : le nom LMU
 *   qui sera affiché est écrit en clair sur l'écran d'activation, avec la case juste à côté.
 * - `CommunityInvite` : la même fenêtre, proposée avant la visite guidée (premier lancement,
 *   mise à jour ; D-88), puis une seule fois après un record personnel. Rien n'est partagé tant que le joueur n'a pas cliqué « Activer
 *   le partage » (consentement explicite) : le bouton est seulement mis en avant.
 */
import { HelpTip } from "@/components/ui/tooltip";
import { useBriefingSetting } from "@/lib/briefing";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Eye, Loader2, Send, ShieldCheck, Trash2, AlertTriangle, Trophy, Link2, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal as ModalShell, ModalBody, ModalCard, ModalHeader } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { community, isTauri, type CommunityPosition, type CommunityStats, type CommunityStatus, type MyCombo } from "@/lib/api";
import { cn, formatTime } from "@/lib/utils";
import { ClassBadge } from "@/components/ClassBadge";
import { TrackFlag } from "@/components/TrackFlag";
import { gapTone } from "@/lib/gapTone";
import { useAppStore } from "@/stores/app";
import { useTourStore } from "@/stores/tour";
import { useWhatsNewStore } from "@/stores/whatsNew";
import { useShareInviteStore } from "@/stores/shareInvite";
import { hasOnboardingClip, narrateOnboarding, stopOnboardingNarration } from "@/lib/onboardingNarration";
import { setTourVoiceEnabled, tourVoiceEnabled } from "@/lib/tourNarration";
import { INVITE_ROUND, nextInvite, type InviteState } from "@/lib/shareInvite";
import { confirmDialog, toast, toastError, toastSuccess } from "@/stores/dialogs";
import { classLabel } from "@/lib/staticData";

/** `speech={false}` : fenêtre muette (aperçu des données envoyées, activation du partage). */
function Modal({
  title,
  onClose,
  speech = true,
  actions,
  children,
}: {
  title: string;
  onClose: () => void;
  speech?: boolean;
  /** Boutons de l'en-tête, avant la croix. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <ModalShell label={title} onClose={onClose} speech={speech} className="p-4">
      <ModalCard size="md" className="max-w-2xl">
        <ModalHeader icon={Trophy} title={title} actions={actions} onClose={onClose} closeLabel={t("coach.close")} />
        <ModalBody className="p-5">{children}</ModalBody>
      </ModalCard>
    </ModalShell>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children?: React.ReactNode }) {
  return (
    <div className="cfg-row flex items-center justify-between gap-4 rounded-md border border-border p-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">
          <HelpTip content={desc}>{title}</HelpTip>
        </p>
        {desc && <p className="cfg-desc mt-0.5 text-xs text-muted-foreground">{desc}</p>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

export function CommunitySettings() {
  const { t, i18n } = useTranslation();
  const playerName = useAppStore((s) => s.playerName);
  const [status, setStatus] = useState<CommunityStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const steam = useSteamLogin();
  const [briefingOn, setBriefingOn] = useBriefingSetting();

  const refresh = useCallback(() => {
    if (!isTauri()) return;
    community.status().then(setStatus).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 15_000);
    return () => clearInterval(id);
  }, [refresh]);

  if (!isTauri()) {
    return <p className="text-sm text-muted-foreground">{t("community.notDesktop")}</p>;
  }

  const relative = (ts: number | null) => {
    if (!ts) return t("community.never");
    const diff = Math.round((ts * 1000 - Date.now()) / 60000);
    const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" });
    if (Math.abs(diff) < 60) return rtf.format(diff, "minute");
    if (Math.abs(diff) < 60 * 24) return rtf.format(Math.round(diff / 60), "hour");
    return rtf.format(Math.round(diff / 1440), "day");
  };

  const errorText = (e: string | null) => {
    if (!e) return null;
    if (e.startsWith("network") || e.startsWith("http_5") || e.startsWith("bad_ack") || e === "http_429")
      return t("community.errNetwork");
    if (e === "daily_quota") return t("community.errQuota");
    if (e === "http_401") return t("community.errAuth");
    if (isRefused(e)) return t("community.refusedText");
    if (e === "steam_required") return t("community.errSteam");
    return t("community.errGeneric", { error: e });
  };

  const shownName = status?.anonymous && status.tag ? t("community.anonTag", { tag: status.tag }) : playerName;

  const openPreview = async () => {
    try {
      setPreview(await community.preview());
    } catch (e) {
      toastError(String(e));
    }
  };

  const syncNow = async () => {
    setBusy(true);
    try {
      const r = await community.sync();
      if (r.error) toast(errorText(r.error) ?? r.error);
      else if (r.sent > 0) toastSuccess(t("community.syncDone", { count: r.sent }));
      else toast(t("community.syncNothing"));
    } catch (e) {
      toastError(String(e));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const onToggle = async (on: boolean) => {
    if (on) {
      setActivateOpen(true);
      return;
    }
    setBusy(true);
    try {
      setStatus(await community.disable());
      toast(t("community.disabledToast"));
    } catch (e) {
      if (isRefused(e)) await offerSteamDelete();
      else toastError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleAnon = async (value: boolean) => {
    setBusy(true);
    try {
      setStatus(await community.setAnonymous(value));
    } catch (e) {
      if (isRefused(e)) await offerSteamDelete();
      else toastError(t("community.errNetwork"));
    } finally {
      setBusy(false);
    }
  };

  /** Steam prouve que ce sont tes tours, sur un PC que le serveur ne connaît pas, ou plus. */
  const proveWithSteam = async (): Promise<boolean> => {
    try {
      const r = await steam.run("recover");
      if (r.status !== "ok" && r.status !== "cancelled") toastError(steamError(t, r.status));
      return r.status === "ok";
    } catch {
      toastError(t("community.steamFailed"));
      return false;
    }
  };

  const deleteNow = async () => {
    setBusy(true);
    try {
      setStatus(await community.deleteData());
      toastSuccess(t("community.deleteDone"));
    } catch (e) {
      if (isRefused(e)) await offerSteamDelete();
      else toastError(t("community.deleteFailed"));
    } finally {
      setBusy(false);
    }
  };

  /** Demande refusée : rien n'a été fait sur le serveur. On le dit, et Steam permet d'effacer. */
  const offerSteamDelete = async () => {
    refresh();
    const ok = await confirmDialog({
      title: t("community.refusedTitle"),
      message: t("community.refusedText"),
      confirmLabel: t("community.deleteRemoteBtn"),
      destructive: true,
    });
    if (ok && (await proveWithSteam())) await deleteNow();
  };

  const deleteData = async () => {
    const ok = await confirmDialog({
      title: t("community.deleteConfirmTitle"),
      message: t("community.deleteConfirmText"),
      confirmLabel: t("community.deleteBtn"),
      destructive: true,
    });
    if (!ok) return;
    // Aucune identité ici : partage fait depuis un autre PC.
    if (!status?.registered && !status?.vault_tag && !(await proveWithSteam())) return;
    await deleteNow();
  };

  // Avatar Steam (affiché par défaut) : le retirer ou le rétablir.
  const toggleAvatar = async (value: boolean) => {
    setBusy(true);
    try {
      setStatus(await community.setAvatar(value));
    } catch {
      toastError(t("community.errNetwork"));
    } finally {
      setBusy(false);
    }
  };
  const countryName = (code: string | null) => {
    if (!code) return t("community.countryNone");
    try {
      return new Intl.DisplayNames([i18n.language], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  };

  const linkSteam = async () => {
    try {
      const r = await steam.run("link");
      if (r.status === "ok") toastSuccess(t("community.steamLinkDone"));
      else if (r.status !== "cancelled") toastError(steamError(t, r.status));
    } catch {
      toastError(t("community.steamFailed"));
    } finally {
      refresh();
    }
  };

  const err = errorText(status?.last_error ?? null);

  return (
    <div className="space-y-3">
      <div className="cfg-row rounded-md border border-border p-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">
              <HelpTip content={t("community.shareDesc")}>{t("community.shareTitle")}</HelpTip>
            </p>
            <p className="cfg-desc mt-0.5 text-xs text-muted-foreground">{t("community.shareDesc")}</p>
          </div>
          <Switch checked={!!status?.enabled} disabled={busy || !status} onCheckedChange={onToggle} />
        </div>
        {status?.registered && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              [t("community.statSent"), String(status.sent)],
              [t("community.statPending"), String(status.pending)],
              [t("community.statLast"), relative(status.last_sent_at)],
              [t("community.statName"), shownName],
            ].map(([k, v]) => (
              <div key={k} className="rounded-md bg-muted/50 px-3 py-2">
                <p className="text-xs text-muted-foreground">{k}</p>
                <p className="truncate text-sm font-semibold">{v}</p>
              </div>
            ))}
          </div>
        )}
        {err && (status?.enabled || isRefused(status?.last_error)) && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {err}
          </p>
        )}
        {status && status.rejected > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">{t("community.rejectedNote", { count: status.rejected })}</p>
        )}
        {status?.registered && status.tag && (
          <p className="mt-2 text-[11px] text-muted-foreground">{t("community.tagNote", { tag: status.tag })}</p>
        )}
        {status?.registered && <p className="mt-2 text-[11px] text-muted-foreground">{t("community.disableNote")}</p>}
        {status?.enabled && (
          <div className="mt-3">
            <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={syncNow}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {t("community.syncNow")}
            </Button>
          </div>
        )}
      </div>

      <Row title={`${t("community.nameTitle")} : ${playerName}`} desc={t("community.nameDesc")}>
        {status?.registered && (
          <label className="flex items-center gap-2 text-sm font-medium">
            {t("community.anonymous")}
            <Switch checked={status.anonymous} disabled={busy} onCheckedChange={toggleAnon} />
          </label>
        )}
      </Row>

      {status?.registered && (
        <Row
          title={t("community.avatarTitle")}
          desc={`${t("community.avatarDesc")} ${t("community.countryLine", { country: countryName(status.nationality) })}`}
        >
          <div className="flex flex-col items-end gap-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              {t("community.avatarSwitch")}
              <Switch checked={status.avatar} disabled={busy || steam.waiting || status.anonymous} onCheckedChange={toggleAvatar} />
            </label>
            <AvatarFetch status={status} onDone={refresh} />
          </div>
        </Row>
      )}

      {status?.registered && (
        <Row title={t("community.steamTitle")} desc={status.steam_linked ? t("community.steamLinkedDesc") : t("community.steamDesc")}>
          {steam.waiting ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t("community.steamWaiting")}
              <Button size="sm" variant="ghost" onClick={steam.cancel}>
                {t("community.steamCancel")}
              </Button>
            </div>
          ) : status.steam_linked ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" />
              {t("community.steamLinked")}
            </span>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={linkSteam}>
              <Link2 className="h-3.5 w-3.5" />
              {t("community.steamLink")}
            </Button>
          )}
        </Row>
      )}

      <Row title={t("briefing.settingTitle")} desc={t("briefing.settingDesc")}>
        <Switch checked={briefingOn} onCheckedChange={(v: boolean) => setBriefingOn(v)} />
      </Row>

      <Row title={t("community.previewTitle")} desc={t("community.previewDesc")}>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={openPreview}>
          <Eye className="h-3.5 w-3.5" />
          {t("community.previewBtn")}
        </Button>
      </Row>

      {status?.registered || status?.vault_tag ? (
        <Row title={t("community.deleteTitle")} desc={t("community.deleteDesc")}>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
            disabled={busy || steam.waiting}
            onClick={deleteData}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t("community.deleteBtn")}
          </Button>
        </Row>
      ) : (
        // Rien de partagé depuis ce PC : effacer ne concerne qu'un partage fait ailleurs.
        <Row title={t("community.deleteTitle")} desc={t("community.deleteRemoteDesc")}>
          {steam.waiting ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t("community.steamWaiting")}
              <Button size="sm" variant="ghost" onClick={steam.cancel}>
                {t("community.steamCancel")}
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" className="gap-1.5 text-muted-foreground" disabled={busy || !status} onClick={deleteData}>
              <Trash2 className="h-3.5 w-3.5" />
              {t("community.deleteRemoteBtn")}
            </Button>
          )}
        </Row>
      )}

      {activateOpen && status && (
        <ActivateDialog
          status={status}
          onClose={() => setActivateOpen(false)}
          onActivated={async (s) => {
            setStatus(s);
            setActivateOpen(false);
            await syncNow();
          }}
        />
      )}

      {preview !== null && (
        <Modal title={t("community.previewModalTitle")} onClose={() => setPreview(null)} speech={false}>
          {preview ? (
            <pre className="max-h-[60vh] overflow-auto rounded-md bg-muted/60 p-3 text-xs leading-relaxed">{preview}</pre>
          ) : (
            <p className="text-sm text-muted-foreground">{t("community.previewEmpty")}</p>
          )}
          <div className="mt-4 flex justify-end">
            <Button size="sm" variant="outline" onClick={() => setPreview(null)}>
              {t("community.close")}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

type DialogVariant = "settings" | "invite" | "record";

/** « Voici la place que vous auriez » : le bénéfice du partage, montré avant l'activation. */
function Teaser({ combo }: { combo: MyCombo | null }) {
  const { t } = useTranslation();
  const [pos, setPos] = useState<CommunityPosition | null>(null);
  const [drivers, setDrivers] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    if (combo) {
      const q = { track: combo.track, course: combo.track_course, class: combo.car_class };
      community
        .get<CommunityPosition>("combos/position", { ...q, time: combo.best })
        .then((p) => alive && setPos(p))
        .catch(() => {});
    }
    community
      .get<CommunityStats>("stats")
      .then((s) => alive && setDrivers(s?.drivers ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [combo]);

  if (combo && pos && pos.drivers > 0) {
    const record = combo.best - pos.gap_best;
    return (
      <div className="mb-4 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3">
        <p className="mb-2 text-xs font-semibold text-sky-700 dark:text-sky-300">{t("community.inviteExample")}</p>
        <p className="flex items-center gap-2 text-sm font-semibold">
          <TrackFlag track={combo.track} className="h-4 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />
          <span className="min-w-0 truncate">{combo.track_course}</span>
          <ClassBadge carClass={combo.car_class} size="sm" />
        </p>
        {/* Place, temps et écart au 1er : mêmes couleurs que la page Classements. */}
        <div className="mt-2 flex flex-wrap items-end gap-x-8 gap-y-2">
          <span>
            <span className="block text-xs text-muted-foreground">{t("community.invitePlace")}</span>
            <span className="text-2xl font-extrabold leading-none text-primary">{pos.rank}</span>
            <span className="text-sm text-muted-foreground"> {t("community.inviteDrivers", { count: pos.drivers })}</span>
          </span>
          <span>
            <span className="block text-xs text-muted-foreground">{t("community.inviteLap")}</span>
            <span className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-500">{formatTime(combo.best)}</span>
          </span>
          {pos.rank > 1 && record > 0 && (
            <span>
              <span className="block text-xs text-muted-foreground">{t("community.inviteGap")}</span>
              <span className={cn("font-mono text-lg", gapTone(pos.gap_best / record))}>+{pos.gap_best.toFixed(3)}</span>
            </span>
          )}
        </div>
      </div>
    );
  }
  if (!drivers) return null;
  return (
    <p className="mb-4 rounded-lg border border-border bg-muted/40 p-3 text-sm font-bold">
      {t("community.teaserDrivers", { count: drivers })}
    </p>
  );
}

/**
 * Avatar voulu mais pas encore disponible (installation liée avant la 1.0.9, ou avatar
 * rétabli) : une connexion Steam, en un clic, le récupère. Rien sinon.
 */
export function AvatarFetch({ status, onDone, withDecline = false }: { status: CommunityStatus; onDone: () => void; withDecline?: boolean }) {
  const { t } = useTranslation();
  const steam = useSteamLogin();
  const [busy, setBusy] = useState(false);
  if (!status.registered || !status.steam_linked || status.anonymous || !status.avatar || status.avatar_ready) return null;
  const fetchAvatar = async () => {
    try {
      const r = await steam.run("avatar");
      if (r.status === "ok") toastSuccess(t("community.avatarDone"));
      else if (r.status !== "cancelled") toastError(steamError(t, r.status));
    } catch {
      toastError(t("community.steamFailed"));
    } finally {
      onDone();
    }
  };
  const decline = async () => {
    setBusy(true);
    try {
      await community.setAvatar(false);
    } catch {
      toastError(t("community.errNetwork"));
    } finally {
      setBusy(false);
      onDone();
    }
  };
  if (steam.waiting) {
    return (
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {t("community.steamWaiting")}
        <Button size="sm" variant="ghost" onClick={steam.cancel}>
          {t("community.steamCancel")}
        </Button>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={fetchAvatar}>
        <Link2 className="h-3.5 w-3.5" />
        {t("community.avatarFetch")}
      </Button>
      {withDecline && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={decline}>
          {t("community.avatarDecline")}
        </Button>
      )}
    </span>
  );
}

/** Le serveur ne reconnaît plus ce PC (`community.rs`) : ce qui était demandé n'a pas été fait. */
const isRefused = (e: unknown) => String(e).includes("access_refused");

type SteamResult = { status: string; tag: string | null; anonymous: boolean | null; existing?: boolean | null };

/**
 * Connexion Steam : ouvre la page officielle de Steam dans le navigateur, puis interroge
 * le serveur toutes les 2 s (10 min au plus) jusqu'au résultat.
 */
function useSteamLogin() {
  const [waiting, setWaiting] = useState(false);
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const run = async (mode: "register" | "link" | "recover" | "avatar"): Promise<SteamResult> => {
    stop.current = false;
    setWaiting(true);
    try {
      const { url, poll_id } = await community.steamStart(mode);
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
      const until = Date.now() + 10 * 60_000;
      while (!stop.current && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 2000));
        const r = await community.steamPoll(poll_id);
        if (r.status !== "pending") return r;
      }
      return { status: stop.current ? "cancelled" : "expired", tag: null, anonymous: null };
    } finally {
      setWaiting(false);
    }
  };
  return {
    waiting,
    run,
    cancel: () => {
      stop.current = true;
    },
  };
}

const steamError = (t: (k: string) => string, status: string) =>
  status === "not_found"
    ? t("community.steamNotFound")
    : status === "taken"
      ? t("community.steamTaken")
      : status === "other_account"
        ? t("community.avatarOtherAccount")
        : t("community.steamFailed");

/**
 * Fenêtre d'activation du partage : bénéfice (invitation), ce qui part en une phrase (sessions
 * passées comprises), nom LMU non modifiable. « Rester anonyme » n'est proposé que depuis la
 * Configuration, où se trouve aussi l'aperçu exact d'un envoi.
 * N'active rien tant que le joueur n'a pas cliqué « Activer le partage ».
 */
/**
 * Explication de l'invitation, dite par l'ingénieur (demande de Cris, 2026-12-17) : piste livrée
 * avec l'app, même préférence que la voix de l'accueil. Langue sans piste : ni voix ni bouton.
 */
function useInviteVoice(active: boolean) {
  const { t, i18n } = useTranslation();
  const text = t("onboardingVoice.shareInvite");
  const lang = i18n.language;
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(tourVoiceEnabled);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void hasOnboardingClip("shareInvite", lang, text).then((ok) => alive && setAvailable(ok));
    return () => {
      alive = false;
    };
  }, [active, lang, text]);
  useEffect(() => {
    if (!active || !available || !on) return;
    void narrateOnboarding("shareInvite", lang, text);
    return stopOnboardingNarration;
  }, [active, available, on, lang, text]);
  const label = t(on ? "tour.voiceOn" : "tour.voiceOff");
  return available ? (
    <Button
      variant="ghost"
      size="icon"
      className="h-8 w-8"
      aria-label={label}
      title={label}
      onClick={() => {
        setTourVoiceEnabled(!on);
        setOn(!on);
      }}
    >
      {on ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4" />}
    </Button>
  ) : null;
}

function ActivateDialog({
  status,
  variant = "settings",
  combo = null,
  onClose,
  onActivated,
}: {
  status: CommunityStatus;
  variant?: DialogVariant;
  /** Combo mis en avant dans l'aperçu de place (invitation / record). */
  combo?: MyCombo | null;
  onClose: () => void;
  onActivated: (s: CommunityStatus) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const playerName = useAppStore((s) => s.playerName);
  const invite = variant !== "settings";
  // Décochée à chaque activation (demande de Cris, 2026-12-14) : la désactivation passe le
  // joueur en anonyme côté serveur, il ne faut pas le reprendre à la réactivation.
  const [anon, setAnon] = useState(status.enabled ? status.anonymous : false);
  const [busy, setBusy] = useState(false);
  const activateRef = useRef<HTMLButtonElement>(null);
  // Connexion Steam obligatoire : elle crée l'identité, ou reprend celle du compte Steam.
  const steam = useSteamLogin();
  const voiceButton = useInviteVoice(variant === "invite");

  useEffect(() => {
    if (invite) activateRef.current?.focus();
  }, [invite]);

  const activate = async () => {
    stopOnboardingNarration();
    setBusy(true);
    try {
      // Rien ne part sans lien Steam : connexion d'abord (sauf installation déjà liée).
      let recovered: string | null = null;
      if (!(status.registered && status.steam_linked)) {
        let r: SteamResult;
        try {
          r = await steam.run("register");
        } catch {
          // Serveur qui ne connaît pas (encore) la connexion Steam, navigateur indisponible…
          toastError(t("community.steamFailed"));
          return;
        }
        if (r.status !== "ok") {
          if (r.status !== "cancelled") toastError(steamError(t, r.status));
          return;
        }
        if (r.existing && r.tag) recovered = r.tag;
      }
      // Sessions passées toujours incluses (demande de Cris, 2026-12-15) : la phrase du haut le dit.
      const s = await community.enable(true, anon);
      toastSuccess(recovered ? t("community.steamRecovered", { tag: recovered }) : t("community.enabledToast"));
      await onActivated(s);
    } catch {
      toastError(t("community.activateFailed"));
    } finally {
      setBusy(false);
    }
  };

  const title =
    variant === "record" ? t("community.recordTitle") : variant === "invite" ? t("community.inviteTitle") : t("community.activateTitle");

  return (
    <>
      <Modal title={title} onClose={onClose} speech={false} actions={voiceButton}>
        {variant === "record" && combo && (
          <p className="mb-3 text-sm font-semibold">
            {t("community.recordHook", { time: formatTime(combo.best), track: combo.track_course, cls: classLabel(combo.car_class) })}
          </p>
        )}
        {/* Courte exprès (D-88, point 7) : à quoi ça sert et la place du joueur. */}
        {invite && <p className="mb-4 text-sm">{t("community.inviteWhy")}</p>}
        {invite && <Teaser combo={combo} />}
        {!invite && <p className="text-sm text-muted-foreground">{t("community.activateIntro")}</p>}

        {/* Nom affiché et anonymat : seulement depuis la Configuration (demandes de Cris, 15 et 16/12). */}
        {!invite && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
            <span className="text-sm">
              <span className="text-muted-foreground">{t("community.nameAs")}</span>{" "}
              <b>{anon ? t("community.anonPending") : playerName}</b>
            </span>
            <label className="flex items-center gap-2 text-sm">
              {t("community.anonymous")}
              <Switch checked={anon} onCheckedChange={setAnon} />
            </label>
          </div>
        )}

        {steam.waiting && (
          <p className="mt-3 flex items-center gap-2 text-xs font-medium">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {t("community.steamWaiting")}
            <button type="button" className="underline" onClick={steam.cancel}>
              {t("community.steamCancel")}
            </button>
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <div className="flex items-center gap-2">
            {/* Partager d'abord, « Plus tard » ensuite (Cris, 2026-12-16). */}
            <Button
              ref={activateRef}
              size={invite ? "default" : "sm"}
              className={invite ? "gap-1.5 px-5" : "gap-1.5"}
              disabled={busy}
              onClick={activate}
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              {busy
                ? t("community.activating")
                : status.registered && status.steam_linked
                  ? t("community.activate")
                  : t("community.activateSteam")}
            </Button>
            <Button
              variant="outline"
              size={invite ? "default" : "sm"}
              onClick={onClose}
            >
              {t("community.later")}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** Suivi de l'invitation sur ce PC (`lib/shareInvite.ts`). */
const INVITE_KEY = "lmu.communityInvite";
const comboKey = (c: MyCombo) => `${c.track}|${c.track_course}|${c.car_class}`;

function readInvite(): InviteState | null {
  try {
    return JSON.parse(localStorage.getItem(INVITE_KEY) ?? "null") as InviteState | null;
  } catch {
    return null;
  }
}
const writeInvite = (s: InviteState) => localStorage.setItem(INVITE_KEY, JSON.stringify(s));

interface InviteShow {
  status: CommunityStatus;
  variant: "invite" | "record";
  combo: MyCombo | null;
  combos: MyCombo[];
}

/**
 * Invitation au partage : avant la visite guidée quand elle est due (`useShareInviteStore`), sinon au
 * lancement ; puis une seule fois après un record personnel. Sans rien à proposer, elle passe la main.
 */
export function CommunityInvite({ blocked }: { blocked: boolean }) {
  const { t } = useTranslation();
  const playerName = useAppStore((s) => s.playerName);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const tourOpen = useTourStore((s) => s.open);
  const tourPending = useWhatsNewStore((s) => s.tourPending);
  const due = useShareInviteStore((s) => s.due);
  const [show, setShow] = useState<InviteShow | null>(null);

  useEffect(() => {
    if (blocked || tourOpen || show) return;
    // Nouveautés et choix de l'ingénieur d'abord : `WhatsNewHost` dit quand c'est son tour.
    if (tourPending && !due) return;
    const { settle, setOpen } = useShareInviteStore.getState();
    const state = readInvite();
    const offer = nextInvite(state);
    if (!isTauri() || !playerName || !offer) {
      settle();
      return;
    }
    const open = (s: InviteShow) => {
      setOpen();
      setShow(s);
    };
    let alive = true;
    // Base locale trop lente à répondre : la visite n'attend pas plus longtemps.
    const giveUp = due ? setTimeout(settle, 6000) : undefined;
    const id = setTimeout(async () => {
      try {
        const [status, combos] = await Promise.all([community.status(), community.myCombos()]);
        if (!alive) return;
        if (status.enabled || status.registered) {
          writeInvite({ stage: "done" });
          settle();
          return;
        }
        if (offer === "invite") {
          open({ status, variant: "invite", combo: combos[0] ?? null, combos });
          return;
        }
        const pb = combos.find((c) => {
          const before = state?.bests?.[comboKey(c)];
          return before != null && c.best < before - 0.0005;
        });
        if (pb) open({ status, variant: "record", combo: pb, combos });
        else settle();
      } catch {
        /* lecture impossible : on réessaiera au prochain lancement / import */
        if (alive) settle();
      }
    }, due ? 0 : offer === "record" ? 1000 : 2500);
    return () => {
      alive = false;
      clearTimeout(id);
      clearTimeout(giveUp);
    };
  }, [blocked, tourOpen, tourPending, due, playerName, dataVersion, show]);

  if (!show || blocked) return null;

  const close = (activated: boolean) => {
    if (!activated && show.variant === "invite") {
      writeInvite({ stage: "record", round: INVITE_ROUND, bests: Object.fromEntries(show.combos.map((c) => [comboKey(c), c.best])) });
    } else {
      writeInvite({ stage: "done" });
    }
    setShow(null);
    useShareInviteStore.getState().settle();
  };

  return (
    <ActivateDialog
      status={show.status}
      variant={show.variant}
      combo={show.combo}
      onClose={() => close(false)}
      onActivated={async () => {
        close(true);
        try {
          const r = await community.sync();
          if (!r.error && r.sent > 0) toastSuccess(t("community.syncDone", { count: r.sent }));
        } catch {
          /* la synchro de fond réessaiera */
        }
      }}
    />
  );
}
