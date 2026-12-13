/**
 * Bandeau « setup chargé » de la page Live : le setup que le jeu dit chargé dans
 * la voiture (lu en piste), un clic ouvre sa fiche. Prévient quand la voiture
 * porte des réglages non enregistrés (le fichier n'est pas tout à fait ce qui roule)
 * et, quand les valeurs du garage lues en piste le permettent, lesquels.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Wrench } from "lucide-react";
import { isTauri, live, setups as setupsApi, type LmuRestLive, type RestSettingBound, type SetupEntry, type SvmFile } from "@/lib/api";
import { findLoadedEntry, loadedSetup } from "@/lib/loadedSetup";
import { fresh as freshField } from "@/lib/lmuRest";
import { garageDiffs, svmOfEntry } from "@/lib/setupNotches";
import { paramLabel } from "@/lib/setupParams";

/** Valeurs du garage déjà lues en piste (jamais de requête au jeu), relues toutes les 5 s. */
function useGarageValues(enabled: boolean): RestSettingBound[] | null {
  const [rows, setRows] = useState<RestSettingBound[] | null>(null);
  useEffect(() => {
    if (!enabled || !isTauri()) {
      setRows(null);
      return;
    }
    let stop = false;
    const read = () =>
      live
        .garageBounds(false)
        .then((f) => !stop && setRows(freshField(f)))
        .catch(() => !stop && setRows(null));
    read();
    const id = window.setInterval(read, 5000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [enabled]);
  return rows;
}

export function LoadedSetupBadge({ rest }: { rest: LmuRestLive | null | undefined }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const loaded = loadedSetup(rest);
  const name = loaded?.setup.name ?? "";
  const folder = loaded?.setup.folder ?? null;
  const [entry, setEntry] = useState<SetupEntry | null>(null);

  useEffect(() => {
    if (!name || !folder) {
      setEntry(null);
      return;
    }
    let alive = true;
    const setup = loaded?.setup;
    setupsApi
      .entries(null, folder)
      .then((all) => alive && setEntry(findLoadedEntry(all, setup)))
      .catch(() => alive && setEntry(null));
    return () => {
      alive = false;
    };
    // Relu seulement quand le setup chargé change (pas à chaque trame).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, folder]);

  const unsaved = loaded?.setup.unsaved === true;
  const bounds = useGarageValues(unsaved && !!entry);
  // Le fichier tel qu'il est sur le disque : la photo en base peut dater d'avant un
  // réenregistrement, et le badge listait alors des écarts déjà enregistrés.
  const [disk, setDisk] = useState<SvmFile | null>(null);
  useEffect(() => {
    if (!unsaved || !entry) return setDisk(null);
    let alive = true;
    setupsApi
      .getContent(entry.id)
      .then((s) => alive && setDisk(s))
      .catch(() => alive && setDisk(null));
    return () => {
      alive = false;
    };
  }, [unsaved, entry]);
  const diffs = useMemo(() => {
    const svm = unsaved && entry ? (disk ?? svmOfEntry(entry)) : null;
    return svm ? garageDiffs(svm, bounds) : null;
  }, [unsaved, entry, bounds, disk]);

  if (!loaded) return null;
  const { setup, fresh } = loaded;
  const changed = (diffs ?? []).map((d) => `${paramLabel(d.key, d.section)} : ${d.saved} → ${d.now}`);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-muted/30 px-6 py-1.5 text-xs">
      <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground uppercase tracking-wider text-micro">
        <Wrench className="h-3.5 w-3.5 text-primary" />
        {t("lab.loaded.label")}
      </span>
      {entry ? (
        <button
          type="button"
          onClick={() => navigate(`/setups/${entry.id}`)}
          className="font-medium text-foreground hover:text-primary underline-offset-2 hover:underline"
          title={t("lab.loaded.open")}
        >
          {setup.file}
        </button>
      ) : (
        <span className="font-medium text-foreground">{setup.file}</span>
      )}
      <span className="text-muted-foreground">
        {setup.folder ?? t("lab.loaded.builtIn")}
        {!fresh && ` · ${t("lab.loaded.seen")}`}
      </span>
      {setup.unsaved === true && (
        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          {t("lab.loaded.unsaved")}
          {changed.length > 0 && (
            <span className="text-muted-foreground" title={changed.join("\n")}>
              · {t("lab.loaded.changed", { count: changed.length })} : {changed.slice(0, 3).join(" · ")}
              {changed.length > 3 && " …"}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
