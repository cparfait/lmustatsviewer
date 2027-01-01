//! Overlays in-game — fenêtre transparente unique, always-on-top, click-through.
//!
//! Une seule fenêtre (`label = "overlay"`) peut couvrir **tous les écrans** (le bureau
//! virtuel) et non le seul moniteur principal : un widget peut ainsi être glissé sur
//! n'importe quel écran. Hors du mode Édition, elle se limite aux écrans où un widget est
//! posé (`set_overlay_cover`, D-134) : sa surface est de la mémoire vidéo. Elle est
//! transparente, sans bordure et ignore les événements souris (click-through) en
//! mode normal → les clics passent au jeu. Le **mode Édition** réactive la souris
//! pour permettre de déplacer les widgets, et émet `overlay-edit-mode` vers le front.
//!
//! Toute la manipulation de fenêtre se fait ici (Rust) : la fenêtre `main` n'a donc
//! pas besoin de permissions JS supplémentaires pour créer/piloter l'overlay.
//!
//! ⚠️ Ces commandes sont **`async`** (pas `fn` sync). En Tauri 2, une commande
//! synchrone s'exécute sur le **thread principal** (la boucle d'événements) ; or
//! la création/manipulation de fenêtre (`build`, `set_focus`,
//! `set_ignore_cursor_events`…) doit passer par cette même boucle → une commande
//! sync qui les appelle **bloque le thread principal en attendant le thread
//! principal** = deadlock (tout le backend gèle). En les rendant `async`, elles
//! tournent hors du thread principal et les opérations de fenêtre s'exécutent
//! normalement.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl,
    WebviewWindowBuilder,
};

use crate::error::AppError;

const OVERLAY_LABEL: &str = "overlay";

/// Fond transparent posé **avant** le premier rendu de la page.
///
/// `index.html` est commun à toutes les fenêtres et donne au `body` le fond opaque
/// de l'app ; la fenêtre overlay ne le retirait qu'une fois React monté. Entre les
/// deux, tous les écrans étaient peints d'un aplat (flash d'environ 0,2 s signalé par
/// un testeur, 2026-12-17). Feuille construite en JS : ne dépend ni du `<head>` (pas
/// encore analysé à ce moment) ni de la CSP.
const TRANSPARENT_BACKGROUND_JS: &str = r#"(() => {
  const s = new CSSStyleSheet();
  s.replaceSync("html, body { background: transparent !important; }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, s];
})();"#;

/// Remet la fenêtre au-dessus du jeu, sans lui donner le focus.
///
/// `set_always_on_top(true)` ne fait rien si la fenêtre l'est déjà : or le jeu peut
/// être repassé devant depuis. Avant, réafficher les overlays recréait la fenêtre, qui
/// revenait donc devant ; maintenant qu'elle est gardée ouverte, on le demande.
#[cfg(windows)]
fn raise_topmost(win: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
    };
    let Ok(hwnd) = win.hwnd() else { return };
    // SAFETY : poignée d'une fenêtre de l'app ; un échec est sans conséquence.
    unsafe {
        let _ = SetWindowPos(
            HWND(hwnd.0),
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
        );
    }
}

#[cfg(not(windows))]
fn raise_topmost(_win: &tauri::WebviewWindow) {}

/// Emplacement d'un widget activé, en pixels CSS **relatifs à l'écran principal** (repère
/// des positions enregistrées).
#[derive(Debug, Clone, Copy, serde::Deserialize)]
pub struct WidgetRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Emplacements des widgets, donnés par la fenêtre overlay. `None` : pas encore connus, la
/// fenêtre couvre tous les écrans.
static COVER: Mutex<Option<Vec<WidgetRect>>> = Mutex::new(None);

fn set_cover(rects: Option<Vec<WidgetRect>>) {
    *COVER.lock().unwrap_or_else(|e| e.into_inner()) = rects;
}

/// Un écran : position et taille physiques, échelle Windows.
#[derive(Debug, Clone, Copy)]
struct Screen {
    pos: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    scale: f64,
}

/// Écrans à couvrir pour ces widgets. Tous les écrans quand le doute est permis : widgets
/// inconnus, aucun sur un écran connu, ou échelles Windows différentes (la fenêtre prend
/// l'échelle de l'écran où elle se trouve : la déplacer changerait la taille des widgets).
/// Sans widget, l'écran principal suffit.
fn screens_to_cover(all: &[Screen], widgets: Option<&[WidgetRect]>) -> Vec<Screen> {
    let everything = || all.to_vec();
    let Some(widgets) = widgets else { return everything() };
    let Some(scale) = all.first().map(|s| s.scale.max(0.1)) else { return everything() };
    if all.iter().any(|s| (s.scale - scale).abs() > 0.001) {
        return everything();
    }
    let kept: Vec<Screen> = if widgets.is_empty() {
        // Sous Windows, l'écran principal est celui qui commence en (0, 0).
        all.iter().filter(|s| s.pos.x == 0 && s.pos.y == 0).copied().collect()
    } else {
        all.iter()
            .filter(|s| {
                let (left, top) = (s.pos.x as f64 / scale, s.pos.y as f64 / scale);
                let (right, bottom) = (left + s.size.width as f64 / scale, top + s.size.height as f64 / scale);
                widgets.iter().any(|w| w.x < right && w.x + w.w > left && w.y < bottom && w.y + w.h > top)
            })
            .copied()
            .collect()
    };
    if kept.is_empty() { everything() } else { kept }
}

/// Rectangle que la fenêtre overlay doit occuper maintenant, en pixels physiques : tous les
/// moniteurs en mode Édition, sinon ceux qui portent un widget.
///
/// Sous Windows, le moniteur principal est toujours à `(0,0)` : un écran placé à sa
/// gauche ou au-dessus a donc des coordonnées **négatives**, et l'origine renvoyée
/// ici peut l'être aussi. C'est cette origine que `get_overlay_origin` traduit pour
/// le front, afin que les positions déjà enregistrées (relatives à l'écran
/// principal) restent valables.
///
/// `None` si aucun moniteur n'est énumérable → l'appelant laisse alors la fenêtre
/// où le système l'a mise plutôt que de la placer n'importe où.
fn window_bounds(
    win: &tauri::WebviewWindow,
) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
    let all: Vec<Screen> = win
        .available_monitors()
        .ok()?
        .iter()
        .map(|m| Screen { pos: *m.position(), size: *m.size(), scale: m.scale_factor() })
        .collect();
    let widgets = if EDIT_MODE.load(Ordering::SeqCst) {
        None
    } else {
        COVER.lock().unwrap_or_else(|e| e.into_inner()).clone()
    };
    bounds_of(screens_to_cover(&all, widgets.as_deref()).iter().map(|s| (s.pos, s.size)))
}

/// Place la fenêtre sur `window_bounds`. Vrai si elle a bougé ou changé de taille.
fn apply_bounds(win: &tauri::WebviewWindow) -> bool {
    let Some((pos, size)) = window_bounds(win) else { return false };
    if win.outer_position().is_ok_and(|p| p == pos) && win.outer_size().is_ok_and(|s| s == size) {
        return false;
    }
    let _ = win.set_position(pos);
    let _ = win.set_size(size);
    // Redimensionner réarme la capture souris côté Windows : click-through en dernier.
    let _ = win.set_ignore_cursor_events(!EDIT_MODE.load(Ordering::SeqCst));
    true
}

/// Rectangle englobant des écrans (position, taille) ; `None` sans écran.
fn bounds_of(
    monitors: impl Iterator<Item = (PhysicalPosition<i32>, PhysicalSize<u32>)>,
) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
    let (mut min_x, mut min_y) = (i32::MAX, i32::MAX);
    let (mut max_x, mut max_y) = (i32::MIN, i32::MIN);
    for (p, s) in monitors {
        min_x = min_x.min(p.x);
        min_y = min_y.min(p.y);
        max_x = max_x.max(p.x + s.width as i32);
        max_y = max_y.max(p.y + s.height as i32);
    }
    if min_x > max_x || min_y > max_y {
        return None; // liste vide
    }
    Some((
        PhysicalPosition::new(min_x, min_y),
        PhysicalSize::new((max_x - min_x) as u32, (max_y - min_y) as u32),
    ))
}

/// État courant du mode Édition. La fenêtre overlay le **relit au boot**
/// (`get_overlay_edit_mode`) : l'event `overlay-edit-mode` émis pendant sa
/// création serait sinon perdu (webview pas encore abonné) → le premier
/// passage en édition n'était jamais appliqué.
static EDIT_MODE: AtomicBool = AtomicBool::new(false);

/// Ouvre (ou ré-affiche) la fenêtre overlay, dimensionnée sur le moniteur principal.
#[tauri::command]
pub async fn open_overlay_window(app: AppHandle) -> Result<(), AppError> {
    // Déjà ouverte → on la remet au premier plan en **click-through** (mode normal).
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        raise_topmost(&win);
        let _ = win.set_ignore_cursor_events(true);
        return Ok(());
    }

    // IMPORTANT : on construit la fenêtre **visible** (pas `.visible(false)` + `.show()`).
    // Sur Windows, construire la fenêtre cachée puis appeler `.show()` depuis un thread
    // de commande ne met PAS WS_VISIBLE → la fenêtre existe mais reste invisible.
    let win = WebviewWindowBuilder::new(
        &app,
        OVERLAY_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title("LMU Overlay")
    .initialization_script(TRANSPARENT_BACKGROUND_JS)
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .focused(false)
    .build()
    .map_err(|e| AppError::Internal(format!("création fenêtre overlay : {e}")))?;
    crate::mic_permission::allow_app_microphone(&win);

    // Couvre TOUS les écrans (taille + position physiques) tant que la page n'a pas dit où
    // sont ses widgets. Se limiter au moniteur principal enfermait les widgets dessus : on
    // ne pouvait pas en déposer un sur un second écran, cas courant en simracing.
    set_cover(None);
    if let Some((pos, size)) = window_bounds(&win) {
        let _ = win.set_position(pos);
        let _ = win.set_size(size);
    }

    let _ = win.set_always_on_top(true);
    let _ = win.show();
    // Click-through en DERNIER (après show/resize) : sinon Windows peut réarmer la
    // capture souris au moment de l'affichage et la fenêtre fige tout l'écran.
    let _ = win.set_ignore_cursor_events(true);
    Ok(())
}

/// Ferme la fenêtre overlay (libère le webview et son abonnement live-data).
#[tauri::command]
pub async fn close_overlay_window(app: AppHandle) -> Result<(), AppError> {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        let _ = win.close();
    }
    // Fermer la fenêtre sort de facto du mode Édition : on synchronise l'état
    // et l'UI (bouton de la page principale).
    if EDIT_MODE.swap(false, Ordering::SeqCst) {
        let _ = app.emit("overlay-edit-mode", false);
    }
    Ok(())
}

/// Bascule le mode Édition : réactive la souris (drag) ou rétablit le click-through.
/// Émet `overlay-edit-mode` (bool) à toutes les fenêtres pour piloter l'UI.
#[tauri::command]
pub async fn set_overlay_edit_mode(app: AppHandle, editing: bool) -> Result<(), AppError> {
    EDIT_MODE.store(editing, Ordering::SeqCst);
    if !editing {
        // Widgets peut-être déplacés : la page redonne leurs emplacements (`set_overlay_cover`).
        set_cover(None);
    }
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        // Édition : tous les écrans, pour y déposer un widget. La page relit l'origine en
        // recevant l'événement ci-dessous.
        apply_bounds(&win);
        // editing → la fenêtre capte la souris ; sinon → click-through.
        let _ = win.set_ignore_cursor_events(!editing);
        let _ = win.set_always_on_top(true);
        if editing {
            let _ = win.set_focus();
        }
    }
    let _ = app.emit("overlay-edit-mode", editing);
    Ok(())
}

/// Force l'état click-through de la fenêtre overlay. Rappelé par le front au
/// montage (webview prêt) pour garantir le click-through même si l'application
/// initiale au moment du `build` n'a pas pris.
#[tauri::command]
pub async fn set_overlay_clickthrough(app: AppHandle, enable: bool) -> Result<(), AppError> {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        let _ = win.set_ignore_cursor_events(enable);
        let _ = win.set_always_on_top(true);
    }
    Ok(())
}

/// Indique si la fenêtre overlay est actuellement ouverte.
#[tauri::command]
pub async fn is_overlay_open(app: AppHandle) -> Result<bool, AppError> {
    Ok(app.get_webview_window(OVERLAY_LABEL).is_some())
}

/// État courant du mode Édition — interrogé par la fenêtre overlay à son
/// montage pour rattraper un `overlay-edit-mode` émis avant son abonnement.
#[tauri::command]
pub async fn get_overlay_edit_mode() -> Result<bool, AppError> {
    Ok(EDIT_MODE.load(Ordering::SeqCst))
}

/// Rectangle de l'écran **principal** dans la fenêtre overlay, en pixels **CSS**.
#[derive(serde::Serialize)]
pub struct OverlayOrigin {
    pub x: f64,
    pub y: f64,
    /// Taille de l'écran principal — sert à centrer ce qui doit l'être sur LUI
    /// (le message du mode Édition) et non au milieu du bureau virtuel.
    /// `0` si l'écran principal n'est pas identifiable → le front retombe sur
    /// un centrage relatif à la fenêtre.
    pub w: f64,
    pub h: f64,
    /// Chaque écran, dans le repère de la fenêtre (px CSS). Sert à peindre le
    /// voile du mode Édition **écran par écran** : un seul voile plein cadre
    /// n'est plus peint en entier au-delà d'environ 8192 px de large (limite de
    /// texture du compositeur) — mesuré sur un bureau de 10240 px.
    pub screens: Vec<OverlayScreen>,
}

/// Un écran dans le repère de la fenêtre overlay (px CSS).
#[derive(serde::Serialize)]
pub struct OverlayScreen {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// **Numéro Windows** de l'écran, celui des Paramètres d'affichage (bouton
    /// « Identifier »). Extrait du nom système `\\.\DISPLAYn`.
    ///
    /// Surtout pas un index calculé de notre côté : les numéros Windows ne sont
    /// ni contigus ni ordonnés par position (un écran déconnecté garde le sien —
    /// relevé sur un poste : écrans 1, 3 et 4 connectés, le 2 absent). Numéroter
    /// nous-mêmes afficherait donc un numéro que l'utilisateur ne reconnaîtrait
    /// pas. `None` si le nom n'a pas la forme attendue → le front n'affiche alors
    /// aucun numéro plutôt qu'un numéro faux.
    pub number: Option<u32>,
}

/// Numéro Windows depuis un nom de moniteur (`\\.\DISPLAY3` → `3`).
fn display_number(name: Option<String>) -> Option<u32> {
    let n = name?;
    let digits: String = n.chars().skip_while(|c| !c.is_ascii_digit()).collect();
    digits.parse().ok()
}

/// Décalage à appliquer aux positions enregistrées des widgets.
///
/// La fenêtre peut couvrir d'autres écrans que le principal : son coin haut-gauche n'est
/// alors plus le sien : un écran à gauche du principal décale l'origine
/// vers les x négatifs. Les positions des widgets restant enregistrées **relatives à
/// l'écran principal** (aucune migration de config, les dispositions existantes ne
/// bougent pas), le front décale simplement tout le calque de widgets de cette
/// valeur. Un widget déposé sur l'écran de gauche a donc un x négatif, ce qui est
/// exactement ce qu'on veut.
///
/// Renvoie `(0,0)` si la fenêtre n'est pas ouverte ou si les moniteurs ne sont pas
/// énumérables : on retombe alors sur l'ancien comportement, sans rien casser.
#[tauri::command]
pub async fn get_overlay_origin(app: AppHandle) -> Result<OverlayOrigin, AppError> {
    let zero = OverlayOrigin { x: 0.0, y: 0.0, w: 0.0, h: 0.0, screens: Vec::new() };
    let Some(win) = app.get_webview_window(OVERLAY_LABEL) else {
        return Ok(zero);
    };
    let Some((pos, _)) = window_bounds(&win) else {
        return Ok(zero);
    };
    // Les moniteurs sont en pixels physiques, le front raisonne en pixels CSS.
    let scale = win.scale_factor().unwrap_or(1.0).max(0.1);
    let (w, h) = match win.primary_monitor() {
        Ok(Some(m)) => {
            let s = *m.size();
            (s.width as f64 / scale, s.height as f64 / scale)
        }
        _ => (0.0, 0.0),
    };
    let screens = win
        .available_monitors()
        .map(|ms| {
            ms.iter()
                .map(|m| {
                    let (mp, ms_) = (m.position(), m.size());
                    OverlayScreen {
                        x: (mp.x - pos.x) as f64 / scale,
                        y: (mp.y - pos.y) as f64 / scale,
                        w: ms_.width as f64 / scale,
                        h: ms_.height as f64 / scale,
                        number: display_number(m.name().cloned()),
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(OverlayOrigin {
        x: -(pos.x as f64) / scale,
        y: -(pos.y as f64) / scale,
        w,
        h,
        screens,
    })
}

/// Recalcule taille et position de la fenêtre overlay sur le bureau virtuel courant.
///
/// Appelée quand la disposition des écrans change pendant que l'app tourne. Sans
/// ça la fenêtre garde les dimensions de son ouverture : les widgets — dont le
/// bouton de sortie du mode Édition — peuvent alors tomber hors de tout écran,
/// et comme le mode Édition capture la souris, on se retrouve coincé.
#[tauri::command]
pub async fn refresh_overlay_bounds(app: AppHandle) -> Result<(), AppError> {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        apply_bounds(&win);
        // Redimensionner réarme la capture souris côté Windows (même raison que
        // le click-through appliqué en dernier à l'ouverture). Sans ce rappel,
        // un recalage en plein mode Édition rendait la fenêtre click-through :
        // les clics traversaient et plus aucun widget n'était déplaçable.
        let editing = EDIT_MODE.load(Ordering::SeqCst);
        let _ = win.set_ignore_cursor_events(!editing);
        let _ = win.set_always_on_top(true);
    }
    Ok(())
}

/// Emplacements de tous les widgets activés, masqués compris : hors du mode Édition, la
/// fenêtre se limite aux écrans concernés. Renvoie `true` si elle a bougé (la page relit
/// alors son origine).
#[tauri::command]
pub async fn set_overlay_cover(app: AppHandle, widgets: Vec<WidgetRect>) -> Result<bool, AppError> {
    set_cover(Some(widgets));
    Ok(app.get_webview_window(OVERLAY_LABEL).is_some_and(|win| apply_bounds(&win)))
}

/// Écrans actifs en pixels CSS, **relatifs à l'écran principal** — donc dans le
/// même repère que les positions enregistrées des widgets, directement comparable.
///
/// Sert à la page Overlays pour indiquer sur quel écran se trouve chaque overlay
/// actif. Volontairement indépendant de la fenêtre overlay : n'importe quelle
/// fenêtre sait énumérer les moniteurs, et l'information doit s'afficher même
/// overlay fermé.
#[tauri::command]
pub async fn get_overlay_screens(app: AppHandle) -> Result<Vec<OverlayScreen>, AppError> {
    let Some(win) = app
        .get_webview_window(OVERLAY_LABEL)
        .or_else(|| app.get_webview_window("main"))
    else {
        return Ok(Vec::new());
    };
    let scale = win.scale_factor().unwrap_or(1.0).max(0.1);
    Ok(win
        .available_monitors()
        .map(|ms| {
            ms.iter()
                .map(|m| {
                    // L'écran principal est à (0,0) en coordonnées physiques :
                    // diviser par l'échelle suffit à passer en px CSS.
                    let (mp, sz) = (m.position(), m.size());
                    OverlayScreen {
                        x: mp.x as f64 / scale,
                        y: mp.y as f64 / scale,
                        w: sz.width as f64 / scale,
                        h: sz.height as f64 / scale,
                        number: display_number(m.name().cloned()),
                    }
                })
                .collect()
        })
        .unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn screens(list: &[(i32, i32, u32, u32)]) -> Option<(i32, i32, u32, u32)> {
        bounds_of(list.iter().map(|&(x, y, w, h)| (PhysicalPosition::new(x, y), PhysicalSize::new(w, h))))
            .map(|(p, s)| (p.x, p.y, s.width, s.height))
    }

    #[test]
    fn window_covers_every_screen() {
        assert_eq!(screens(&[(0, 0, 1920, 1080)]), Some((0, 0, 1920, 1080)));
        // Écran à gauche et plus haut que le principal : origine négative.
        assert_eq!(screens(&[(0, 0, 2560, 1440), (-1920, -200, 1920, 1080)]), Some((-1920, -200, 4480, 1640)));
        assert_eq!(screens(&[(0, 0, 1920, 1080), (1920, 0, 1920, 1080), (3840, 0, 1920, 1080)]), Some((0, 0, 5760, 1080)));
        assert_eq!(screens(&[]), None, "aucun écran listé : la fenêtre reste où elle est");
    }

    /// Écrans gardés pour ces widgets (x, y, w, h), par leur coin haut-gauche.
    fn covered(all: &[(i32, i32, u32, u32, f64)], widgets: Option<&[(f64, f64, f64, f64)]>) -> Vec<(i32, i32)> {
        let all: Vec<Screen> = all
            .iter()
            .map(|&(x, y, w, h, scale)| Screen { pos: PhysicalPosition::new(x, y), size: PhysicalSize::new(w, h), scale })
            .collect();
        let widgets: Option<Vec<WidgetRect>> =
            widgets.map(|l| l.iter().map(|&(x, y, w, h)| WidgetRect { x, y, w, h }).collect());
        screens_to_cover(&all, widgets.as_deref()).iter().map(|s| (s.pos.x, s.pos.y)).collect()
    }

    #[test]
    fn window_keeps_only_the_screens_with_widgets() {
        // Trois écrans côte à côte et un quatrième au-dessus.
        let four = [(0, 0, 2560, 1440, 1.0), (2560, 0, 2560, 1440, 1.0), (-2560, 0, 2560, 1440, 1.0), (318, -1080, 1920, 1080, 1.0)];
        let all = vec![(0, 0), (2560, 0), (-2560, 0), (318, -1080)];
        assert_eq!(covered(&four, None), all, "widgets pas encore connus : tout");
        assert_eq!(covered(&four, Some(&[(-398.0, 811.0, 380.0, 200.0)])), vec![(-2560, 0)]);
        assert_eq!(covered(&four, Some(&[(-100.0, 0.0, 300.0, 100.0)])), vec![(0, 0), (-2560, 0)], "à cheval : les deux");
        assert_eq!(covered(&four, Some(&[(400.0, -900.0, 200.0, 100.0), (3000.0, 50.0, 10.0, 10.0)])), vec![(2560, 0), (318, -1080)]);
        assert_eq!(covered(&four, Some(&[(-380.0, 0.0, 380.0, 100.0)])), vec![(-2560, 0)], "collé au bord : pas l'écran voisin");
        assert_eq!(covered(&four, Some(&[])), vec![(0, 0)], "aucun widget : l'écran principal");
        assert_eq!(covered(&four, Some(&[(9000.0, 0.0, 100.0, 100.0)])), all, "hors de tout écran : tout");
        assert_eq!(covered(&[], Some(&[])), vec![]);
        // Échelle de 150 % partout : positions en px CSS.
        let scaled = [(0, 0, 2560, 1440, 1.5), (2560, 0, 2560, 1440, 1.5)];
        assert_eq!(covered(&scaled, Some(&[(1720.0, 0.0, 100.0, 100.0)])), vec![(2560, 0)]);
        // Échelles différentes : la fenêtre ne bouge pas.
        let mixed = [(0, 0, 2560, 1440, 1.5), (2560, 0, 1920, 1080, 1.0)];
        assert_eq!(covered(&mixed, Some(&[(10.0, 10.0, 100.0, 100.0)])).len(), 2);
    }

    #[test]
    fn display_number_is_the_windows_one() {
        let n = |s: &str| display_number(Some(s.to_string()));
        assert_eq!(n(r"\\.\DISPLAY3"), Some(3));
        assert_eq!(n(r"\\.\DISPLAY12"), Some(12));
        assert_eq!(n("Écran"), None);
        assert_eq!(n("DISPLAY1 (2)"), None, "nom inattendu : aucun numéro plutôt qu'un faux");
        assert_eq!(display_number(None), None);
    }
}
