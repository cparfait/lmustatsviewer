/**
 * Fenêtre « Mise à jour installée » : au premier lancement qui suit une mise à jour,
 * les nouveautés de la (ou des) version(s) installée(s), tirées du journal
 * (`lib/changelog.ts`). Elle souhaite la bienvenue, puis liste quelques nouveautés par leur
 * titre court (demande de Cris : pas de détail) ; le reste est compté par type, avec un lien
 * vers le journal complet. Version corrective (`patch`, D-98) : ses corrections seules, avec un
 * merci à la communauté, pour le joueur déjà sur la version complète qui précède.
 *
 * `WhatsNewHost` décide de l'ouverture (version installée plus récente que la
 * dernière vue, réglage actif, ni onboarding ni Live) ; fermer la fenêtre marque la
 * version installée comme vue. Réglage d'affichage désactivé : la version est
 * marquée comme vue en silence (le réactiver ne ressort pas tout l'historique).
 * Dans les deux cas suivent le choix de l'ingénieur (une seule fois par PC), puis la visite
 * guidée (demandes de Cris, D-83).
 *
 * Au-dessus des nouveautés : les téléchargements que cette version rend périmés
 * (`lib/postUpdate.ts`, ex. paquet de voix de l'ingénieur), mis à jour tout seuls
 * en arrière-plan dès le lancement (`WhatsNewHost`) ; la fenêtre montre
 * l'avancement, et un bouton pour réessayer en cas d'échec.
 *
 * Rendue dans `document.body` (portail), comme la fenêtre d'aide.
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check, Download, Heart, Loader2, Sparkles, Wrench, Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { DiscordIcon } from "@/components/DiscordIcon";
import { DISCORD_URL } from "@/lib/links";
import { APP_VERSION, CHANGELOG, normalizeItem, pickLang, type ChangelogEntry, type ChangelogItem } from "@/lib/changelog";
import { SECTION_META, leadSep, splitItem } from "@/lib/changelogView";
import { readsEnglishLog, translateEntries } from "@/lib/changelogTranslate";
import { afterUpdateStep, digestEntry, fixesDigest, isUpgrade, pendingEntries } from "@/lib/whatsNew";
import { autoRunUpdateTasks, pendingUpdateTasks, runUpdateTask, usePostUpdateRuns, type UpdateTask } from "@/lib/postUpdate";
import { toastError, toastSuccess } from "@/stores/dialogs";
import { useAppStore } from "@/stores/app";
import { useTourStore } from "@/stores/tour";
import { useWhatsNewStore } from "@/stores/whatsNew";
import { useShareInviteStore } from "@/stores/shareInvite";
import { EngineerPickModal } from "@/components/onboarding/EngineerPickModal";
import { FirstNameField } from "@/components/config/VoiceSetupRows";
import { cn } from "@/lib/utils";
import { TITLE_PANEL } from "@/lib/titles";

/** Ouvre la fenêtre au lancement qui suit une mise à jour. */
export function WhatsNewHost({ blocked, pickDue }: { blocked: boolean; /** Choix Derek / Nina jamais proposé. */ pickDue: boolean }) {
  const configLoaded = useAppStore((s) => s.configLoaded);
  const enabled = useAppStore((s) => s.whatsNew);
  const lastSeen = useAppStore((s) => s.lastSeenVersion);
  const tourOpen = useTourStore((s) => s.open);
  const open = useWhatsNewStore((s) => s.open);
  const tourPending = useWhatsNewStore((s) => s.tourPending);
  const shareSettled = useShareInviteStore((s) => s.settled);
  const { pathname } = useLocation();
  const { t } = useTranslation();

  useEffect(() => {
    if (!configLoaded || blocked || tourOpen || open) return;
    if (!isUpgrade(lastSeen)) return;
    if (enabled && pendingEntries(lastSeen).length) useWhatsNewStore.getState().show(false);
    else {
      void useAppStore.getState().setLastSeenVersion(APP_VERSION).catch(() => {});
      // Pas de fenêtre des nouveautés : la visite souhaite la bienvenue à sa place.
      useWhatsNewStore.getState().setTourPending(true, true);
    }
  }, [configLoaded, blocked, tourOpen, open, enabled, lastSeen]);

  const step = blocked
    ? null
    : afterUpdateStep({
        upgradeDue: configLoaded && isUpgrade(lastSeen),
        whatsNewOpen: open,
        readingLog: pathname === "/changelog",
        pickDue,
        tourOpen,
        tourPending,
        shareSettled,
      });

  // Invitation au partage (`CommunityInvite`) : elle s'ouvre, ou passe la main à la visite.
  useEffect(() => {
    if (step === "share") useShareInviteStore.getState().setDue();
  }, [step]);

  // Visite guidée après la mise à jour ; parti lire le journal complet, le joueur l'a en le quittant.
  useEffect(() => {
    if (step !== "tour") return;
    const { tourWelcome, setTourPending } = useWhatsNewStore.getState();
    setTourPending(false);
    useTourStore.getState().setOpen(true, tourWelcome);
  }, [step]);

  // Téléchargements périmés (voix de Derek, ses phrases préparées) : mis à jour tout seuls, hors Live et
  // hors accueil, une fois par lancement — le joueur qui ne clique pas a quand même
  // les nouveautés. L'ancien reste utilisé jusqu'au remplacement. Rien avant le choix de l'ingénieur.
  useEffect(() => {
    if (!configLoaded || blocked || pickDue) return;
    void autoRunUpdateTasks().then(({ ok, failed }) => {
      if (ok.some((task) => task.kind === "tts")) toastSuccess(t("voicePack.updateDone"));
      if (failed.length) toastError(t("config.assetDlError", { msg: String(failed[0].error) }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configLoaded, blocked, pickDue]);

  if (step === "pick") return <EngineerPickModal />;
  if (!open || blocked) return null;
  return <WhatsNewModal />;
}

function WhatsNewModal() {
  const { t, i18n } = useTranslation();
  const lastSeen = useAppStore((s) => s.lastSeenVersion);
  const preview = useWhatsNewStore((s) => s.preview);
  const version = useWhatsNewStore((s) => s.version);
  const lang = i18n.language;

  const entries = useMemo<ChangelogEntry[]>(() => {
    if (version) return CHANGELOG.filter((e) => e.version === version);
    return pendingEntries(preview ? "" : lastSeen);
  }, [version, preview, lastSeen]);

  const close = () => {
    if (!preview) {
      void useAppStore.getState().setLastSeenVersion(APP_VERSION).catch(() => {});
      useWhatsNewStore.getState().setTourPending(true);
    }
    useWhatsNewStore.getState().close();
  };

  // Version corrective seule à l'écran : petite page des corrections (D-98).
  const fixesOnly = entries.length > 0 && entries.every((e) => e.patch);
  // Au lancement, la version installée : un joueur venu de plus loin lit la version complète
  // qui précède la corrective, pas son numéro.
  const shownVersion = preview || fixesOnly ? (entries[0]?.version ?? APP_VERSION) : APP_VERSION.split("-")[0];
  const title = fixesOnly
    ? t("whatsNew.fixesTitle", { version: shownVersion })
    : preview
      ? t("whatsNew.title", { version: shownVersion })
      : `${t("onboarding.welcome")} ${shownVersion}`;

  // Prénom jamais saisi : on le demande ici (les installations antérieures n'ont pas
  // vu la question de l'accueil). Figé à l'ouverture : le bloc reste pendant la saisie.
  const [askName] = useState(() => !useAppStore.getState().radioDriverName);

  // Téléchargements périmés par la version installée (aussi dans l'aperçu : ils restent à faire).
  const [tasks, setTasks] = useState<UpdateTask[]>([]);
  useEffect(() => {
    let gone = false;
    void pendingUpdateTasks().then((list) => !gone && setTasks(list));
    return () => {
      gone = true;
    };
  }, []);

  return (
    // Muette à l'ouverture (demande de Cris, 2026-12-14).
    <Modal label={title} onClose={close} speech={false} className="p-4">
      <ModalCard size="lg">
        <ModalHeader
          icon={fixesOnly ? Wrench : Sparkles}
          eyebrow={t(preview ? "whatsNew.kickerPreview" : "whatsNew.kicker")}
          title={title}
          onClose={close}
        />

        {/* Contenu */}
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-4">
          {askName && (
            <section className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
              <h3 className={TITLE_PANEL}>{t("config.firstNameAsk")}</h3>
              <FirstNameField />
            </section>
          )}
          {tasks.length > 0 && <UpdateTasks tasks={tasks} lang={lang} />}
          {entries.length === 0 && <p className="text-sm text-muted-foreground">{t("whatsNew.empty")}</p>}
          {entries.map((entry) =>
            entry.patch ? (
              <FixesBlock key={entry.version} entry={entry} lang={lang} showVersion={entries.length > 1} onNavigate={close} />
            ) : (
              <EntryBlock key={entry.version} entry={entry} lang={lang} showVersion={entries.length > 1} onNavigate={close} />
            ),
          )}
        </div>

        {/* Pied */}
        <ModalFooter>
          {readsEnglishLog(lang) && entries.length > 0 && (
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => void translateEntries(entries, lang)}>
              <Languages className="h-3.5 w-3.5" />
              {t("changelog.translate")}
            </Button>
          )}
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-[#5865F2]"
          >
            <DiscordIcon className="h-3.5 w-3.5 shrink-0 text-[#5865F2]" />
            <span>{t("whatsNew.thanks")}</span>
          </a>
          <Link
            to="/changelog"
            onClick={close}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
          >
            {t("whatsNew.fullLog")}
            <ArrowRight className="h-3 w-3" />
          </Link>
          <Button size="sm" onClick={close}>
            {t("whatsNew.close")}
          </Button>
        </ModalFooter>
      </ModalCard>
    </Modal>
  );
}

/** « À mettre à jour » : une ligne par téléchargement périmé, mis à jour tout seul (bouton si échec). */
function UpdateTasks({ tasks, lang }: { tasks: UpdateTask[]; lang: string }) {
  const { t } = useTranslation();
  const runs = usePostUpdateRuns((s) => s.runs);
  const langName = (code: string) => {
    try {
      return new Intl.DisplayNames([lang], { type: "language" }).of(code) ?? code.toUpperCase();
    } catch {
      return code.toUpperCase();
    }
  };
  const run = async (task: UpdateTask) => {
    try {
      await runUpdateTask(task);
    } catch (e) {
      toastError(t("config.assetDlError", { msg: String(e) }));
    }
  };

  return (
    <section className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <div>
        <h3 className={TITLE_PANEL}>{t("postUpdate.title")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("postUpdate.intro")}</p>
      </div>
      <ul className="flex flex-col gap-2">
        {tasks.map((task) => {
          const r = runs[task.id];
          const st = r && !r.failed ? r : undefined;
          return (
            <li key={task.id} className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{t(`postUpdate.task_${task.kind}`, { name: task.name, lang: langName(task.lang) })}</div>
                <p className="text-xs text-muted-foreground">{t(`postUpdate.task_${task.kind}Desc`)}</p>
              </div>
              {st?.done ? (
                <span className="flex items-center gap-1 text-xs text-success">
                  <Check className="h-3.5 w-3.5" />
                  {t("postUpdate.done")}
                </span>
              ) : st ? (
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="relative h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                    <span className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width]" style={{ width: `${st.pct}%` }} />
                  </span>
                  <span className="w-9 text-right tabular-nums">{st.pct}%</span>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                </span>
              ) : (
                <Button size="sm" className="h-7 gap-1.5" onClick={() => void run(task)}>
                  <Download className="h-3.5 w-3.5" />
                  {t("postUpdate.btn", { size: task.sizeMb })}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EntryBlock({
  entry,
  lang,
  showVersion,
  onNavigate,
}: {
  entry: ChangelogEntry;
  lang: string;
  showVersion: boolean;
  onNavigate: () => void;
}) {
  const { t } = useTranslation();
  const { highlights, plain, rest } = digestEntry(entry);
  const restParts = (Object.keys(rest) as (keyof typeof rest)[]).map((kind) =>
    t(`whatsNew.rest_${kind}`, { count: rest[kind] ?? 0 }),
  );

  return (
    <section className="flex flex-col gap-3">
      {showVersion && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded bg-primary/15 px-1.5 py-0.5 font-bold text-primary">v{entry.version}</span>
          <span className="font-mono">{entry.date}</span>
        </div>
      )}
      {(entry.headline || entry.intro) && (
        <div>
          {entry.headline && (
            <h3 className="text-base font-bold text-foreground">{pickLang(entry.headline, lang)}</h3>
          )}
          {entry.intro && <p className="mt-1 text-sm text-muted-foreground">{pickLang(entry.intro, lang)}</p>}
        </div>
      )}

      {highlights.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {highlights.map((it, i) => (
            <Highlight key={i} item={it} lang={lang} />
          ))}
        </ul>
      )}

      {plain.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {entry.sections.map((section) =>
            section.items
              .filter((it) => plain.includes(it))
              .map((it, i) => (
                <li key={`${section.kind}-${i}`} className="flex gap-2 text-sm text-foreground/90">
                  <span className={cn("select-none", SECTION_META[section.kind].color)}>
                    {SECTION_META[section.kind].icon}
                  </span>
                  <LeadText text={pickLang(normalizeItem(it).text, lang)} lang={lang} />
                </li>
              )),
          )}
        </ul>
      )}

      {restParts.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("whatsNew.andAlso", { list: restParts.join(" · ") })}{" "}
          <Link to="/changelog" onClick={onNavigate} className="font-medium text-primary hover:underline">
            {t("whatsNew.seeAll")}
          </Link>
        </p>
      )}
    </section>
  );
}

/** Version corrective (D-98) : ses quelques ajouts (titres courts), ses corrections, un merci à la communauté, le reste compté. */
function FixesBlock({
  entry,
  lang,
  showVersion,
  onNavigate,
}: {
  entry: ChangelogEntry;
  lang: string;
  showVersion: boolean;
  onNavigate: () => void;
}) {
  const { t } = useTranslation();
  const { added, fixes, rest } = fixesDigest(entry);
  const restParts = (Object.keys(rest) as (keyof typeof rest)[]).map((kind) =>
    t(`whatsNew.rest_${kind}`, { count: rest[kind] ?? 0 }),
  );

  return (
    <section className="flex flex-col gap-3">
      {showVersion && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded bg-primary/15 px-1.5 py-0.5 font-bold text-primary">v{entry.version}</span>
          <span className="font-mono">{entry.date}</span>
        </div>
      )}
      {added.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {added.map((it, i) => (
            <li key={i} className="flex gap-2 text-sm text-foreground/90">
              <span className={cn("select-none", SECTION_META.added.color)}>{SECTION_META.added.icon}</span>
              <LeadText text={pickLang(normalizeItem(it).text, lang)} lang={lang} />
            </li>
          ))}
        </ul>
      )}
      {fixes.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {fixes.map((it, i) => (
            <li key={i} className="flex gap-2 text-sm text-foreground/90">
              <span className={cn("select-none", SECTION_META.fixed.color)}>{SECTION_META.fixed.icon}</span>
              <LeadText text={pickLang(normalizeItem(it).text, lang)} lang={lang} full />
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm text-foreground">
        <Heart className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>{t("whatsNew.fixesThanks")}</span>
      </p>
      {restParts.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("whatsNew.andAlso", { list: restParts.join(" · ") })}{" "}
          <Link to="/changelog" onClick={onNavigate} className="font-medium text-primary hover:underline">
            {t("whatsNew.seeAll")}
          </Link>
        </p>
      )}
    </section>
  );
}

/** « Sujet : titre court », sujet en gras ; le texte entier est au survol et dans le journal. */
function LeadText({
  text,
  lang,
  accent = false,
  full = false,
}: {
  text: string;
  lang: string;
  accent?: boolean;
  /** Ligne entière après le sujet (page des corrections : peu de lignes, aucune coupée). */
  full?: boolean;
}) {
  const split = splitItem(text);
  const { lead } = split;
  const whole = lead ? text.slice(text.indexOf(lead) + lead.length).replace(/^\s*:\s*/, "") : text;
  const title = full ? whole.charAt(0).toUpperCase() + whole.slice(1) : split.title;
  return (
    <span className="text-foreground/90" title={text}>
      {lead && (
        <span className={cn("font-semibold", accent ? "text-primary" : "text-foreground")}>
          {lead}
          {leadSep(lang)}
        </span>
      )}
      {title}
    </span>
  );
}

function Highlight({ item, lang }: { item: ChangelogItem; lang: string }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      <span className="select-none leading-5 text-primary">★</span>
      <LeadText text={pickLang(normalizeItem(item).text, lang)} lang={lang} accent />
    </li>
  );
}
