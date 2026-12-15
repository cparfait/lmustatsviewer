/**
 * Une seule image par pilote des classements : avatar Steam (s'il l'a choisi) ou ses
 * initiales sur fond neutre, avec le drapeau de son pays en pastille sur le coin bas droit.
 * Largeur fixe, vide pour un pilote anonyme : les noms restent alignés. Le site fait pareil
 * (`driverMarks` de `site.js`).
 */
import type { SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { driverInitials } from "@/lib/driverInitials";

const SITE = "https://lmu.cparfait.ovh";

function countryName(code: string, lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

export function DriverMarks({ d }: { d: { country?: string | null; avatar?: string | null; name?: string | null } }) {
  const { i18n } = useTranslation();
  const country = d.country && /^[A-Za-z]{2,3}$/.test(d.country) ? d.country.toLowerCase().replace(/^uk$/, "gb") : null;
  const avatar = d.avatar && /^[0-9a-f]{40}$/.test(d.avatar) ? d.avatar : null;
  const hide = (e: SyntheticEvent<HTMLImageElement>) => {
    e.currentTarget.style.display = "none";
  };
  return (
    // Marges verticales négatives : l'avatar ne rend pas les lignes plus hautes.
    <span className="relative -my-1 mr-2.5 inline-flex h-6 w-6 shrink-0">
      {d.name && (
        <span className="relative grid h-6 w-6 place-items-center overflow-hidden rounded-full bg-muted text-[10px] font-semibold not-italic leading-none text-muted-foreground ring-1 ring-inset ring-border">
          <span aria-hidden="true">{driverInitials(d.name)}</span>
          {/* Par-dessus les initiales : si l'image manque, elles réapparaissent. */}
          {avatar && (
            <img src={`${SITE}/api/v1/avatar/${avatar}`} alt="" loading="lazy" onError={hide} className="absolute inset-0 h-full w-full object-cover" />
          )}
        </span>
      )}
      {country && (
        <img
          src={`${SITE}/cflags/${country}.svg`}
          alt={country.toUpperCase()}
          title={countryName(country, i18n.language)}
          loading="lazy"
          onError={hide}
          className="absolute -bottom-0.5 -right-1 h-[9px] w-3 rounded-[2px] object-cover ring-[1.5px] ring-card"
        />
      )}
    </span>
  );
}
