/**
 * Régie tablette : ajout d'une tablette par QR code. Ouverte quand on allume la régie
 * depuis la vue d'ensemble alors qu'aucune tablette n'est connue, ou par son bouton « + ».
 * Se ferme d'elle-même dès qu'une tablette absente de `connected` se connecte.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Settings, Tablet } from "lucide-react";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { regie, REGIE_STATUS_EVENT, type RegieStatus, type RegieStatusEvent } from "@/lib/regie";
import { toastSuccess } from "@/stores/dialogs";

export function RegiePairDialog({
  onClose,
  onSettings,
  connected = [],
}: {
  onClose: () => void;
  /** Ouvre la page Régie tablette de la Config. */
  onSettings: () => void;
  /** Tablettes déjà connectées à l'ouverture : leur présence ne ferme pas le QR code. */
  connected?: string[];
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<RegieStatus | null>(null);
  // Relevé lancé une seule fois, même si le parent redonne un `onClose` neuf à chaque rendu.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const lastReady = useRef(false);
  // Figées à l'ouverture : une tablette qui se reconnecte ensuite n'est pas « nouvelle ».
  const alreadyRef = useRef(new Set(connected));

  useEffect(() => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (st: RegieStatus) => {
      if (done) return;
      setStatus(st);
      const d = st.devices.find((x) => !alreadyRef.current.has(x.id));
      if (d) {
        done = true;
        toastSuccess(t("config.regiePairDone", { name: d.name || d.ip }));
        closeRef.current();
      }
    };
    // Relevé rapproché tant que le serveur démarre (QR pas encore là), puis toutes les 2 s.
    const poll = () =>
      void regie
        .status()
        .then(show)
        .catch(() => {})
        .finally(() => {
          if (done) return;
          timer = setTimeout(poll, lastReady.current ? 2000 : 300);
        });
    // Le démarrage lancé par l'interrupteur renvoie l'état (QR compris) : affiché sans attendre le relevé.
    const onEvent = (e: Event) => {
      const st = (e as CustomEvent<RegieStatusEvent>).detail.status;
      if (st) show(st);
    };
    window.addEventListener(REGIE_STATUS_EVENT, onEvent);
    poll();
    return () => {
      done = true;
      clearTimeout(timer);
      window.removeEventListener(REGIE_STATUS_EVENT, onEvent);
    };
  }, [t]);

  const ready = !!(status?.running && status.qr_svg);
  lastReady.current = ready;

  return (
    <Modal label={t("config.regiePairTitle")} onClose={onClose} className="p-4">
      <ModalCard size="md">
        <ModalHeader
          icon={Tablet}
          eyebrow={t("config.regieNav")}
          title={t("config.regiePairTitle")}
          subtitle={t("config.regiePairHint")}
          onClose={onClose}
        />
        <ModalBody>
          {ready ? (
            <div className="flex flex-wrap items-center gap-6">
              <div
                className="rounded bg-white p-2 [&_svg]:h-44 [&_svg]:w-44"
                aria-label={status?.url}
                // SVG produit par le backend (crate `qrcode`) à partir de l'adresse locale.
                dangerouslySetInnerHTML={{ __html: status?.qr_svg ?? "" }}
              />
              <div className="space-y-3">
                <div>
                  <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("config.regieAddress")}</p>
                  <p className="font-mono text-base">{status?.url}</p>
                </div>
                <div>
                  <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("config.regieCode")}</p>
                  <p className="font-mono text-3xl font-bold tracking-[0.3em]">{status?.code}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            {ready && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t("config.regiePairWaiting")}
          </p>
          <span className="flex-1" />
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={onSettings}>
            <Settings className="h-3.5 w-3.5" />
            {t("config.regiePairSettings")}
          </Button>
          <Button size="sm" variant="outline" onClick={onClose}>
            {t("config.regiePairLater")}
          </Button>
        </ModalFooter>
      </ModalCard>
    </Modal>
  );
}
