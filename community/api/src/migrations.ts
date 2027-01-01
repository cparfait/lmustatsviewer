/**
 * Migrations embarquées (pas de fichiers à copier dans l'image Docker). Chaque
 * migration s'applique une seule fois, dans l'ordre, tracée dans `schema_migrations`.
 * Ne JAMAIS modifier une migration publiée : en ajouter une nouvelle.
 */
import type { Db } from "./db.js";

const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: "init",
    sql: `
      create table installs (
        id uuid primary key,
        token_hash text not null unique,
        tag text not null,
        anonymous boolean not null default false,
        display_name text,
        name_played_on date,
        homonym boolean not null default false,
        hidden boolean not null default false,
        created_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now()
      );

      -- Un nom de pilote reste attaché à la première installation qui l'envoie ;
      -- une autre installation au même nom est affichée en homonyme (spec §1.4).
      create table name_claims (
        name_norm text primary key,
        install_id uuid not null references installs(id) on delete cascade,
        claimed_at timestamptz not null default now()
      );

      create table sessions (
        id bigserial primary key,
        install_id uuid not null references installs(id) on delete cascade,
        session_key text not null unique,
        received_at timestamptz not null default now(),
        app_version text not null,
        game_version text not null,
        game_minor text not null,
        played_on date not null,
        session_type text not null,
        setting text not null,
        track text not null,
        track_course text not null,
        car_class text not null,
        car_model text not null,
        driver_name text not null,
        aids_raw text not null,
        tc smallint,
        brake_help boolean not null,
        steer_help boolean not null,
        auto_shift boolean not null,
        best_time double precision not null,
        s1 double precision,
        s2 double precision,
        s3 double precision,
        lap_num integer not null,
        top_speed double precision,
        fuel double precision,
        compound_f text,
        compound_r text,
        best_s1 double precision,
        best_s2 double precision,
        best_s3 double precision,
        valid_laps integer not null,
        median_lap double precision,
        wet boolean not null,
        has_telemetry boolean not null,
        -- ok : compté ; slow : conservé hors percentiles (> 130 % de la médiane) ;
        -- hidden : masqué par la modération.
        status text not null default 'ok' check (status in ('ok', 'slow', 'hidden'))
      );

      create index sessions_combo_idx
        on sessions (track, track_course, car_class, game_minor, best_time);
      create index sessions_install_idx on sessions (install_id);
      create index sessions_received_idx on sessions (received_at);
    `,
  },
  {
    id: 2,
    name: "steam",
    sql: `
      -- « Se connecter avec Steam » : HMAC du SteamID64 (jamais l'identifiant lui-même).
      alter table installs add column steam_hash text unique;
      -- Secrets propres au serveur, créés au premier usage.
      create table server_secrets (
        name text primary key,
        value text not null
      );
      -- Connexions Steam en cours (10 min) : l'app interroge avec un identifiant secret
      -- dont seul le hash est gardé ; \`state\` voyage dans l'URL de retour de Steam.
      create table steam_logins (
        poll_hash text primary key,
        state text not null unique,
        mode text not null check (mode in ('link', 'recover')),
        install_id uuid references installs(id) on delete cascade,
        status text not null default 'pending',
        created_at timestamptz not null default now()
      );
    `,
  },
  {
    id: 3,
    name: "steam_register",
    sql: `
      -- Connexion Steam obligatoire pour partager : « register » retrouve l'installation
      -- liée au compte Steam, ou la crée.
      alter table steam_logins drop constraint steam_logins_mode_check;
      alter table steam_logins add constraint steam_logins_mode_check
        check (mode in ('link', 'recover', 'register'));
      alter table steam_logins add column existing boolean not null default false;
    `,
  },
  {
    id: 4,
    name: "driver_profile",
    sql: `
      -- Pays du profil du jeu (\`Settings.JSON\` → Nationality), envoyé par l'app.
      alter table installs add column nationality text;
      -- Avatar Steam, sur demande du joueur uniquement (mode « avatar ») : le SteamID64
      -- n'est conservé que pour rafraîchir l'avatar, et effacé quand il le retire.
      alter table installs add column steam_id text unique;
      alter table installs add column avatar text;
      alter table installs add column avatar_checked_at timestamptz;
      alter table steam_logins drop constraint steam_logins_mode_check;
      alter table steam_logins add constraint steam_logins_mode_check
        check (mode in ('link', 'recover', 'register', 'avatar'));
    `,
  },
  {
    id: 5,
    name: "avatar_default",
    sql: `
      -- Avatar Steam affiché par défaut (décision 2026-09-29) : le SteamID64 est gardé à
      -- chaque connexion Steam, sauf si le joueur a retiré son avatar.
      alter table installs add column avatar_off boolean not null default false;
    `,
  },
  {
    id: 6,
    name: "rival_week",
    sql: `
      -- Rival de la semaine (opt-in, désactivé par défaut) : un duel par semaine entre
      -- pilotes de rythme proche. Une ligne par pilote et par semaine (lundi UTC) ;
      -- rival_id null = en attente d'un partenaire.
      alter table installs add column rival_opt_in boolean not null default false;
      create table rival_pairs (
        week date not null,
        install_id uuid not null references installs(id) on delete cascade,
        rival_id uuid references installs(id) on delete set null,
        created_at timestamptz not null default now(),
        primary key (week, install_id)
      );
    `,
  },
  {
    id: 7,
    name: "setup_sharing",
    sql: `
      -- Tables de crans (opt-in) : texte affiché par le garage pour chaque index d'un
      -- réglage, par voiture (<dossier>/<version> du jeu). Donnée du jeu, pas un setup.
      create table notch_reports (
        install_id uuid not null references installs(id) on delete cascade,
        car_key text not null,
        param_id text not null,
        idx integer not null,
        display text not null,
        updated_at timestamptz not null default now(),
        primary key (install_id, car_key, param_id, idx)
      );
      create index notch_reports_car on notch_reports (car_key);
      create table notch_counts (
        install_id uuid not null references installs(id) on delete cascade,
        car_key text not null,
        param_id text not null,
        count integer not null,
        updated_at timestamptz not null default now(),
        primary key (install_id, car_key, param_id)
      );
      -- Setups publiés par le pilote (bouton « Publier », jamais automatique) : une
      -- ligne par version ; republier le même nom crée la version suivante.
      create table shared_setups (
        id bigserial primary key,
        install_id uuid not null references installs(id) on delete cascade,
        car_key text not null,
        car_folder text not null,
        car_class text not null,
        car_model text not null,
        track text not null,
        name text not null,
        version integer not null,
        setup_type text not null,
        notes text not null default '',
        svm text not null,
        best_lap double precision,
        game_version text,
        downloads integer not null default 0,
        created_at timestamptz not null default now(),
        unique (install_id, car_key, track, name, version)
      );
      create index shared_setups_combo on shared_setups (car_folder, track);
    `,
  },
  {
    id: 8,
    name: "shared_setups_test",
    sql: `
      -- Publication d'essai (app de développement ou bêta) : jamais montrée sur le site
      -- ni dans les versions publiées de l'app.
      alter table shared_setups add column test boolean not null default false;
    `,
  },
  {
    id: 9,
    name: "shared_setups_laps",
    sql: `
      -- Ce que le setup a roulé chez son auteur (setup chargé reconnu en piste par l'app) :
      -- tours, tours propres (chrono + trois secteurs, non invalidés), tours sous la pluie.
      -- NULL : publié par une app qui ne le sait pas.
      alter table shared_setups add column laps integer;
      alter table shared_setups add column clean_laps integer;
      alter table shared_setups add column wet_laps integer;
    `,
  },
  {
    id: 10,
    name: "track_double_utf8",
    sql: `
      -- Interlagos envoyé en double UTF-8 (anciens fichiers du jeu) : rejoint le vrai circuit.
      -- Les nouveaux envois sont corrigés à la réception (fixDoubleUtf8).
      update sessions set
        track = replace(replace(track, 'Ã³', 'ó'), 'Ã©', 'é'),
        track_course = replace(replace(track_course, 'Ã³', 'ó'), 'Ã©', 'é')
      where track like '%Ã%' or track_course like '%Ã%';
    `,
  },
  {
    id: 11,
    name: "race_data",
    sql: `
      -- Données de course d'une séance (D-93) : arrêts, conso, usure. Calculées chez le
      -- joueur ; effacées avec la séance (et donc avec l'installation).
      create table race_data (
        session_id bigint primary key references sessions(id) on delete cascade,
        stops real[] not null,
        fuel_per_lap real,
        wear_per_lap real,
        fuel_mult real,
        tire_mult real,
        green_laps integer not null,
        compound text
      );
    `,
  },
  {
    id: 12,
    name: "live_measures",
    sql: `
      -- Mesures en direct (D-93) : une ligne par joueur, tracé, voiture et version du jeu.
      create table live_measures (
        install_id uuid not null references installs(id) on delete cascade,
        track_course text not null,
        car_class text not null,
        car_model text not null,
        game_minor text not null,
        measured_on date not null,
        lane_s real,
        warmup_s real,
        energy_per_lap real,
        primary key (install_id, track_course, car_class, car_model, game_minor)
      );
      create index live_measures_combo_idx on live_measures (lower(track_course), car_class);
    `,
  },
  {
    id: 13,
    name: "brake_laps",
    sql: `
      -- Zones de freinage (D-96) : le tour propre le plus rapide par joueur, tracé, voiture et
      -- version du jeu. zones = [[début m, km/h, mini km/h, relâchement m], …].
      -- mark = [distance m, x, z] : cale les distances sur le dessin du circuit.
      create table brake_laps (
        install_id uuid not null references installs(id) on delete cascade,
        track_course text not null,
        car_class text not null,
        car_model text not null,
        game_minor text not null,
        measured_on date not null,
        lap_s real not null,
        lap_m real not null,
        mark real[] not null,
        zones jsonb not null,
        primary key (install_id, track_course, car_class, car_model, game_minor)
      );
      create index brake_laps_combo_idx on brake_laps (lower(track_course), car_class);
    `,
  },
  {
    id: 14,
    name: "installs_app_version",
    sql: `
      -- Version de l'app à sa dernière visite (en-tête User-Agent), et non plus à son dernier
      -- envoi de session : une mise à jour sans nouvelle session se voit aussi. Départ : la
      -- version du dernier envoi, remplacée à la prochaine visite.
      alter table installs add column app_version text;
      update installs i set app_version = l.app_version
      from (select distinct on (install_id) install_id, app_version
            from sessions order by install_id, received_at desc, id desc) l
      where l.install_id = i.id;
    `,
  },
  {
    id: 15,
    name: "bans_and_cache_epoch",
    sql: `
      -- Compte masqué (banni) qui supprime ses données : seule l'empreinte du compte Steam est
      -- gardée, sinon supprimer puis se reconnecter levait le bannissement. Relue à
      -- l'inscription, où elle redevient installs.hidden (et quitte cette table).
      create table bans (steam_hash text primary key);
      -- Compteur avancé par les commandes d'administration (autre processus) : le serveur
      -- vide alors les réponses gardées en mémoire (cache.ts).
      create table cache_epoch (
        only_row boolean primary key default true check (only_row),
        n bigint not null default 0
      );
      insert into cache_epoch default values;
    `,
  },
  {
    id: 16,
    name: "missed_phrases",
    sql: `
      -- Questions que l'ingénieur n'a pas comprises, envoyées à la demande du pilote (D-132).
      -- Un cumul par phrase, sans installation ni adresse : impossible de savoir de qui elle vient.
      create table missed_phrases (
        id bigserial primary key,
        lang text not null,
        why text not null,
        phrase text not null,
        topic text not null default '',
        n integer not null default 0,
        app_version text not null,
        first_day date not null default current_date,
        last_day date not null default current_date,
        unique (lang, why, phrase, topic)
      );
      create index missed_phrases_last_day on missed_phrases (last_day);
    `,
  },
  {
    id: 17,
    name: "install_tokens",
    sql: `
      -- Accès des autres PC du même joueur. Avant, se connecter avec Steam sur un second PC
      -- coupait le premier, qui annonçait ensuite un effacement jamais fait (P-1).
      -- installs.token_hash reste l'accès du dernier PC connecté.
      create table install_tokens (
        token_hash text primary key,
        install_id uuid not null references installs(id) on delete cascade,
        last_seen_at timestamptz not null default now()
      );
      create index install_tokens_install on install_tokens (install_id);
    `,
  },
];

export async function migrate(db: Db): Promise<number[]> {
  await db.query(`
    create table if not exists schema_migrations (
      id integer primary key,
      name text not null,
      applied_at timestamptz not null default now()
    )`);
  const done = new Set(
    (await db.query<{ id: number }>("select id from schema_migrations")).map((r) => r.id),
  );
  const applied: number[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    await db.transaction(async (tx) => {
      // Une migration peut dépasser la limite des requêtes du service (index.ts).
      await tx.query("set local statement_timeout = 0");
      await tx.query(m.sql);
      await tx.query("insert into schema_migrations (id, name) values ($1, $2)", [m.id, m.name]);
    });
    applied.push(m.id);
  }
  return applied;
}
