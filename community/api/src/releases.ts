// Notes de version de l'app, lues sur GitHub par le serveur et gardées en mémoire. Sans cela,
// chaque visiteur interroge GitHub avec le quota de SON adresse (60 par heure) : un robot, dont
// l'adresse sert à des milliers de sites, reçoit un refus et ne voit qu'un message d'erreur
// (« Soft 404 » de la Search Console sur `/changelog.html`).

const RELEASES_URL = "https://api.github.com/repos/cparfait/lmustatsviewer/releases?per_page=30";
/** Même durée que le cache du navigateur (`changelog.js`). */
const TTL_MS = 10 * 60_000;
/** Après un échec, pas de nouvel appel à GitHub avant ce délai. */
const RETRY_MS = 60_000;

/** Seuls champs lus par `changelog.js` (mêmes noms que l'API GitHub). */
export interface Release {
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  published_at: string | null;
  created_at: string;
  prerelease: boolean;
  draft: boolean;
  assets: { name: string; size: number; browser_download_url: string }[];
}

export type ReleaseFetcher = () => Promise<Release[]>;

export const fetchReleases: ReleaseFetcher = async () => {
  const res = await fetch(RELEASES_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "lmu-community" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()) as Release[];
};

const pick = (r: Release): Release => ({
  tag_name: r.tag_name,
  name: r.name,
  body: r.body,
  html_url: r.html_url,
  published_at: r.published_at,
  created_at: r.created_at,
  prerelease: r.prerelease,
  draft: r.draft,
  assets: (r.assets ?? []).map((a) => ({ name: a.name, size: a.size, browser_download_url: a.browser_download_url })),
});

/**
 * Lecteur avec cache : un seul appel à la fois, dernière liste connue gardée si GitHub ne
 * répond plus. `null` = aucune liste connue.
 */
export function releaseCache(fetcher: ReleaseFetcher, now: () => number = Date.now): () => Promise<Release[] | null> {
  let known: Release[] | null = null;
  let next = 0;
  let pending: Promise<void> | null = null;
  return async () => {
    if (!pending && now() >= next) {
      pending = fetcher()
        .then((list) => {
          known = list.filter((r) => !r.draft).map(pick);
          next = now() + TTL_MS;
        })
        .catch(() => {
          next = now() + RETRY_MS;
        })
        .finally(() => {
          pending = null;
        });
    }
    if (pending) await pending;
    return known;
  };
}
