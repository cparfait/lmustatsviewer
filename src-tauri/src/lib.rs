mod commands;
mod db;
mod mic_permission;
mod error;
mod models;
pub mod xml_parser;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

pub use db::DbState;
pub use error::{AppError, AppResult};

/// Ce qui est retenu de la fenêtre principale d'un lancement à l'autre. Pas la visibilité :
/// l'app quittée depuis la zone de notification redémarrerait cachée.
fn main_window_flags() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

/// Écrit tout de suite la taille et la position de la fenêtre principale. L'extension ne le fait
/// qu'à une fermeture normale : ni la mise à jour ni un arrêt de Windows n'y passent.
/// À appeler depuis le thread principal (les événements de fenêtre y prennent le même verrou).
pub(crate) fn save_main_window(app: &tauri::AppHandle) {
    // Réduite dans la barre des tâches, elle ne se dit plus agrandie : on garde l'état connu.
    let minimized = app
        .get_webview_window("main")
        .is_some_and(|w| w.is_minimized().unwrap_or(false));
    if minimized {
        return;
    }
    if let Err(e) = app.save_window_state(main_window_flags()) {
        crate::app_warn!("taille de la fenêtre non enregistrée : {e}");
    }
}

/// Affiche et met au premier plan la fenêtre principale.
fn show_main(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

/// Construit l'icône du system tray et son menu.
///
/// Idempotent : si un tray portant l'id `main-tray` existe déjà, il est d'abord
/// retiré pour éviter les doublons. Appelé au démarrage (si la préférence
/// `system_tray` est active) et par la commande `set_tray_enabled` lorsque
/// l'utilisateur réactive l'option.
pub(crate) fn build_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    // Retire un éventuel tray existant pour rester idempotent.
    app.remove_tray_by_id("main-tray");

    let open_i = MenuItem::with_id(app, "open", "Ouvrir l'application", true, None::<&str>)?;
    let live_i = MenuItem::with_id(app, "live", "Live", true, None::<&str>)?;
    let overlays_i = MenuItem::with_id(app, "overlays", "Overlays", true, None::<&str>)?;
    let telemetry_i = MenuItem::with_id(app, "telemetry", "Télémétrie", true, None::<&str>)?;
    let config_i = MenuItem::with_id(app, "config", "Configuration", true, None::<&str>)?;
    let update_i = MenuItem::with_id(
        app,
        "update",
        "Vérifier les mises à jour",
        true,
        None::<&str>,
    )?;
    let quit_i = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[
            &open_i,
            &live_i,
            &overlays_i,
            &telemetry_i,
            &config_i,
            &update_i,
            &sep,
            &quit_i,
        ],
    )?;

    let mut tray = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("LMU Stats Viewer")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "live" => {
                show_main(app);
                let _ = app.emit("tray-nav", "/live");
            }
            "overlays" => {
                show_main(app);
                let _ = app.emit("tray-nav", "/overlays");
            }
            "telemetry" => {
                show_main(app);
                let _ = app.emit("tray-nav", "/telemetry");
            }
            "config" => {
                show_main(app);
                let _ = app.emit("tray-nav", "/config");
            }
            "update" => {
                show_main(app);
                let _ = app.emit("tray-check-update", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon().cloned() {
        tray = tray.icon(icon);
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Base locale impossible à ouvrir : rien ne fonctionne sans elle, et sans console ni interface
/// l'arrêt serait muet. Boîte d'erreur native, avant que le texte de l'interface existe, donc
/// traduite ici d'après la langue de Windows.
fn db_fatal(detail: &str) -> Box<dyn std::error::Error> {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" {
            fn MessageBoxW(hwnd: *mut std::ffi::c_void, text: *const u16, caption: *const u16, kind: u32) -> i32;
        }
        #[link(name = "kernel32")]
        extern "system" {
            fn GetUserDefaultLocaleName(name: *mut u16, len: i32) -> i32;
        }
        let mut buf = [0u16; 85];
        // SAFETY : tampon de la taille annoncée.
        let n = unsafe { GetUserDefaultLocaleName(buf.as_mut_ptr(), buf.len() as i32) };
        let locale = String::from_utf16_lossy(&buf[..n.max(1) as usize - 1]);
        let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
        let text = wide(&format!("{}\n\n{detail}", db_fatal_text(&locale)));
        let caption = wide("LMU Stats Viewer");
        // SAFETY : chaînes terminées par un zéro, vivantes pendant l'appel ; 0x10 = MB_ICONERROR.
        unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), caption.as_ptr(), 0x10) };
    }
    Box::<dyn std::error::Error>::from(format!("base locale : {detail}"))
}

/// Message d'une base impossible à ouvrir, dans la langue du système (anglais par défaut).
fn db_fatal_text(locale: &str) -> &'static str {
    // Portugais du Portugal (D-53) : seule variante régionale.
    if locale.get(..5).is_some_and(|l| l.eq_ignore_ascii_case("pt-PT")) {
        return "Não foi possível abrir a base de dados local da aplicação. Não foi alterada. Verifica o espaço em disco e as permissões da pasta, fecha outra cópia da aplicação se estiver aberta e reinicia-a.";
    }
    match locale.get(..2).unwrap_or("").to_ascii_lowercase().as_str() {
        "fr" => "Impossible d'ouvrir la base locale de l'application. Elle n'a pas été modifiée. Vérifie l'espace disque et les droits du dossier, ferme une autre copie de l'app si elle est ouverte, puis relance.",
        "es" => "No se puede abrir la base de datos local de la aplicación. No se ha modificado. Comprueba el espacio en disco y los permisos de la carpeta, cierra otra copia de la app si está abierta y vuelve a iniciarla.",
        "de" => "Die lokale Datenbank der App lässt sich nicht öffnen. Sie wurde nicht verändert. Prüfe den Speicherplatz und die Ordnerrechte, schließe eine eventuell offene zweite Instanz der App und starte sie neu.",
        "it" => "Impossibile aprire il database locale dell'app. Non è stato modificato. Controlla lo spazio su disco e i permessi della cartella, chiudi un'altra copia dell'app se è aperta e riavviala.",
        "pt" => "Não foi possível abrir o banco de dados local do app. Ele não foi modificado. Verifique o espaço em disco e as permissões da pasta, feche outra cópia do app se estiver aberta e reinicie-o.",
        "ru" => "Не удалось открыть локальную базу данных приложения. Она не изменена. Проверь место на диске и права на папку, закрой вторую копию приложения, если она открыта, и запусти его снова.",
        "pl" => "Nie można otworzyć lokalnej bazy danych aplikacji. Nie została zmieniona. Sprawdź miejsce na dysku i uprawnienia do folderu, zamknij drugą kopię aplikacji, jeśli jest otwarta, i uruchom ją ponownie.",
        "nl" => "De lokale database van de app kan niet worden geopend. Ze is niet gewijzigd. Controleer de schijfruimte en de maprechten, sluit een eventueel tweede exemplaar van de app en start de app opnieuw.",
        _ => "The app's local database cannot be opened. It has not been changed. Check the disk space and the folder permissions, close any other running copy of the app, then restart it.",
    }
}

pub fn run() {
    commands::watchdog::let_windows_report_crashes();
    let builder = tauri::Builder::default();
    // Une seule app à la fois (en premier, avant toute autre extension) : un second
    // lancement remet la première au premier plan et lui passe un éventuel lien
    // `lmustats://`. Pas en développement : l'app installée garderait la main.
    #[cfg(debug_assertions)]
    use tauri_plugin_single_instance as _;
    #[cfg(not(debug_assertions))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| show_main(app)));
    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        // Fenêtre principale seulement : l'overlay gère lui-même sa taille et sa place.
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(main_window_flags())
                .with_filter(|label| label == "main")
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            // Système
            commands::system::get_app_version,
            commands::system::installer_language,
            commands::system::gpu_memory,
            commands::deep_link::deep_link_take,
            commands::system::ping,
            commands::system::check_plugin_installed,
            commands::system::check_plugin_enabled,
            commands::system::install_plugin,
            commands::system::set_tray_enabled,
            commands::system::save_main_window,
            // Configuration + détection du jeu
            commands::config::get_config,
            commands::config::set_config,
            commands::config::get_all_config,
            commands::config::detect_lmu,
            commands::config::inspect_lmu,
            commands::config::game_profile_status,
            commands::config::game_voice_status,
            commands::game_voices_mute::mute_game_voices,
            commands::game_voices_mute::restore_game_voices,
            commands::game_voices_mute::game_voices_pending,
            // Indexation
            commands::indexer::run_setup,
            commands::indexer::sync_index,
            commands::indexer::reindex_all,
            commands::indexer::clear_index_cache,
            commands::indexer::purge_empty_sessions,
            commands::indexer::count_empty_sessions,
            // Requêtes Dashboard / Sessions
            commands::queries::get_dashboard_stats,
            commands::queries::get_best_laps,
            commands::queries::get_filter_options,
            commands::queries::get_game_versions,
            commands::queries::get_sessions_list,
            commands::queries::get_sessions_overview,
            commands::queries::get_race_activity,
            commands::queries::get_career_races,
            commands::career_facts::get_career_facts,
            commands::queries::save_image_file,
            commands::save_paths::pick_save_path,
            // Détail d'une session + graphe de tours
            commands::session_detail::get_session_detail,
            commands::session_detail::get_lap_chart_data,
            commands::session_detail::get_chart_compare_sessions,
            commands::session_detail::get_track_contact_sessions,
            commands::session_detail::get_driver_contact_history,
            commands::session_links::get_session_links,
            // Garage — configurations de voiture (.svm)
            commands::setups::scan_setups,
            commands::setups::list_track_folders,
            commands::setup_usage::get_session_setup_usage,
            commands::live_record::get_session_pit_stops,
            // Replays du jeu (.Vcr) : inventaire, lecture, régie
            commands::game_replay::game_replays,
            commands::game_replay::game_replay_for_session,
            commands::game_replay::game_replays_trash,
            commands::game_replay::game_replay_play,
            commands::game_replay::game_replay_status,
            commands::game_replay::game_replay_cars,
            commands::game_replay::game_replay_incidents,
            commands::game_replay::game_replay_seek,
            commands::game_replay::game_replay_focus,
            commands::game_replay::game_replay_command,
            commands::game_replay::game_replay_camera,
            commands::game_replay::game_replay_show,
            commands::game_replay::game_replay_quit,
            commands::game_replay::game_replay_on_screen,
            commands::setup_usage::get_setup_session_usage,
            commands::setup_usage::set_loaded_setup_tracking,
            commands::setup_usage::get_setups_stats,
            commands::setup_advice::record_setup_advice,
            commands::setup_advice::get_setup_advice_follow,
            commands::setups::list_setups,
            commands::setups::get_setup,
            commands::setups::get_setup_content,
            commands::setups::update_setup,
            commands::setups::duplicate_setup,
            commands::setups::set_setup_type,
            commands::setups::set_setup_notes,
            commands::setups::delete_setup,
            commands::setups::export_setup,
            commands::setups::compare_setups,
            commands::setups::compare_setup_with_content,
            commands::setups::create_setup,
            commands::setups::search_sessions_for_setup,
            commands::setups::set_setup_linked_session,
            commands::setups::get_setups_for_session,
            commands::setups::list_setup_entries,
            commands::setups::import_setup_content,
            commands::setups::pick_setup_files,
            commands::setup_bases::capture_neutral_setup,
            commands::setup_bases::list_neutral_setups,
            commands::setup_bases::create_setup_from_neutral,
            commands::setups::get_session_summary,
            // Records personnels
            commands::records::get_records_overview,
            commands::records::get_track_car_summary,
            commands::records::get_record_progression,
            // Télémétrie post-session (fichiers .duckdb de LMU)
            commands::telemetry::list_telemetry_files,
            commands::telemetry::get_telemetry_meta,
            commands::telemetry::get_telemetry_channels,
            commands::telemetry_link::telemetry_link_for_file,
            commands::telemetry_link::telemetry_links_for_session,
            commands::telemetry_link::telemetry_folder_status,
            commands::telemetry_setup::get_telemetry_setup,
            commands::telemetry_setup::compare_telemetry_setups,
            commands::insights::best_session,
            commands::insights::weekly_progress,
            commands::telemetry_lab::analyze_telemetry_lab,
            // AI Coach — proxy HTTP générique vers les fournisseurs d'IA
            commands::ai::ai_chat,
            commands::ai::ai_chat_stream,
            commands::ai::ai_chat_stream_cancel,
            commands::ai::ai_list_models,
            commands::ai::ai_set_key,
            commands::ai::ai_get_key,
            commands::ai::ai_get_voice_key,
            commands::ai::ai_set_provider_key,
            commands::ai::ai_get_provider_key,
            commands::community::community_status,
            commands::community::community_preview,
            commands::community::community_enable,
            commands::community::community_disable,
            commands::community::community_set_anonymous,
            commands::community::community_delete,
            commands::community::community_steam_start,
            commands::community::community_steam_poll,
            commands::community::community_set_avatar,
            commands::community::community_sync,
            commands::community::community_public,
            commands::community::community_briefing,
            commands::community::community_rival,
            commands::community::community_notches_push,
            commands::community::community_setup_publish,
            commands::community::community_setups_mine,
            commands::community::community_setup_item,
            commands::community::community_setup_delete,
            commands::community::community_set_rival,
            commands::community::community_my_combos,
            commands::community::community_send_phrases,
            commands::coach::coach_ref_save,
            commands::coach::coach_ref_load,
            commands::coach::coach_ref_mark_stale,
            commands::coach::coach_history_upsert,
            commands::coach::coach_history_load,
            commands::coach::coach_save_corpus,
            commands::motec::coach_parse_ld,
            commands::motec_export::export_telemetry_ld,
            commands::ai::coach_note_add,
            commands::ai::coach_notes_for_combo,
            commands::ai::coach_note_delete,
            commands::ai_usage::ai_usage_add,
            commands::ai_usage::ai_usage_list,
            commands::ai_usage::ai_usage_clear,
            // Live timing — shared memory rF2/LMU
            commands::live::get_live_data,
            commands::live::track_outline,
            commands::live::list_weather_files,
            commands::race_save::recent_race_save,
            commands::live::is_sim_running,
            commands::live::start_live_polling,
            commands::live::stop_live_polling,
            commands::lmu_rest::get_lmu_garage_bounds,
            commands::regie::regie_start,
            commands::regie::regie_stop,
            commands::regie::regie_status,
            commands::regie::regie_set_theme,
            commands::regie::regie_set_map_north_up,
            commands::regie::regie_set_units,
            commands::regie::regie_set_pit_writes,
            commands::regie::regie_set_pit_order,
            commands::regie::regie_forget_devices,
            db::db_quarantine_notice,
            db::db_quarantine_identity_kept,
            commands::regie::regie_push_screen,
            commands::regie::regie_rename_device, commands::regie::regie_set_device_paused,
            commands::tools::tools_detect_known,
            commands::tools::tools_set_launcher,
            commands::tools::tools_launcher_status,
            commands::tools::tools_launch_now,
            commands::tools::launch_lmu,
            commands::tools::lmu_is_running,
            commands::track_mods::track_mods_status,
            commands::track_mods::track_mods_pick,
            commands::track_mods::track_mods_install,
            commands::track_mods::track_mods_restore,
            commands::track_mods::track_mods_delete,
            commands::track_mods::track_mods_reinstall,
            commands::track_mods::track_mods_switch,
            commands::track_mods::track_mods_import_zip,
            commands::track_mods::track_mods_staging,
            commands::track_mods::track_mods_pick_staging,
            commands::track_mods::track_mods_watch,
            commands::tools::pc_diagnostic,
            commands::tools::fix_plugin_dma,
            commands::tools::enable_plugin,
            commands::tools::open_plugin_folder,
            commands::widget_server::widget_server_start,
            commands::widget_server::widget_server_stop,
            commands::widget_server::widget_server_status,
            commands::widget_server::widget_server_set_language,
            commands::widget_server::widget_server_set_titles,
            commands::obs_scenes::obs_get_settings,
            commands::obs_scenes::obs_save_settings,
            commands::obs_scenes::obs_import_password,
            commands::obs_scenes::obs_status,
            commands::obs_scenes::obs_canvas_size,
            commands::obs_scenes::obs_create_scenes,
            commands::lmu_rest_write::get_pit_menu,
            commands::lmu_rest_write::set_pit_menu_item,
            commands::lmu_rest_write::load_setup_in_game,
            commands::queries::save_text_file,
            commands::lmu_rest::get_lmu_vehicle_condition,
            commands::lmu_car_images::get_game_car_image,
            // Overlays in-game (fenêtre transparente always-on-top)
            commands::overlay::open_overlay_window,
            commands::overlay::close_overlay_window,
            commands::overlay::set_overlay_edit_mode,
            commands::overlay::set_overlay_clickthrough,
            commands::overlay::is_overlay_open,
            commands::overlay::get_overlay_edit_mode,
            commands::overlay::get_overlay_origin,
            commands::overlay::get_overlay_screens,
            commands::overlay::refresh_overlay_bounds,
            commands::overlay::set_overlay_cover,
            // Synthèse vocale neuronale (Piper)
            commands::tts::tts_synthesize,
            commands::tts::tts_warmup,
            commands::tts::tts_piper_cache_missing,
            commands::tts::tts_available,
            commands::tts::tts_list_voices,
            commands::tts_cloud::tts_cloud_synthesize,
            commands::tts_cloud::tts_cloud_cache_clear,
            commands::tts_cloud::tts_cloud_cache_missing,
            commands::tts_cloud::tts_cloud_get_json,
            // Paquet de voix préparée (lu sur le disque, jamais le réseau)
            // Téléchargement à la demande des modèles vocaux (voix Piper, Vosk)
            commands::assets::assets_catalog,
            commands::assets::asset_download,
            commands::assets::asset_delete,
            commands::assets::dev_simulate_old_voice,
            // Reconnaissance vocale par commandes (Vosk, spotter Couche 2)
            commands::stt::stt_available,
            commands::stt::stt_recognize,
            commands::stt::stt_recognize_free,
            commands::stt_parakeet::stt_set_free_engine,
            commands::stt_parakeet::stt_parakeet_status,
            // Push-to-talk sur un bouton de volant (winmm + HID brut, hors focus)
            commands::wheel::wheel_capture,
            commands::wheel::wheel_watch,
            commands::wheel::wheel_watch_mark,
            commands::wheel::wheel_watch_actions,
            commands::voice_input::voice_input_start,
            commands::voice_input::voice_input_stop,
            commands::voice_input::voice_input_devices,
            commands::voice_input::voice_input_status,
            commands::voice_input::voice_input_set_muted,
            commands::voice_input::voice_input_expect_answer,
            commands::voice_input::ptt_begin,
            commands::voice_input::ptt_end,
            commands::voice_input::ptt_end_dual,
            commands::voice_input::ptt_cancel,
            // Captures brutes de la mémoire partagée (enregistrement / rejeu)
            commands::live::shm_record_start,
            commands::live::shm_record_stop,
            commands::live::shm_replay_start,
            commands::live::shm_replay_stop,
            commands::live::shm_status,
            // Son du jeu baissé pendant que l'ingénieur parle
            commands::audio_duck::duck_game_audio,
            commands::audio_duck::unduck_game_audio,
            commands::audio_duck::duck_status,
            commands::audio_duck::voice_chat_level,
            // Journal + rapport de bug local
            commands::applog::log_write,
            commands::applog::export_report,
            commands::applog::save_radio_excerpt,
            // Sonde de la page principale (battement)
            commands::watchdog::front_heartbeat,
            // Notes vocales du pilote (par virage)
            commands::voice_notes::voice_note_keep_capture,
            commands::voice_notes::voice_note_save_last,
            commands::voice_notes::voice_note_list,
            commands::voice_notes::voice_note_read,
            commands::voice_notes::voice_note_delete,
            commands::voice_notes::voice_note_clear,
            // Cohabitation avec un autre ingénieur radio
            commands::tools::other_engineer_running,
        ])
        .setup(|app| {
            #[cfg(debug_assertions)]
            {
                println!("[tauri] LMU Stats Viewer v3 — dev mode");
            }

            // Journal de l'app en premier : tout ce qui suit peut y écrire.
            if let Ok(dir) = app.path().app_data_dir() {
                commands::applog::init(&dir);
                commands::applog::install_panic_hook();
                // Témoin de séance : constate une fin anormale de la précédente.
                commands::watchdog::begin_session(&dir, &app.package_info().version.to_string());
                // Sonde de la page principale + rafraîchissement du témoin.
                commands::watchdog::start(app.handle());
            }
            crate::app_info!("démarrage v{}", app.package_info().version);
            // Son du jeu resté baissé après un arrêt brutal de l'app : rétabli.
            commands::audio_duck::restore_after_crash(app.handle());
            // D-58 : voix Piper d'origine et paquet Cartesia des versions précédentes effacés.
            let handle = app.handle().clone();
            std::thread::spawn(move || commands::assets::remove_legacy_voices(&handle));
            commands::voice_idle::start(app.handle().clone());

            // Base locale : un fichier abîmé ne doit pas empêcher l'app de démarrer. On le
            // met de côté et on repart d'une base neuve (l'index se reconstruit depuis les
            // fichiers du jeu ; réglages et notes repartent de zéro, l'accueil le signale).
            // Toute autre erreur (droits, disque, verrou) ne touche pas au fichier.
            let db_state = match db::init_db(app.handle()) {
                Ok(s) => s,
                Err(db::DbOpenError::Corrupt(e)) => {
                    crate::app_error!("base locale abîmée, mise de côté : {e}");
                    db::quarantine_db(app.handle());
                    let fresh = db::init_db(app.handle()).map_err(|e2| {
                        crate::app_error!("base locale : échec après remise à zéro : {e2}");
                        db_fatal(&e2.to_string())
                    })?;
                    db::recover_identity(app.handle(), &fresh);
                    fresh
                }
                Err(e) => {
                    crate::app_error!("base locale : ouverture impossible, fichier laissé en place : {e}");
                    return Err(db_fatal(&e.to_string()));
                }
            };
            app.manage(db_state);
            db::start_maintenance(app.handle());

            // ── System tray ───────────────────────────────────────────────
            // L'icône n'est créée que si la préférence `system_tray` est active
            // (défaut : oui). La commande `set_tray_enabled` la crée/retire à
            // chaud quand l'utilisateur bascule l'option.
            let tray_enabled = db::config_get(app.state::<DbState>().inner(), "system_tray")
                .ok()
                .flatten()
                .map(|v| v != "false")
                .unwrap_or(true);
            if tray_enabled {
                build_tray(app.handle())?;
            }

            // Pont REST : interroger aussi le jeu hors piste (garage, pause,
            // menus) ? Défaut : non (plantages de LMU relevés sur ses écrans).
            commands::lmu_rest::set_poll_off_track(
                db::config_get(app.state::<DbState>().inner(), commands::lmu_rest::CONFIG_POLL_OFF_TRACK)
                    .ok()
                    .flatten()
                    .is_some_and(|v| v == "true"),
            );

            // Changement de scène OBS automatique (défaut : non).
            commands::obs_scenes::init(app.handle());

            // Pénalités en attente lues sur le flux « interface » du jeu (défaut : non).
            commands::lmu_ui_socket::set_enabled(commands::lmu_ui_socket::enabled_from_config(
                db::config_get(app.state::<DbState>().inner(), commands::lmu_ui_socket::CONFIG_UI_SOCKET)
                    .ok()
                    .flatten()
                    .as_deref(),
            ));

            // Setup chargé reconnu en piste (défaut : oui). Garde la lecture live
            // active même page Live fermée, pour noter chaque tour avec son setup.
            commands::setup_usage::apply_tracking(
                app.handle(),
                commands::lmu_rest::setup_tracking_from_config(
                    db::config_get(app.state::<DbState>().inner(), commands::lmu_rest::CONFIG_SETUP_TRACKING)
                        .ok()
                        .flatten()
                        .as_deref(),
                ),
            );

            // Liens `lmustats://` du site : celui qui a lancé l'app, puis les suivants
            // (transmis par un second lancement via l'instance unique).
            app.manage(commands::deep_link::PendingLinks::default());
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                // En développement, l'adresse n'est enregistrée que sur demande : elle
                // pointerait sinon vers l'exécutable de développement à la place de l'app installée.
                #[cfg(debug_assertions)]
                if std::env::var_os("LMUSV_REGISTER_DEEPLINK").is_some() {
                    let _ = app.deep_link().register_all();
                }
                // Lien de lancement : l'extension ne le voit que s'il est l'unique argument ;
                // on le cherche aussi parmi tous les arguments (lancement de développement
                // `tauri dev`, raccourci avec des options).
                let mut urls: Vec<String> = app
                    .deep_link()
                    .get_current()
                    .ok()
                    .flatten()
                    .unwrap_or_default()
                    .into_iter()
                    .map(|u| u.to_string())
                    .collect();
                for arg in std::env::args().skip(1) {
                    if !urls.iter().any(|u| u.eq_ignore_ascii_case(&arg) || u.trim_end_matches('/') == arg) {
                        urls.push(arg);
                    }
                }
                commands::deep_link::accept(app.handle(), urls);
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    show_main(&handle);
                    commands::deep_link::accept(&handle, event.urls().into_iter().map(|u| u.to_string()));
                });
            }

            // Micro accordé d'office aux pages de l'app : plus de demande WebView2.
            if let Some(win) = app.get_webview_window("main") {
                mic_permission::allow_app_microphone(&win);
                // Chute du processus de rendu signalée par WebView2.
                commands::watchdog::watch_process_failed(&win);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            // Fenêtre détruite → on libère ses souscriptions au flux `live-data`.
            // Indispensable pour la fenêtre `overlay` : elle est détruite sans
            // que le nettoyage React ait lieu, donc son `stop_live_polling`
            // n'arrivait jamais et le thread de polling continuait d'émettre à
            // 20 Hz vers toutes les fenêtres pour le reste de la session.
            if let WindowEvent::Destroyed = event {
                commands::live::release_window(window.label());
            }
            // Fermeture de la fenêtre principale → réduction dans le tray
            // si la préférence `system_tray` est active (défaut : oui).
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    save_main_window(window.app_handle());
                    let state = window.state::<DbState>();
                    let tray_enabled = db::config_get(state.inner(), "system_tray")
                        .ok()
                        .flatten()
                        .map(|v| v != "false")
                        .unwrap_or(true);
                    if tray_enabled {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("erreur au démarrage de l'application Tauri")
        .run(|app, event| {
            // Fermeture de l'app : le son du jeu retrouve son volume.
            if let tauri::RunEvent::Exit = event {
                commands::audio_duck::restore_on_exit(app);
                // Voix du jeu coupées par l'app : valeurs d'origine remises.
                commands::game_voices_mute::restore_on_exit(app);
                // Coach IA local : la mémoire vidéo du modèle est rendue.
                commands::ai::release_ollama_on_exit(app);
                // Journal de la base vidé dans le fichier principal.
                if let Some(state) = app.try_state::<DbState>() {
                    db::flush_on_exit(state.inner());
                }
                // Fermeture normale : le témoin de séance disparaît.
                commands::watchdog::end_session();
            }
        });
}
