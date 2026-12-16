import { Link, useSearchParams } from "react-router";
import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { community, type CommunitySharedSetupItem, type SetupGroup, type SetupDiffSection, setups as setupsApi } from "@/lib/api";
import { ArrowLeft, ArrowLeftRight, AlertTriangle, Combine, Globe, Loader2 } from "lucide-react";
import { formatTime } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { ClassBadge } from "@/components/ClassBadge";
import { CarLogo } from "@/components/CarLogo";
import { SetupCompareAiPanel } from "@/components/SetupCompareAiPanel";
import { SetupPicker } from "@/components/SetupPicker";
import { SetupCompareRulesPanel } from "@/components/SetupCompareRulesPanel";
import { SetupMixBar } from "@/components/SetupMixBar";
import { pickId } from "@/lib/setupMix";
import { groupByGarage, type GarageTab } from "@/lib/setupParams";
import { normalizeSetupDiffs } from "@/lib/setupDiffNormalize";
import { agreeCounts } from "@/lib/slavicAgreement";

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Titre de chaque onglet du garage (mêmes libellés que la fiche setup). */
const GARAGE_TAB_KEYS: Record<GarageTab, string> = {
  drivetrain: "setupDetail.tabDrivetrain",
  wheels: "setupDetail.tabWheels",
  suspension: "setupDetail.tabSuspension",
  dampers: "setupDetail.tabDampers",
  chassis: "setupDetail.tabChassis",
  meta: "setupDetail.tabMeta",
};

function findSetupInfo(groups: SetupGroup[], id: number | null) {
  if (!id) return null;
  for (const g of groups) {
    for (const track of g.tracks) {
      const s = track.setups.find((s) => s.id === id);
      if (s) return { setup: s, car: g.car, car_class: g.car_class, circuit: track.name };
    }
  }
  return null;
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function SetupCompare() {
  const { t, i18n } = useTranslation();
  const [allGroups, setAllGroups] = useState<SetupGroup[]>([]);
  const [selectedA, setSelectedA] = useState<number | null>(null);
  const [selectedB, setSelectedB] = useState<number | null>(null);
  const [diffs, setDiffs] = useState<SetupDiffSection[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  // « Comparer au mien » : B = setup partagé en ligne (`?shared=<id>`), lu sans
  // compter de téléchargement et jamais enregistré ; A = un de mes setups (`?a=<id>`).
  const [params] = useSearchParams();
  const sharedId = Number(params.get("shared")) || null;
  const [shared, setShared] = useState<CommunitySharedSetupItem | null>(null);
  const [sharedFailed, setSharedFailed] = useState(false);
  // Réglages pris de B pour un setup mixte (vidés à chaque nouvelle comparaison).
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => setPicked(new Set()), [diffs]);
  // Réglages rangés comme au garage (onglet → rubrique), libellés du jeu dans la langue de l'interface.
  const garageDiffs = useMemo(
    () => (diffs ? groupByGarage(diffs, (p) => p.key) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- i18n.language : libellés à recalculer au changement de langue
    [diffs, i18n.language],
  );
  const pick = (ids: string[], fromB: boolean) =>
    setPicked((cur) => {
      const n = new Set(cur);
      for (const id of ids) {
        if (fromB) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  useEffect(() => { loadSetups(); }, []);

  useEffect(() => {
    if (!sharedId) return;
    let alive = true;
    setShared(null);
    setSharedFailed(false);
    community
      .setupItem(sharedId)
      .then((it) => {
        if (!alive) return;
        if (it) setShared(it);
        else setSharedFailed(true);
      })
      .catch(() => alive && setSharedFailed(true));
    return () => {
      alive = false;
    };
  }, [sharedId]);

  // Mon setup proposé d'office : celui demandé (`?a=`), sinon le plus récent de la
  // même voiture sur le même circuit.
  useEffect(() => {
    if (!shared || selectedA) return;
    const wanted = Number(params.get("a")) || null;
    if (wanted) {
      setSelectedA(wanted);
      return;
    }
    const mine = allGroups
      .filter((g) => g.car === shared.car_model)
      .flatMap((g) => g.tracks.filter((tr) => tr.name === shared.track).flatMap((tr) => tr.setups))
      .sort((x, y) => y.updated_at.localeCompare(x.updated_at))[0];
    if (mine) setSelectedA(mine.id);
  }, [shared, allGroups, selectedA, params]);

  // Les deux côtés connus : comparaison lancée d'elle-même.
  useEffect(() => {
    if (shared && selectedA && !diffs && !comparing) void runCompare(selectedA, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared, selectedA]);

  async function loadSetups() {
    setLoading(true);
    try {
      const data = await setupsApi.list();
      setAllGroups(
        [...data].sort((a, b) => {
          const cls = a.car_class.localeCompare(b.car_class);
          return cls !== 0 ? cls : a.car.localeCompare(b.car);
        })
      );
    } catch {
      setAllGroups([]);
    } finally {
      setLoading(false);
    }
  }

  async function runCompare(a: number, b: number | null) {
    setComparing(true);
    try {
      // Même valeur écrite autrement (gomme, tours estimés, nombres) : pas un écart ; bruit masqué.
      const raw = shared && b == null ? await setupsApi.compareWithContent(a, shared.svm) : b != null ? await setupsApi.compare(a, b) : null;
      setDiffs(raw ? normalizeSetupDiffs(raw) : null);
    } catch {
      setDiffs(null);
    } finally {
      setComparing(false);
    }
  }

  async function handleCompare() {
    if (shared && selectedA) return runCompare(selectedA, null);
    if (!selectedA || !selectedB) return;
    await runCompare(selectedA, selectedB);
  }

  // Inverser A et B : si une comparaison est affichée, elle est refaite aussitôt
  // dans l'autre sens (plutôt que d'effacer le résultat).
  function handleSwap() {
    const a = selectedB;
    const b = selectedA;
    setSelectedA(a);
    setSelectedB(b);
    if (diffs && a && b) void runCompare(a, b);
    else setDiffs(null);
  }

  const totalDiffs = diffs
    ? diffs.reduce((acc, s) => acc + s.params.filter((p) => p.is_diff).length, 0)
    : 0;

  const infoA = findSetupInfo(allGroups, selectedA);
  // Côté B en ligne : mêmes champs qu'un setup local, pour l'IA et les règles.
  const infoB = shared
    ? {
        setup: { id: -1, name: `${shared.name} (${shared.author.name ?? shared.author.tag})`, svm_path: "", updated_at: shared.created_at, setup_type: shared.setup_type, source: "community", linked_session_id: null, best_lap: shared.best_lap },
        car: shared.car_model,
        car_class: shared.car_class,
        circuit: shared.track,
      }
    : findSetupInfo(allGroups, selectedB);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* En-tête */}
      <div>
        <Link to="/setups" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="h-3 w-3" /> {t("setupCompare.backToSetups")}
        </Link>
        <h1 className="font-garage text-3xl font-semibold uppercase tracking-wide">{t("setupCompare.title")}</h1>
      </div>

      {/* Sélecteur A / B */}
      <Card>
        <CardContent className="p-5">
          <div className="flex items-start gap-3">
            {/* Setup A */}
            <SetupPicker
              side="A"
              groups={allGroups}
              selected={selectedA}
              other={infoB}
              onSelect={(id) => { setSelectedA(id); setDiffs(null); }}
            />

            {/* Bouton swap central */}
            <div className="flex flex-col items-center gap-1 pt-4 shrink-0">
              <button
                onClick={handleSwap}
                disabled={!!sharedId || (!selectedA && !selectedB)}
                title={t("setupCompare.swap")}
                aria-label={t("setupCompare.swap")}
                className="p-2 rounded-lg border border-border hover:border-primary/50 hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors disabled:opacity-30 disabled:pointer-events-none"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            </div>

            {/* Setup B : choisi, ou setup partagé en ligne (fixe) */}
            {sharedId ? (
              <SharedSide item={shared} failed={sharedFailed} />
            ) : (
              <SetupPicker
                side="B"
                groups={allGroups}
                selected={selectedB}
                other={infoA}
                onSelect={(id) => { setSelectedB(id); setDiffs(null); }}
              />
            )}
          </div>

          {/* Barre d'action */}
          <div className="flex items-center justify-end gap-3 mt-5 pt-4 border-t border-border/60">
            {diffs && (
              <Badge variant="default" className="gap-1.5">
                <AlertTriangle className="h-3 w-3" />
                {agreeCounts(`${totalDiffs} ${totalDiffs === 1 ? t("setupCompare.diffs") : t("setupCompare.diffs_many")}`, i18n.language)}
              </Badge>
            )}
            <Button
              size="sm"
              className="gap-1.5"
              onClick={handleCompare}
              disabled={!selectedA || (sharedId ? !shared : !selectedB) || comparing}
            >
              {comparing
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <ArrowLeftRight className="h-4 w-4" />}
              {t("setupCompare.compare")}
            </Button>
          </div>

          {/* Setup mixte : dire qu'on peut choisir les réglages, et y mener. */}
          {diffs && !shared && totalDiffs > 0 && infoA && infoB && infoA.car === infoB.car && (
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md bg-sky-500/5 px-3 py-2 text-xs text-muted-foreground">
              <Combine className="h-4 w-4 shrink-0 text-sky-600" />
              <span className="min-w-0 flex-1">{t("setupCompare.mixIntro")}</span>
              <Button size="sm" variant="outline" className="h-7" onClick={() => document.getElementById("compare-diffs")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                {t("setupCompare.mixPick")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Analyse IA des écarts (seulement si le Coach IA est configuré) : en tête. */}
      {diffs && infoA && infoB && selectedA && (selectedB || shared) && (
        <SetupCompareAiPanel
          idA={selectedA}
          idB={shared ? null : selectedB}
          notesB={shared?.notes ?? null}
          diffs={diffs}
          a={{ name: infoA.setup.name, car: infoA.car, carClass: infoA.car_class, circuit: infoA.circuit, setupType: infoA.setup.setup_type, bestLap: infoA.setup.best_lap }}
          b={{ name: infoB.setup.name, car: infoB.car, carClass: infoB.car_class, circuit: infoB.circuit, setupType: infoB.setup.setup_type, bestLap: infoB.setup.best_lap }}
        />
      )}

      {/* Analyse détaillée par règles de dynamique (toujours, sans IA). */}
      {diffs && infoA && infoB && (
        <SetupCompareRulesPanel diffs={diffs} a={{ car: infoA.car, circuit: infoA.circuit }} b={{ car: infoB.car, circuit: infoB.circuit }} />
      )}

      {/* Résultats diff */}
      {diffs && (
        <Card id="compare-diffs" className="scroll-mt-4">
          {/* Résumé visuel A vs B */}
          <div className="px-4 pt-4 pb-2 flex items-center gap-4 border-b border-border/60">
            <SetupChip info={infoA} label="A" />
            <ArrowLeftRight className="h-4 w-4 text-muted-foreground shrink-0" />
            <SetupChip info={infoB} label="B" />
          </div>

          <CardContent className="p-2">
            <Accordion
              type="multiple"
              defaultValue={garageDiffs.filter((b) => b.groups.some((g) => g.rows.some((r) => r.item.is_diff))).map((b) => b.tab)}
              className="w-full"
            >
              {garageDiffs.map((block) => {
                const rows = block.groups.flatMap((g) => g.rows);
                const ids = rows.filter((r) => r.item.is_diff).map((r) => pickId(r.section, r.item.key));
                const diffCount = ids.length;
                return (
                  <AccordionItem key={block.tab} value={block.tab} className="last:border-0">
                    <AccordionTrigger>
                      <div className="flex items-center gap-3">
                        <span>{t(GARAGE_TAB_KEYS[block.tab])}</span>
                        <Badge
                          variant={diffCount > 0 ? "default" : "secondary"}
                          className="font-mono text-micro"
                        >
                          {diffCount} {diffCount === 1 ? t("setupCompare.diff") : t("setupCompare.diff_many")}
                        </Badge>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent>
                      {diffCount > 0 && !shared && (
                        <div className="mb-1.5 flex justify-end gap-1.5 text-xs">
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => pick(ids, false)}>
                            {t("setupCompare.allA")}
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => pick(ids, true)}>
                            {t("setupCompare.allB")}
                          </Button>
                        </div>
                      )}
                      <div className="overflow-hidden rounded-md border border-border/60">
                        <Table className="w-full text-sm">
                          <TableHeader className="bg-muted/70">
                            <TableRow>
                              <TableHead className="text-xs text-muted-foreground text-left px-3 py-2">
                                {t("setupCompare.parameter")}
                              </TableHead>
                              <TableHead className="text-xs text-muted-foreground text-right px-3 py-2 w-32">A</TableHead>
                              <TableHead className="w-8" />
                              <TableHead className="text-xs text-muted-foreground text-right px-3 py-2 w-32">B</TableHead>
                              <TableHead className="w-8" />
                              {!shared && (
                                <TableHead className="text-xs text-muted-foreground px-2 py-2 text-center w-24">
                                  {t("setupCompare.keep")}
                                </TableHead>
                              )}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {block.groups.map((group) => [
                              <TableRow key={`g-${group.group}`} className="border-t border-border/40 bg-muted/30">
                                <TableCell colSpan={shared ? 5 : 6} className="font-garage text-base font-semibold uppercase tracking-wide text-foreground px-3 py-1">
                                  {group.label}
                                </TableCell>
                              </TableRow>,
                              ...group.rows.map(({ section, item: p, info }) => (
                              <TableRow key={`${section}|${p.key}`} className={cn("border-t border-border/40", p.is_diff && "bg-primary/5")}>
                                <TableCell className="px-3 py-2">
                                  <span className="text-muted-foreground" title={`[${section}] ${p.key}`}>{info.label}</span>
                                  {p.comment_a && (
                                    <span className="block text-xs text-muted-foreground/60">{p.comment_a}</span>
                                  )}
                                </TableCell>
                                <TableCell className="px-3 py-2 font-mono text-right">{p.value_a}</TableCell>
                                <TableCell className="px-1 py-2 text-center text-muted-foreground">{p.is_diff ? "→" : ""}</TableCell>
                                <TableCell className={cn("px-3 py-2 font-mono text-right", p.is_diff && "text-primary font-semibold")}>
                                  {p.value_b}
                                </TableCell>
                                <TableCell className="px-2 py-2">{p.is_diff && <span className="text-primary text-xs">●</span>}</TableCell>
                                {!shared && <TableCell className="px-2 py-1.5 text-center">
                                  {p.is_diff && (
                                    <div className="inline-flex overflow-hidden rounded-md border border-border text-xs font-bold" role="group" aria-label={t("setupCompare.keep")}>
                                      {(["A", "B"] as const).map((side) => {
                                        const on = picked.has(pickId(section, p.key)) === (side === "B");
                                        return (
                                          <button
                                            key={side}
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => pick([pickId(section, p.key)], side === "B")}
                                            className={cn("px-2 py-0.5 transition-colors", on ? (side === "A" ? "bg-primary/20 text-primary" : "bg-sky-500/20 text-sky-600") : "text-muted-foreground hover:bg-accent/60")}
                                          >
                                            {side}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </TableCell>}
                              </TableRow>
                              )),
                            ])}
                          </TableBody>
                        </Table>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          </CardContent>
        </Card>
      )}

      {/* Setup mixte : copie de A avec les réglages pris de B. */}
      {diffs && selectedA && selectedB && !shared && (
        <SetupMixBar idA={selectedA} idB={selectedB} diffs={diffs} picked={picked} sameCar={!!infoA && !!infoB && infoA.car === infoB.car} circuits={allGroups.flatMap((g) => g.tracks.map((tr) => tr.name))} />
      )}
    </div>
  );
}

// ── Chip résumé (dans la barre de résultats) ─────────────────────────────────

function SetupChip({
  info,
  label,
}: {
  info: ReturnType<typeof findSetupInfo>;
  label: string;
}) {
  if (!info) return null;
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className={cn(
        "flex h-5 w-5 shrink-0 items-center justify-center rounded text-micro font-bold",
        label === "A" ? "bg-primary/20 text-primary" : "bg-sky-500/20 text-sky-400"
      )}>
        {label}
      </span>
      <CarLogo carName={info.car} className="h-5 w-5 object-contain opacity-80 shrink-0" />
      <ClassBadge carClass={info.car_class} solid />
      <span className="text-xs font-mono font-medium truncate">{info.setup.name}</span>
    </div>
  );
}

// ── Côté B en ligne (« Comparer au mien ») ───────────────────────────────────

function SharedSide({ item, failed }: { item: CommunitySharedSetupItem | null; failed: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex-1 min-w-0 rounded-lg border border-sky-500/40 bg-sky-500/5 p-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-sky-600">
        <span className="flex h-5 w-5 items-center justify-center rounded bg-sky-500/20 text-micro font-bold">B</span>
        <Globe className="h-3.5 w-3.5" /> {t("lab.share.onlineSide")}
      </div>
      {failed ? (
        <p className="text-xs text-muted-foreground">{t("lab.share.linkNotFound")}</p>
      ) : !item ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CarLogo carName={item.car_model} className="h-5 w-5 object-contain opacity-80 shrink-0" />
            <ClassBadge carClass={item.car_class} solid />
            <span className="truncate font-mono text-sm font-medium">
              {item.name} <span className="text-muted-foreground">v{item.version}</span>
            </span>
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {t("lab.share.by", { who: item.author.name ?? item.author.tag })} · {item.track} · {item.setup_type}
            {item.best_lap ? ` · ${formatTime(item.best_lap)}` : ""}
          </div>
        </div>
      )}
    </div>
  );
}
