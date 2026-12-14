import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileDown, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { TrackFlag } from "@/components/TrackFlag";
import { setups as setupsApi, type SetupFileCandidate } from "@/lib/api";
import { guessCircuit, rememberKey } from "@/lib/setupFileGuess";
import { toastError, toastSuccess } from "@/stores/dialogs";
import { logError } from "@/lib/log";
import { cn } from "@/lib/utils";

const REMEMBER_KEY = "setups.fileImport.circuits";

function readRemembered(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(REMEMBER_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

interface Row {
  cand: SetupFileCandidate;
  circuit: string | null;
  guessed: string | null;
  on: boolean;
}

/**
 * Setups lus dans un `.svm` ou un `.zip` choisi sur le disque (GO Setups, setup d'un ami…) :
 * circuit deviné d'après le nom, sinon à choisir (« non reconnu », choix retenu), puis
 * installés comme NOUVEAUX fichiers du jeu, jamais d'écrasement.
 */
export function SetupFileImportDialog({
  lmuPath,
  candidates,
  onClose,
  onImported,
}: {
  lmuPath: string;
  candidates: SetupFileCandidate[];
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const { t } = useTranslation();
  const [folders, setFolders] = useState<string[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let ignore = false;
    setupsApi
      .trackFolders(lmuPath)
      .catch(() => [] as string[])
      .then((f) => {
        if (ignore) return;
        const remembered = readRemembered();
        setFolders(f);
        setRows(
          candidates.map((cand) => {
            const g = cand.readable ? guessCircuit(cand.source, cand.entry, f, remembered) : null;
            return { cand, circuit: g, guessed: g, on: cand.readable };
          }),
        );
      });
    return () => {
      ignore = true;
    };
  }, [lmuPath, candidates]);

  const chosen = rows.filter((r) => r.on);
  const missing = chosen.some((r) => !r.circuit);
  const options = useMemo(() => (folders ?? []).map((f) => ({ value: f, label: f })), [folders]);
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function doImport() {
    setBusy(true);
    const remembered = readRemembered();
    let done = 0;
    for (const r of chosen) {
      if (!r.circuit) continue;
      try {
        await setupsApi.importContent(lmuPath, r.circuit, r.cand.name, r.cand.content, null, null, "file");
        done++;
        // Choix fait à la main (non reconnu ou corrigé) : retenu pour cette archive.
        if (r.circuit !== r.guessed) remembered[rememberKey(r.cand.source)] = r.circuit;
      } catch (e) {
        logError("setups.fileImport", e);
        toastError(`${r.cand.name} : ${String(e)}`);
      }
    }
    localStorage.setItem(REMEMBER_KEY, JSON.stringify(remembered));
    setBusy(false);
    if (done) toastSuccess(t("setups.fileImport.done", { count: done }));
    onImported(done);
  }

  return (
    <Modal label={t("setups.fileImport.title")} onClose={onClose} speech={false} className="p-4">
      <ModalCard size="lg">
        <ModalHeader icon={FileDown} title={t("setups.fileImport.title")} onClose={onClose} />
        <ModalBody className="space-y-3 text-sm">
          <p className="text-muted-foreground">{t("setups.fileImport.intro")}</p>
          {rows.length === 0 && folders && <p>{t("setups.fileImport.none")}</p>}
          <ul className="divide-y rounded-md border">
            {rows.map((r, i) => (
              <li key={`${r.cand.source}/${r.cand.entry}`} className={cn("flex flex-wrap items-center gap-2 p-2", !r.cand.readable && "opacity-60")}>
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={r.on}
                  disabled={!r.cand.readable || busy}
                  onChange={(e) => set(i, { on: e.target.checked })}
                  aria-label={r.cand.name}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.cand.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {r.cand.readable ? r.cand.car : t("setups.fileImport.unreadable")} · {r.cand.source}
                    {r.cand.entry !== r.cand.source && ` › ${r.cand.entry}`}
                  </div>
                  {r.on && !r.circuit && (
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-amber-500">
                      <TriangleAlert className="h-3.5 w-3.5" />
                      {t("setups.fileImport.unknownTrack")}
                    </div>
                  )}
                </div>
                {r.cand.readable && (
                  <Select
                    value={r.circuit ?? undefined}
                    onValueChange={(v) => set(i, { circuit: v, on: true })}
                    options={options}
                    placeholder={t("setups.fileImport.pickTrack")}
                    ariaLabel={t("setups.circuit")}
                    className="w-56 px-3"
                    disabled={busy}
                    decorate={(v) => <TrackFlag track={v} />}
                  />
                )}
              </li>
            ))}
          </ul>
        </ModalBody>
        <ModalFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("config.cancel")}
          </Button>
          <Button size="sm" onClick={doImport} disabled={busy || !chosen.length || missing}>
            {t("setups.fileImport.install", { count: chosen.length })}
          </Button>
        </ModalFooter>
      </ModalCard>
    </Modal>
  );
}
