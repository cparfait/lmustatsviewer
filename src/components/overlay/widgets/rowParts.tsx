/**
 * Morceaux d'une ligne de voiture, communs au classement et au relatif : numéro sur fond
 * de classe, logo de la marque, gomme, réserve d'énergie. Une donnée que le jeu ne donne
 * pas laisse la place vide : rien n'est deviné.
 */

import type { LiveData, LiveStanding } from "@/lib/api";
import { CarLogo } from "@/components/CarLogo";
import { liveClassColor } from "@/components/overlay/format";
import { SEMANTIC } from "@/components/overlay/look";
import { carNumber } from "@/lib/engineer/text";
import { carReserve } from "@/lib/lmuRest";
import { compoundColor, compoundShort } from "@/lib/overlayExtras";

/** Colonnes affichées : cochées par le pilote, et connues pour au moins une voiture. */
export interface RowColumns {
  plate: boolean;
  logo: boolean;
  tyre: boolean;
  energy: boolean;
}

export function rowColumns(data: LiveData, cars: LiveStanding[], content: Record<string, boolean>): RowColumns {
  return {
    plate: content.carNumber !== false && cars.some((s) => carNumber(s.vehicle_name)),
    logo: content.logo !== false && cars.some((s) => s.vehicle_model),
    tyre: content.compound !== false && cars.some((s) => compoundShort(s)),
    energy: content.energy !== false && cars.some((s) => carReserve(data, s)),
  };
}

/** Largeur des colonnes cochées : fixe, pour que le widget ne bouge pas en course. */
export function columnsWidth(content: Record<string, boolean>): number {
  return (content.compound !== false ? 28 : 0) + (content.energy !== false ? 47 : 0);
}

/** Couleur de classe à poser en `--ov-c` ; blanc cassé si les couleurs sont coupées. */
export function classVar(cls: string, content: Record<string, boolean>): React.CSSProperties {
  const color = content.classColors !== false ? liveClassColor(cls) : null;
  return { ["--ov-c" as string]: color ?? "rgba(255,255,255,0.8)" };
}

/** Début de ligne : position, numéro (ou barre de classe), logo. */
export function CarLead({ s, pos, cols }: { s: LiveStanding; pos: number; cols: RowColumns }) {
  const no = cols.plate ? carNumber(s.vehicle_name) : null;
  return (
    <>
      <span className="ov-pos">{pos}</span>
      {no ? (
        <span className="ov-plate">{no}</span>
      ) : cols.plate ? (
        <span className="ov-plate-gap">
          <span className="ov-stripe" />
        </span>
      ) : (
        <span className="ov-stripe" />
      )}
      {cols.logo && (
        <span className="ov-logo">
          {s.vehicle_model && (
            <CarLogo carName={s.vehicle_model} scheme="dark" className="h-[19px] w-[30px] max-w-none object-contain" />
          )}
        </span>
      )}
    </>
  );
}

function Tyre({ s }: { s: LiveStanding }) {
  const short = compoundShort(s);
  // Même place prise sans gomme connue : les colonnes restent alignées.
  if (!short) return <span className="ov-tyre" style={{ visibility: "hidden" }} />;
  return (
    <span className={`ov-tyre ${short.length > 1 ? "ov-tyre-mixed" : ""}`} style={{ color: compoundColor(short.split("/")[0]) }}>
      {short}
    </span>
  );
}

function Energy({ data, s }: { data: LiveData; s: LiveStanding }) {
  const r = carReserve(data, s);
  if (!r) return <span className="ov-energy" />;
  const color = r.pct < 10 ? SEMANTIC.loss : r.pct < 25 ? SEMANTIC.reference : undefined;
  return (
    <span className={`ov-energy ${r.fuel ? "ov-energy-fuel" : ""}`} style={{ color, ["--ov-pct" as string]: `${r.pct}%` }}>
      {r.pct}
      <small>%</small>
      <i />
    </span>
  );
}

/** Gomme et réserve. */
export function CarState({ data, s, cols }: { data: LiveData; s: LiveStanding; cols: RowColumns }) {
  return (
    <>
      {cols.tyre && <Tyre s={s} />}
      {cols.energy && <Energy data={data} s={s} />}
    </>
  );
}
