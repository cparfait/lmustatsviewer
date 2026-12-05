/**
 * Circuit ou pilote cité dans une réponse du Coach IA.
 * - Circuit : drapeau devant le nom et, si la référence communautaire du combo a
 *   été envoyée, lien vers son classement.
 * - Pilote du classement communautaire : mis en avant (pastille, drapeau de son pays,
 *   avatar), lien vers le classement du combo.
 */
import type { SyntheticEvent } from "react";
import { Link } from "react-router";
import { TrackFlag } from "@/components/TrackFlag";
import type { TrackMention } from "@/lib/ai/lapLinks";

/** Site communautaire (drapeaux des pays, avatars), comme la page Classements. */
const SITE = "https://lmu.cparfait.ovh";

const hide = (e: SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.display = "none";
};

function DriverChip({ mention, word }: { mention: TrackMention; word: string }) {
  const d = mention.driver ?? {};
  const country = d.country && /^[A-Za-z]{2,3}$/.test(d.country) ? d.country.toLowerCase() : null;
  const avatar = d.avatar && /^[0-9a-f]{40}$/.test(d.avatar) ? d.avatar : null;
  const body = (
    <>
      {avatar && <img src={`${SITE}/api/v1/avatar/${avatar}`} alt="" loading="lazy" onError={hide} className="h-4 w-4 rounded-full" />}
      {country && (
        <img
          src={`${SITE}/cflags/${country === "uk" ? "gb" : country}.svg`}
          alt={country.toUpperCase()}
          loading="lazy"
          onError={hide}
          className="h-2.5 w-[14px] rounded-[2px] object-cover ring-1 ring-black/10"
        />
      )}
      <span className="font-semibold">{word}</span>
    </>
  );
  const cls =
    "inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-amber-500/15 px-1.5 py-px align-[-2px] text-amber-800 dark:text-amber-300";
  return mention.href ? (
    <Link to={mention.href} title={mention.hint} className={`${cls} hover:bg-amber-500/25`}>
      {body}
    </Link>
  ) : (
    <span title={mention.hint} className={cls}>
      {body}
    </span>
  );
}

export function TrackMentionChip({ mention, word }: { mention: TrackMention; word: string }) {
  if (mention.driver) return <DriverChip mention={mention} word={word} />;
  const flag = <TrackFlag track={mention.track} className="mr-1 inline h-[0.85em] w-auto rounded-[2px]" />;
  if (!mention.href) {
    return (
      <span className="whitespace-nowrap" title={mention.track}>
        {flag}
        {word}
      </span>
    );
  }
  return (
    <Link
      to={mention.href}
      title={mention.hint ?? mention.track}
      className="whitespace-nowrap font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
    >
      {flag}
      {word}
    </Link>
  );
}
