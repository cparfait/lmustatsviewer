/**
 * Circuit cité dans une réponse du Coach IA : drapeau devant le nom et, si la
 * référence communautaire du combo a été envoyée, lien vers son classement.
 */
import { Link } from "react-router";
import { TrackFlag } from "@/components/TrackFlag";
import type { TrackMention } from "@/lib/ai/lapLinks";

export function TrackMentionChip({ mention, word }: { mention: TrackMention; word: string }) {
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
