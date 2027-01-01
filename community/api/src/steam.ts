/**
 * « Se connecter avec Steam » : lier son installation à son compte Steam, puis la
 * RETROUVER sur un autre PC (ou après une réinstallation) — sans compte chez nous.
 *
 * Steam OpenID 2.0 : le navigateur du joueur passe par la page de connexion officielle
 * de Steam, qui revient sur `/api/v1/steam/return` avec une assertion signée ; le
 * serveur la fait confirmer par Steam (`check_authentication`). Aucun mot de passe ne
 * transite par l'app ni par ce serveur, aucune clé d'API Steam n'est nécessaire.
 *
 * Vie privée : l'installation est reconnue par un HMAC du SteamID64
 * (`installs.steam_hash`), avec un secret propre à ce serveur (`server_secrets`). Le
 * SteamID64 lui-même est AUSSI conservé (`installs.steam_id`) tant que l'avatar Steam
 * est affiché — c'est le réglage par défaut — pour pouvoir relire cet avatar ; il est
 * effacé quand le joueur retire son avatar (`avatar_off`). Ni le pseudo Steam, ni la
 * liste d'amis ne sont conservés.
 *
 * L'app ne voit jamais la redirection : elle ouvre l'URL renvoyée par `start`, puis
 * interroge `poll` avec un identifiant secret (distinct du `state` visible dans l'URL).
 * Retrouver une installation lui remet un NOUVEAU jeton (l'ancien est révoqué).
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { refreshAvatars, type AvatarFetcher } from "./avatar.js";
import type { Db } from "./db.js";
import { hashToken, registerInstall, restoreBan } from "./ingest.js";

export const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const OPENID_NS = "http://specs.openid.net/auth/2.0";
const SELECT_ID = "http://specs.openid.net/auth/2.0/identifier_select";
const CLAIMED_ID = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
/** Durée de validité d'une connexion commencée. */
const TTL_MS = 10 * 60_000;

/**
 * `register` : activer le partage — retrouve l'installation liée à ce compte Steam, ou
 * la crée (un compte Steam = une installation : aucun doublon possible).
 * `recover` : retrouver sans rien créer (supprimer ses données depuis un autre PC).
 * `link` : lier une installation existante (créée avant la connexion obligatoire).
 * `avatar` : afficher son avatar Steam (sur demande) — le compte doit être celui déjà lié.
 */
export type SteamMode = "link" | "recover" | "register" | "avatar";
/** `other_account` : mode « avatar » avec un autre compte Steam que celui des tours. */
export type SteamOutcome = "ok" | "not_found" | "taken" | "invalid" | "expired" | "other_account";

/** Confirme une assertion auprès de Steam (remplaçable dans les tests). */
export type SteamVerifier = (params: Record<string, string>) => Promise<boolean>;

export const verifyWithSteam: SteamVerifier = async (params) => {
  const body = new URLSearchParams({ ...params, "openid.mode": "check_authentication" });
  const res = await fetch(STEAM_OPENID, {
    method: "POST",
    body,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok && /(^|\n)is_valid:true(\r?\n|$)/.test(await res.text());
};

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const returnUrl = (publicUrl: string, state: string) => `${publicUrl}/api/v1/steam/return?state=${state}`;

/** Secret HMAC du serveur, créé au premier usage (aucune variable d'environnement à gérer). */
async function steamSecret(db: Db): Promise<string> {
  await db.query(
    "insert into server_secrets (name, value) values ('steam', $1) on conflict (name) do nothing",
    [randomBytes(32).toString("hex")],
  );
  const [row] = await db.query<{ value: string }>("select value from server_secrets where name = 'steam'");
  return row.value;
}

/** Empreinte stockée pour un SteamID64 (aussi utilisée par l'administration). */
export async function steamHashOf(db: Db, steamId64: string): Promise<string> {
  return createHmac("sha256", await steamSecret(db)).update(steamId64).digest("hex");
}

/** Page de connexion officielle de Steam, qui reviendra sur `returnTo`. */
export function steamLoginUrl(publicUrl: string, returnTo: string): string {
  const q = new URLSearchParams({
    "openid.ns": OPENID_NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": publicUrl,
    "openid.identity": SELECT_ID,
    "openid.claimed_id": SELECT_ID,
  });
  return `${STEAM_OPENID}?${q}`;
}

/** Commence une connexion : URL Steam à ouvrir + identifiant secret à interroger. */
export async function startSteam(db: Db, mode: SteamMode, installId: string | null, publicUrl: string) {
  await db.query("delete from steam_logins where created_at < now() - interval '1 hour'");
  const pollId = randomBytes(24).toString("base64url");
  const state = randomBytes(16).toString("hex");
  await db.query(
    "insert into steam_logins (poll_hash, state, mode, install_id) values ($1, $2, $3, $4)",
    [sha256(pollId), state, mode, installId],
  );
  return { state, login: { url: steamLoginUrl(publicUrl, returnUrl(publicUrl, state)), poll_id: pollId, expires_in: TTL_MS / 1000 } };
}

/**
 * Garde contre le lien piégé : quelqu'un commence une connexion, envoie l'adresse Steam à
 * un pilote et recevrait le jeton de SON installation. L'app et le navigateur du joueur
 * partagent la même connexion Internet : si l'adresse du retour n'est pas celle du départ
 * (ou n'est plus connue, après un redémarrage), le joueur doit confirmer.
 * Tout reste en mémoire (empreintes seulement) : aucune IP en base ni dans les journaux.
 */
export class SteamGuard {
  private readonly salt = randomBytes(16);
  private starts = new Map<string, { origin: string; until: number }>();
  private waiting = new Map<string, { state: string; steamId: string; until: number }>();

  private origin(ip: string) {
    return createHmac("sha256", this.salt).update(ip).digest("hex");
  }

  private sweep() {
    const now = Date.now();
    for (const m of [this.starts, this.waiting] as Map<string, { until: number }>[])
      for (const [k, v] of m) if (v.until <= now) m.delete(k);
  }

  started(state: string, ip: string) {
    this.sweep();
    this.starts.set(state, { origin: this.origin(ip), until: Date.now() + TTL_MS });
  }

  sameOrigin(state: string, ip: string): boolean {
    return this.starts.get(state)?.origin === this.origin(ip);
  }

  /** Met de côté une connexion déjà vérifiée par Steam ; renvoie la clé de confirmation. */
  hold(state: string, steamId: string): string {
    this.sweep();
    const key = randomBytes(24).toString("base64url");
    this.waiting.set(key, { state, steamId, until: Date.now() + TTL_MS });
    return key;
  }

  /** Connexion mise de côté (une seule utilisation). */
  take(key: string): { state: string; steamId: string } | null {
    this.sweep();
    const w = this.waiting.get(key) ?? null;
    this.waiting.delete(key);
    return w;
  }
}

export type SteamFinish = { outcome: SteamOutcome | "confirm"; mode: SteamMode | null; confirmKey?: string };

const modeOf = async (db: Db, state: string) =>
  (await db.query<{ mode: SteamMode }>("select mode from steam_logins where state = $1", [state]))[0]?.mode ?? null;

/** Retour de Steam : vérifie l'assertion, puis lie ou retrouve l'installation. */
export async function finishSteam(
  db: Db,
  query: Record<string, string>,
  publicUrl: string,
  verify: SteamVerifier,
  avatars: AvatarFetcher | undefined,
  guard: SteamGuard,
  ip: string,
): Promise<SteamFinish> {
  const state = query.state ?? "";
  const mode = await modeOf(db, state);
  let confirmKey: string | undefined;
  const outcome = await finishOutcome(db, state, avatars, async () => {
    const steamId = await assertedSteamId(query, returnUrl(publicUrl, state), verify);
    if (!steamId || guard.sameOrigin(state, ip)) return steamId;
    confirmKey = guard.hold(state, steamId);
    return "confirm";
  });
  return { outcome, mode, confirmKey };
}

/** Le joueur confirme avoir lancé lui-même la connexion depuis l'app. */
export async function confirmSteam(db: Db, key: string, avatars: AvatarFetcher | undefined, guard: SteamGuard): Promise<SteamFinish> {
  const held = guard.take(key);
  if (!held) return { outcome: "expired", mode: null };
  const mode = await modeOf(db, held.state);
  return { outcome: await finishOutcome(db, held.state, avatars, async () => held.steamId), mode };
}

/** SteamID64 de l'assertion, confirmée par Steam ; `null` si elle n'est pas valable. */
export async function assertedSteamId(query: Record<string, string>, returnTo: string, verify: SteamVerifier): Promise<string | null> {
  const params = Object.fromEntries(Object.entries(query).filter(([k]) => k.startsWith("openid.")));
  const m = CLAIMED_ID.exec(params["openid.claimed_id"] ?? "");
  const shapeOk =
    m != null &&
    params["openid.mode"] === "id_res" &&
    params["openid.op_endpoint"] === STEAM_OPENID &&
    params["openid.return_to"] === returnTo;
  return m && shapeOk && (await verify(params).catch(() => false)) ? m[1] : null;
}

async function finishOutcome(
  db: Db,
  state: string,
  avatars: AvatarFetcher | undefined,
  identify: () => Promise<string | null>,
): Promise<SteamOutcome | "confirm"> {
  const [row] = await db.query<{ poll_hash: string; mode: SteamMode; install_id: string | null; age_ms: number }>(
    `select poll_hash, mode, install_id, extract(epoch from now() - created_at) * 1000 as age_ms
     from steam_logins where state = $1 and status = 'pending'`,
    [state],
  );
  if (!row) return "expired";
  const done = async (status: SteamOutcome, installId: string | null = row.install_id, existing = false) => {
    await db.query(
      "update steam_logins set status = $2, install_id = $3, existing = $4 where poll_hash = $1",
      [row.poll_hash, status, installId, existing],
    );
    return status;
  };
  if (Number(row.age_ms) > TTL_MS) return done("expired");

  const steamId = await identify();
  if (!steamId) return done("invalid");
  // En attente de la confirmation du joueur : rien n'est écrit, l'app voit « pending ».
  if (steamId === "confirm") return "confirm";

  const steamHash = await steamHashOf(db, steamId);
  /**
   * Avatar affiché par défaut : le SteamID64 est gardé à chaque connexion Steam réussie
   * (seulement pour lire l'avatar), sauf si le joueur l'a retiré (`avatar_off`).
   */
  const keepSteamId = async (installId: string) => {
    const kept = await db.query(
      "update installs set steam_id = $2, avatar_checked_at = null where id = $1 and not avatar_off returning 1",
      [installId, steamId],
    );
    if (kept.length && avatars) await refreshAvatars(db, avatars, [installId]).catch(() => 0);
  };
  if (row.mode === "avatar") {
    if (!row.install_id) return done("invalid");
    const [own] = await db.query<{ steam_hash: string | null }>("select steam_hash from installs where id = $1", [row.install_id]);
    if (!own || own.steam_hash !== steamHash) return done("other_account");
    // Demande explicite : l'avatar est réactivé s'il avait été retiré.
    await db.query("update installs set avatar_off = false where id = $1", [row.install_id]);
    await keepSteamId(row.install_id);
    return done("ok");
  }
  if (row.mode === "link") {
    if (!row.install_id) return done("invalid");
    const other = await db.query("select 1 from installs where steam_hash = $1 and id <> $2", [steamHash, row.install_id]);
    if (other.length) return done("taken");
    await db.query("update installs set steam_hash = $2 where id = $1", [row.install_id, steamHash]);
    await restoreBan(db, row.install_id, steamHash);
    await keepSteamId(row.install_id);
    return done("ok");
  }
  // Installation masquée (bannie) comprise : pas de nouvelle installation pour la contourner.
  // Si le joueur l'a supprimée, `registerInstall` retrouve le bannissement par l'empreinte.
  const [inst] = await db.query<{ id: string }>("select id from installs where steam_hash = $1", [steamHash]);
  if (inst) {
    await keepSteamId(inst.id);
    return done("ok", inst.id, true);
  }
  if (row.mode === "recover") return done("not_found");
  const created = await registerInstall(db, steamHash);
  await keepSteamId(created.install_id);
  return done("ok", created.install_id, false);
}

/**
 * Interrogation par l'app. Une réponse finale n'est remise qu'UNE fois (la ligne est
 * effacée). Retrouver une installation : nouveau jeton, l'ancien ne vaut plus rien.
 */
export async function pollSteam(db: Db, pollId: string) {
  const [row] = await db.query<{ poll_hash: string; mode: SteamMode; install_id: string | null; status: string; existing: boolean; age_ms: number }>(
    `select poll_hash, mode, install_id, status, existing, extract(epoch from now() - created_at) * 1000 as age_ms
     from steam_logins where poll_hash = $1`,
    [sha256(pollId)],
  );
  if (!row) return { status: "expired" as const };
  if (row.status === "pending" && Number(row.age_ms) <= TTL_MS) return { status: "pending" as const };
  await db.query("delete from steam_logins where poll_hash = $1", [row.poll_hash]);
  if (row.status === "pending") return { status: "expired" as const };
  if (row.status !== "ok" || !row.install_id) return { status: row.status as SteamOutcome };
  if (row.mode === "link" || row.mode === "avatar") return { status: "ok" as const, mode: row.mode };
  // register / recover : l'app reçoit un jeton neuf (l'ancien, s'il existe, est révoqué).
  const token = randomBytes(32).toString("base64url");
  const [inst] = await db.query<{ id: string; tag: string; anonymous: boolean; avatar: boolean; avatar_ready: boolean }>(
    `update installs set token_hash = $2 where id = $1
     returning id, tag, anonymous, not avatar_off as avatar, steam_id is not null as avatar_ready`,
    [row.install_id, hashToken(token)],
  );
  if (!inst) return { status: "not_found" as const };
  return {
    status: "ok" as const,
    mode: row.mode,
    install_id: inst.id,
    tag: inst.tag,
    token,
    anonymous: inst.anonymous,
    /** Avatar voulu (défaut : oui) et déjà disponible (SteamID connu du serveur). */
    avatar: inst.avatar,
    avatar_ready: inst.avatar_ready,
    /** Installation déjà existante (tours retrouvés) plutôt que créée à l'instant. */
    existing: row.existing,
  };
}

const PAGE_LANGS = ["fr", "en", "es", "de", "it", "pt", "pl", "ru", "nl"] as const;
export type PageLang = (typeof PAGE_LANGS)[number];

/** Langue de la page : première langue connue du navigateur, sinon anglais. */
export function pickLang(acceptLanguage: string | undefined): PageLang {
  for (const part of (acceptLanguage ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    const known = PAGE_LANGS.find((l) => l === code);
    if (known) return known;
  }
  return "en";
}

type PageCase = "linked" | "recovered" | "registered" | "avatar" | Exclude<SteamOutcome, "ok">;
const PAGE: Record<PageLang, { band: string; cta: string } & Record<PageCase, [string, string]>> = {
  fr: {
    band: "Se connecter avec Steam",
    cta: "Voir les classements",
    linked: ["Compte Steam lié", "Vous pourrez retrouver vos tours sur un autre PC. Revenez dans LMU Stats Viewer : cet onglet peut être fermé."],
    recovered: ["Tours retrouvés", "Revenez dans LMU Stats Viewer : cet onglet peut être fermé."],
    avatar: ["Avatar Steam affiché", "Votre avatar Steam apparaît à côté de votre nom dans les classements (sauf en mode anonyme). Revenez dans LMU Stats Viewer : cet onglet peut être fermé."],
    other_account: ["Autre compte Steam", "Ce compte Steam n'est pas celui lié à vos tours partagés. Reconnectez-vous avec le même compte."],
    registered: ["Connexion Steam réussie", "Revenez dans LMU Stats Viewer : le partage s'active. Cet onglet peut être fermé."],
    not_found: ["Aucun partage lié à ce compte", "Ce compte Steam n'a aucun tour partagé : il n'y a rien à supprimer."],
    taken: ["Compte Steam déjà utilisé", "Ce compte Steam a déjà des tours partagés depuis une autre installation. Dans l'app, supprimez les données de cette installation-ci, puis réactivez le partage : vos tours seront repris."],
    invalid: ["Connexion non confirmée", "Steam n'a pas confirmé la connexion. Recommencez depuis l'app."],
    expired: ["Demande expirée", "Cette demande a expiré (10 minutes). Recommencez depuis l'app."],
  },
  en: {
    band: "Sign in with Steam",
    cta: "See the leaderboards",
    linked: ["Steam account linked", "You will be able to recover your laps on another PC. Go back to LMU Stats Viewer: you can close this tab."],
    recovered: ["Laps recovered", "Go back to LMU Stats Viewer: you can close this tab."],
    avatar: ["Steam avatar shown", "Your Steam avatar appears next to your name in the leaderboards (except in anonymous mode). Go back to LMU Stats Viewer: you can close this tab."],
    other_account: ["Different Steam account", "This Steam account is not the one linked to your shared laps. Sign in again with the same account."],
    registered: ["Signed in with Steam", "Go back to LMU Stats Viewer: sharing is being enabled. You can close this tab."],
    not_found: ["No shared laps linked to this account", "This Steam account has no shared laps: there is nothing to delete."],
    taken: ["Steam account already in use", "This Steam account already has laps shared from another installation. In the app, delete this installation's data, then enable sharing again: your laps will be taken back."],
    invalid: ["Sign-in not confirmed", "Steam did not confirm the sign-in. Start again from the app."],
    expired: ["Request expired", "This request has expired (10 minutes). Start again from the app."],
  },
  es: {
    band: "Iniciar sesión con Steam",
    cta: "Ver las clasificaciones",
    linked: ["Cuenta de Steam vinculada", "Podrás recuperar tus vueltas en otro PC. Vuelve a LMU Stats Viewer: puedes cerrar esta pestaña."],
    recovered: ["Vueltas recuperadas", "Vuelve a LMU Stats Viewer: puedes cerrar esta pestaña."],
    avatar: ["Avatar de Steam visible", "Tu avatar de Steam aparece junto a tu nombre en las clasificaciones (salvo en modo anónimo). Vuelve a LMU Stats Viewer: puedes cerrar esta pestaña."],
    other_account: ["Otra cuenta de Steam", "Esta cuenta de Steam no es la vinculada a tus vueltas compartidas. Vuelve a iniciar sesión con la misma cuenta."],
    registered: ["Sesión de Steam iniciada", "Vuelve a LMU Stats Viewer: el uso compartido se está activando. Puedes cerrar esta pestaña."],
    not_found: ["Ninguna vuelta vinculada a esta cuenta", "Esta cuenta de Steam no tiene vueltas compartidas: no hay nada que borrar."],
    taken: ["Cuenta de Steam ya en uso", "Esta cuenta de Steam ya tiene vueltas compartidas desde otra instalación. En la app, borra los datos de esta instalación y vuelve a activar el uso compartido: se recuperarán tus vueltas."],
    invalid: ["Inicio de sesión no confirmado", "Steam no confirmó el inicio de sesión. Vuelve a empezar desde la app."],
    expired: ["Solicitud caducada", "Esta solicitud ha caducado (10 minutos). Vuelve a empezar desde la app."],
  },
  de: {
    band: "Mit Steam anmelden",
    cta: "Ranglisten ansehen",
    linked: ["Steam-Konto verknüpft", "Du kannst deine Runden auf einem anderen PC wiederfinden. Kehre zu LMU Stats Viewer zurück: Dieser Tab kann geschlossen werden."],
    recovered: ["Runden wiedergefunden", "Kehre zu LMU Stats Viewer zurück: Dieser Tab kann geschlossen werden."],
    avatar: ["Steam-Avatar sichtbar", "Dein Steam-Avatar erscheint neben deinem Namen in den Ranglisten (außer im anonymen Modus). Kehre zu LMU Stats Viewer zurück: Dieser Tab kann geschlossen werden."],
    other_account: ["Anderes Steam-Konto", "Dieses Steam-Konto ist nicht das mit deinen geteilten Runden verknüpfte. Melde dich erneut mit demselben Konto an."],
    registered: ["Mit Steam angemeldet", "Kehre zu LMU Stats Viewer zurück: Das Teilen wird aktiviert. Dieser Tab kann geschlossen werden."],
    not_found: ["Keine geteilten Runden mit diesem Konto", "Dieses Steam-Konto hat keine geteilten Runden: Es gibt nichts zu löschen."],
    taken: ["Steam-Konto bereits verwendet", "Dieses Steam-Konto hat bereits Runden von einer anderen Installation geteilt. Lösche in der App die Daten dieser Installation und aktiviere das Teilen erneut: Deine Runden werden übernommen."],
    invalid: ["Anmeldung nicht bestätigt", "Steam hat die Anmeldung nicht bestätigt. Starte erneut in der App."],
    expired: ["Anfrage abgelaufen", "Diese Anfrage ist abgelaufen (10 Minuten). Starte erneut in der App."],
  },
  it: {
    band: "Accedi con Steam",
    cta: "Vedi le classifiche",
    linked: ["Account Steam collegato", "Potrai ritrovare i tuoi giri su un altro PC. Torna su LMU Stats Viewer: puoi chiudere questa scheda."],
    recovered: ["Giri ritrovati", "Torna su LMU Stats Viewer: puoi chiudere questa scheda."],
    avatar: ["Avatar Steam visibile", "Il tuo avatar Steam appare accanto al tuo nome nelle classifiche (tranne in modalità anonima). Torna su LMU Stats Viewer: puoi chiudere questa scheda."],
    other_account: ["Altro account Steam", "Questo account Steam non è quello collegato ai tuoi giri condivisi. Accedi di nuovo con lo stesso account."],
    registered: ["Accesso con Steam riuscito", "Torna su LMU Stats Viewer: la condivisione si sta attivando. Puoi chiudere questa scheda."],
    not_found: ["Nessuna condivisione collegata a questo account", "Questo account Steam non ha giri condivisi: non c'è nulla da cancellare."],
    taken: ["Account Steam già in uso", "Questo account Steam ha già giri condivisi da un'altra installazione. Nell'app, cancella i dati di questa installazione, poi riattiva la condivisione: i tuoi giri verranno recuperati."],
    invalid: ["Accesso non confermato", "Steam non ha confermato l'accesso. Ricomincia dall'app."],
    expired: ["Richiesta scaduta", "Questa richiesta è scaduta (10 minuti). Ricomincia dall'app."],
  },
  pt: {
    band: "Entrar com a Steam",
    cta: "Ver as classificações",
    linked: ["Conta Steam vinculada", "Você poderá recuperar suas voltas em outro PC. Volte ao LMU Stats Viewer: você pode fechar esta aba."],
    recovered: ["Voltas recuperadas", "Volte ao LMU Stats Viewer: você pode fechar esta aba."],
    avatar: ["Avatar da Steam visível", "Seu avatar da Steam aparece ao lado do seu nome nas classificações (exceto no modo anônimo). Volte ao LMU Stats Viewer: você pode fechar esta aba."],
    other_account: ["Outra conta Steam", "Esta conta Steam não é a vinculada às suas voltas compartilhadas. Entre novamente com a mesma conta."],
    registered: ["Conectado com a Steam", "Volte ao LMU Stats Viewer: o compartilhamento está sendo ativado. Você pode fechar esta aba."],
    not_found: ["Nenhuma volta vinculada a esta conta", "Esta conta Steam não tem voltas compartilhadas: não há nada para excluir."],
    taken: ["Conta Steam já em uso", "Esta conta Steam já tem voltas compartilhadas a partir de outra instalação. No app, exclua os dados desta instalação e ative o compartilhamento de novo: suas voltas serão recuperadas."],
    invalid: ["Login não confirmado", "A Steam não confirmou o login. Comece de novo pelo app."],
    expired: ["Solicitação expirada", "Esta solicitação expirou (10 minutos). Comece de novo pelo app."],
  },
  pl: {
    band: "Zaloguj się przez Steam",
    cta: "Zobacz rankingi",
    linked: ["Konto Steam powiązane", "Swoje okrążenia odzyskasz też na innym komputerze. Wróć do LMU Stats Viewer: możesz zamknąć tę kartę."],
    recovered: ["Okrążenia odzyskane", "Wróć do LMU Stats Viewer: możesz zamknąć tę kartę."],
    avatar: ["Awatar Steam widoczny", "Twój awatar Steam pojawia się obok twojej nazwy w rankingach (z wyjątkiem trybu anonimowego). Wróć do LMU Stats Viewer: możesz zamknąć tę kartę."],
    other_account: ["Inne konto Steam", "To konto Steam nie jest tym, które powiązano z twoimi udostępnionymi okrążeniami. Zaloguj się ponownie na to samo konto."],
    registered: ["Zalogowano przez Steam", "Wróć do LMU Stats Viewer: udostępnianie jest właśnie włączane. Możesz zamknąć tę kartę."],
    not_found: ["Brak udostępnionych okrążeń powiązanych z tym kontem", "To konto Steam nie ma udostępnionych okrążeń: nie ma czego usuwać."],
    taken: ["Konto Steam jest już używane", "To konto Steam ma już okrążenia udostępnione z innej instalacji. W aplikacji usuń dane tej instalacji, a potem ponownie włącz udostępnianie: twoje okrążenia zostaną odzyskane."],
    invalid: ["Logowanie niepotwierdzone", "Steam nie potwierdził logowania. Zacznij od nowa z aplikacji."],
    expired: ["Żądanie wygasło", "To żądanie wygasło (10 minut). Zacznij od nowa z aplikacji."],
  },
  ru: {
    band: "Вход через Steam",
    cta: "Смотреть рейтинги",
    linked: ["Аккаунт Steam привязан", "Ты сможешь восстановить свои круги на другом ПК. Вернись в LMU Stats Viewer: эту вкладку можно закрыть."],
    recovered: ["Круги восстановлены", "Вернись в LMU Stats Viewer: эту вкладку можно закрыть."],
    avatar: ["Аватар Steam показывается", "Твой аватар Steam отображается рядом с именем в рейтингах (кроме анонимного режима). Вернись в LMU Stats Viewer: эту вкладку можно закрыть."],
    other_account: ["Другой аккаунт Steam", "Этот аккаунт Steam не тот, что привязан к твоим отправленным кругам. Войди снова с тем же аккаунтом."],
    registered: ["Вход через Steam выполнен", "Вернись в LMU Stats Viewer: обмен включается. Эту вкладку можно закрыть."],
    not_found: ["С этим аккаунтом не связано ни одного круга", "С этим аккаунтом Steam круги не отправлялись: удалять нечего."],
    taken: ["Аккаунт Steam уже используется", "У этого аккаунта Steam уже есть круги, отправленные с другой установки. В приложении удали данные этой установки, затем снова включи обмен: твои круги вернутся."],
    invalid: ["Вход не подтверждён", "Steam не подтвердил вход. Начни заново из приложения."],
    expired: ["Запрос истёк", "Срок действия этого запроса истёк (10 минут). Начни заново из приложения."],
  },
  nl: {
    band: "Inloggen met Steam",
    cta: "De ranglijsten bekijken",
    linked: ["Steam-account gekoppeld", "Je kunt je ronden nu op een andere pc terughalen. Ga terug naar LMU Stats Viewer: je kunt dit tabblad sluiten."],
    recovered: ["Ronden teruggehaald", "Ga terug naar LMU Stats Viewer: je kunt dit tabblad sluiten."],
    avatar: ["Steam-avatar wordt getoond", "Je Steam-avatar verschijnt naast je naam in de ranglijsten (behalve in anonieme modus). Ga terug naar LMU Stats Viewer: je kunt dit tabblad sluiten."],
    other_account: ["Ander Steam-account", "Dit Steam-account is niet het account dat aan je gedeelde ronden is gekoppeld. Log opnieuw in met hetzelfde account."],
    registered: ["Ingelogd met Steam", "Ga terug naar LMU Stats Viewer: delen wordt aangezet. Je kunt dit tabblad sluiten."],
    not_found: ["Geen gedeelde ronden gekoppeld aan dit account", "Dit Steam-account heeft geen gedeelde ronden: er is niets om te verwijderen."],
    taken: ["Steam-account al in gebruik", "Dit Steam-account heeft al ronden gedeeld vanaf een andere installatie. Verwijder in de app de gegevens van deze installatie en zet delen daarna weer aan: je ronden worden teruggehaald."],
    invalid: ["Inloggen niet bevestigd", "Steam heeft het inloggen niet bevestigd. Begin opnieuw vanuit de app."],
    expired: ["Verzoek verlopen", "Dit verzoek is verlopen (10 minuten). Begin opnieuw vanuit de app."],
  },
};

/** Logo de l'en-tête, le même que sur le site (`site.js`) : `site.css` n'en habille pas d'autre. */
const BRAND = `<a class="brand" href="/" aria-label="LMU Stats Viewer"><svg class="brand-wordmark" width="154" height="32" viewBox="21 14 327 68" aria-hidden="true" focusable="false"><use class="brand-monogram" href="/assets/lmu-wordmark.svg#monogram"></use><use href="/assets/lmu-wordmark.svg#lettering"></use></svg></a>`;

/** Page de confirmation (connexion lancée depuis une autre connexion Internet) : titre, texte, bouton. */
const CONFIRM: Record<PageLang, [string, string, string]> = {
  fr: ["Est-ce bien vous ?", "Cette connexion a été lancée depuis une autre connexion Internet. Continuez seulement si vous venez de cliquer sur « Se connecter avec Steam » dans LMU Stats Viewer. Si quelqu'un vous a envoyé ce lien, fermez cette page : il aurait accès à vos tours partagés.", "C'est moi, continuer"],
  en: ["Is this really you?", "This sign-in was started from another internet connection. Continue only if you have just clicked “Sign in with Steam” in LMU Stats Viewer. If someone sent you this link, close this page: they would get access to your shared laps.", "It's me, continue"],
  es: ["¿Eres realmente tú?", "Este inicio de sesión se lanzó desde otra conexión a Internet. Continúa solo si acabas de pulsar «Iniciar sesión con Steam» en LMU Stats Viewer. Si alguien te envió este enlace, cierra esta página: tendría acceso a tus vueltas compartidas.", "Soy yo, continuar"],
  de: ["Bist du das wirklich?", "Diese Anmeldung wurde über eine andere Internetverbindung gestartet. Fahre nur fort, wenn du gerade in LMU Stats Viewer auf „Mit Steam anmelden“ geklickt hast. Wenn dir jemand diesen Link geschickt hat, schließe diese Seite: Er bekäme Zugriff auf deine geteilten Runden.", "Ich bin es, weiter"],
  it: ["Sei davvero tu?", "Questo accesso è stato avviato da un'altra connessione Internet. Continua solo se hai appena cliccato su «Accedi con Steam» in LMU Stats Viewer. Se qualcuno ti ha inviato questo link, chiudi questa pagina: avrebbe accesso ai tuoi giri condivisi.", "Sono io, continua"],
  pt: ["É você mesmo?", "Este login foi iniciado em outra conexão de Internet. Continue somente se você acabou de clicar em “Entrar com a Steam” no LMU Stats Viewer. Se alguém enviou este link a você, feche esta página: essa pessoa teria acesso às suas voltas compartilhadas.", "Sou eu, continuar"],
  pl: ["Czy to na pewno ty?", "To logowanie rozpoczęto z innego połączenia internetowego. Kontynuuj tylko wtedy, gdy kliknięcie „Zaloguj się przez Steam” w LMU Stats Viewer sprzed chwili było twoje. Jeśli ktoś przysłał ci ten link, zamknij tę stronę: ta osoba uzyskałaby dostęp do twoich udostępnionych okrążeń.", "To ja, kontynuuj"],
  ru: ["Это точно ты?", "Этот вход был начат с другого интернет-подключения. Продолжай, только если кнопка «Sign in with Steam» в LMU Stats Viewer была нажата тобой только что. Если эту ссылку тебе кто-то прислал, закрой страницу: этот человек получит доступ к твоим отправленным кругам.", "Это я, продолжить"],
  nl: ["Ben jij dit echt?", "Deze inlogpoging is gestart vanaf een andere internetverbinding. Ga alleen verder als je zojuist in LMU Stats Viewer op “Sign in with Steam” hebt geklikt. Heeft iemand je deze link gestuurd, sluit dan deze pagina: diegene zou toegang krijgen tot je gedeelde ronden.", "Ik ben het, doorgaan"],
};

const ICON_OK = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const ICON_ERR = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8v5M12 16.5h.01"/><circle cx="12" cy="12" r="9"/></svg>';

/** `?v=` de la feuille de style : le même que les pages du site (vérifié par un test). */
const SITE_CSS_VERSION = 105;

/**
 * Page affichée dans le navigateur au retour de Steam : aux couleurs du site (même feuille
 * de style, même `?v=` que les pages du site), sans script (CSP stricte). Textes fixes.
 */
export function steamReturnPage(outcome: SteamOutcome | "confirm", mode: SteamMode | null, lang: PageLang, confirmKey = ""): string {
  const L = PAGE[lang];
  const asking = outcome === "confirm";
  const key: PageCase =
    asking ? "invalid" : outcome === "ok" ? (mode === "recover" ? "recovered" : mode === "register" ? "registered" : mode === "avatar" ? "avatar" : "linked") : outcome;
  const [title, body] = asking ? CONFIRM[lang] : L[key];
  const href = asking ? `/api/v1/steam/confirm?key=${encodeURIComponent(confirmKey)}` : "/classements.html";
  const ok = outcome === "ok";
  return `<!DOCTYPE html>
<html lang="${lang}" data-theme="light" data-app-theme="lmu-light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} — LMU Stats Viewer</title>
<link rel="icon" href="/favicon.ico?v=76">
<link rel="stylesheet" href="/assets/site.css?v=${SITE_CSS_VERSION}">
</head>
<body>
<header class="site-header"><div class="wrap header-inner">${BRAND}</div></header>
<main class="wrap steam-page">
  <section class="cgroup steam-card">
    <div class="cg-head cg-static"><span class="cg-name">${L.band}</span></div>
    <div class="steam-body">
      <span class="steam-ico ${ok ? "is-ok" : "is-err"}">${ok ? ICON_OK : ICON_ERR}</span>
      <h1>${title}</h1>
      <p class="muted">${body}</p>
      <a class="btn btn-primary" href="${href}">${asking ? CONFIRM[lang][2] : L.cta}</a>
    </div>
  </section>
</main>
</body>
</html>`;
}
