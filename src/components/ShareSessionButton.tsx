import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Download, ImageIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isTauri, queries, type SessionDetail } from "@/lib/api";
import { buildShareCard, bestLapNum, renderShareCard, shareFileName, type ShareMode } from "@/lib/shareCard";
import { formatDateTime } from "@/lib/utils";
import { toastError, toastSuccess } from "@/stores/dialogs";

/**
 * Bouton « Image à partager » de la page de séance : carte récap de la séance
 * ou du meilleur tour, copiée dans le presse-papiers ou enregistrée en PNG.
 */
export function ShareSessionButton({ detail }: { detail: SessionDetail }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const me = detail.results.find((r) => r.is_player);
  if (!me) return null;
  const mine = detail.laps.filter((l) => l.driver_name === me.driver_name);
  const bestNum = bestLapNum(mine);

  const make = async (mode: ShareMode): Promise<Blob | null> => {
    const model = buildShareCard(detail, mode, t, { lapNum: bestNum, date: formatDateTime(detail.session.timestamp) });
    if (!model) {
      toastError(t("share.nothing"));
      return null;
    }
    return renderShareCard(model);
  };

  const run = async (mode: ShareMode, target: "copy" | "save") => {
    setBusy(true);
    try {
      const blob = await make(mode);
      if (!blob) return;
      if (target === "copy") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toastSuccess(t("share.copied"));
        return;
      }
      const name = shareFileName(detail.session.track_course || detail.session.track, detail.session.timestamp, mode, bestNum);
      if (isTauri()) {
        const dest = await queries.pickSavePath(name, "PNG", ["png"]);
        if (!dest) return;
        await queries.saveImage(dest, Array.from(new Uint8Array(await blob.arrayBuffer())));
        toastSuccess(t("share.saved"));
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (e) {
      toastError(t("share.failed", { error: String(e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 gap-1.5" disabled={busy} title={t("share.button")}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{t("share.button")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t("share.sessionCard")}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void run("session", "copy")} className="gap-2">
          <Copy className="h-3.5 w-3.5" /> {t("share.copy")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void run("session", "save")} className="gap-2">
          <Download className="h-3.5 w-3.5" /> {t("share.save")}
        </DropdownMenuItem>
        {bestNum != null && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("share.lapCard", { n: bestNum })}</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => void run("lap", "copy")} className="gap-2">
              <Copy className="h-3.5 w-3.5" /> {t("share.copy")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void run("lap", "save")} className="gap-2">
              <Download className="h-3.5 w-3.5" /> {t("share.save")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
