//! Knowledge Hub for the Mac (PLAN.md §7): the live web app in a window, plus what a web page on the Mac can't do:
//! quick capture from any app with a global shortcut, a menu bar icon, and links that open in the default browser.
//!
//! The main window loads the live site (https://minervault-hub.pages.dev/; `npm run mac` loads the dev
//! server instead, and `KP_URL` overrides both), so every deploy reaches the app without a new build. Only the main
//! window holds the vault and syncs; the capture window (the same site with `?capture=mac`, which renders only the
//! capture form) sends what's typed to it as an event. The page side of all this is `src/lib/native.ts`. The floating
//! scratch note (`scratch`, `?scratch=mac`, PLAN.md §28) edits one note the same way, through the main window.
//!
//! The launcher is there whether or not the app's window is (PLAN.md §52, `stay.rs`): the app starts with the Mac with
//! no window, and closing or quitting the window leaves it running, without a Dock icon. The main window is then only
//! hidden: its page answers the launcher.

mod apps;
mod stay;

use std::{collections::{BTreeMap, BTreeSet}, fs, path::PathBuf, process::Command, sync::Mutex, thread, time::Duration};

use serde::{Deserialize, Serialize};
use tauri::{
  menu::{Menu, MenuBuilder, MenuEvent, MenuItem, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
  tray::TrayIconBuilder,
  webview::{DownloadEvent, NewWindowResponse, PageLoadEvent},
  AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;
use url::Url;

const LIVE: &str = "https://minervault-hub.pages.dev/";
const DEV: &str = "http://localhost:5173/";
const DEFAULT_SHORTCUT: &str = "Control+Alt+Space";
/// The floating scratch note's shortcut (PLAN.md §28).
const DEFAULT_SCRATCH: &str = "Control+Alt+N";

/// Where the app is: the live site in a release build, the dev server under `npm run mac`, or `KP_URL`.
fn base_url() -> Url {
  let s = std::env::var("KP_URL").unwrap_or_else(|_| (if cfg!(debug_assertions) { DEV } else { LIVE }).into());
  Url::parse(&s).expect("KP_URL must be a URL")
}

/// The floating scratch note (PLAN.md §28).
fn scratch_url() -> Url {
  let mut u = base_url();
  u.set_query(Some("scratch=mac"));
  u
}

/// The launcher window (PLAN.md §26; it began as quick capture, hence the label and `capture=mac`). `panel=1`: the
/// page draws a floating box in a see-through window (older pages ignore it and fill the window).
fn capture_url() -> Url {
  let mut u = base_url();
  u.set_query(Some("capture=mac&panel=1"));
  u
}

// ── prefs (this Mac only; the web app's settings sync, these don't) ──────────

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", default)]
struct Prefs {
  shortcut: String,
  /// take the link from the front Safari or Chrome tab (macOS asks for Automation permission the first time)
  browser_link: bool,
  /// opens and hides the floating scratch note (PLAN.md §28; a prefs file from before it gets the default)
  scratch_shortcut: String,
  /// the launcher is always there (PLAN.md §52): started with the Mac, and still running after ⌘Q. Off: the app starts
  /// when I open it and ⌘Q ends it
  always: bool,
}

impl Default for Prefs {
  fn default() -> Self { Prefs { shortcut: DEFAULT_SHORTCUT.into(), browser_link: false, scratch_shortcut: DEFAULT_SCRATCH.into(), always: true } }
}

fn prefs_path(app: &AppHandle) -> Option<PathBuf> { app.path().app_config_dir().ok().map(|d| d.join("prefs.json")) }

fn load_prefs(app: &AppHandle) -> Prefs {
  prefs_path(app).and_then(|p| fs::read_to_string(p).ok()).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn save_prefs(app: &AppHandle, p: &Prefs) {
  if let Some(path) = prefs_path(app) {
    if let Some(dir) = path.parent() { let _ = fs::create_dir_all(dir); }
    let _ = fs::write(path, serde_json::to_string_pretty(p).unwrap_or_default());
  }
}

// ── state ────────────────────────────────────────────────────────────────────

/// What the capture window opens with: the clipboard, and the front browser tab when that's on.
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct CaptureOpen {
  /// counts the openings: the page applies each one once (React runs effects twice in development)
  seq: u64,
  clip: Option<String>,
  page_url: Option<String>,
  page_title: Option<String>,
  /// what a `knowledgehub://` link asked the launcher for (PLAN.md §26)
  intent: Option<Intent>,
}

/// `knowledgehub://<kind>?<params>`: search, capture, note, journal, shop (open is handled by the main window).
#[derive(Serialize, Clone, Default)]
struct Intent { kind: String, params: BTreeMap<String, String> }

struct Shell {
  prefs: Mutex<Prefs>,
  tray_menu: Menu<Wry>,
  capture_item: MenuItem<Wry>,
  scratch_item: MenuItem<Wry>,
  cards_item: MenuItem<Wry>,
  fast_item: MenuItem<Wry>,
  fast_shown: Mutex<bool>,
  /// which of the app's own windows had the focus when the capture window opened (none: another app was in front)
  was_front: Mutex<Option<&'static str>>,
  /// the same for the scratch note
  scratch_was_active: Mutex<bool>,
  /// the app that was in front when the launcher or the scratch note opened
  before: Mutex<Option<i32>>,
  /// the main window is open as I see it (behind other windows, minimized or hidden with ⌘H too), not put away
  main_out: Mutex<bool>,
  /// the main window is see-through while the launcher is open over an app hidden with ⌘H (`tuck`)
  tucked: Mutex<bool>,
  /// the Dock icon is waiting to go (`settle_dock`)
  settling: Mutex<bool>,
  /// windows whose page has begun to arrive (`keep_loading`)
  arrived: Mutex<BTreeSet<String>>,
  pending: Mutex<Option<CaptureOpen>>,
  /// a `knowledgehub://open` link's params, until the main window takes them
  open_pending: Mutex<Option<BTreeMap<String, String>>>,
  seq: Mutex<u64>,
  quitting: Mutex<bool>,
}

// ── windows ──────────────────────────────────────────────────────────────────

fn open_outside(app: &AppHandle, url: &Url) {
  if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
    let _ = app.opener().open_url(url.as_str(), None::<&str>);
  }
}

/// A download (a backup, an EPUB, a saved copy) goes to ~/Downloads under its own name, never over another file.
fn download_to(app: &AppHandle, suggested: &std::path::Path) -> Option<PathBuf> {
  let dir = app.path().download_dir().ok()?;
  let name = suggested.file_name()?.to_string_lossy().to_string();
  let (stem, ext) = match name.rfind('.') { Some(i) if i > 0 => (name[..i].to_string(), name[i..].to_string()), _ => (name.clone(), String::new()) };
  let mut path = dir.join(&name);
  let mut n = 2;
  while path.exists() { path = dir.join(format!("{stem} {n}{ext}")); n += 1; }
  Some(path)
}

fn web_window<'a>(app: &'a AppHandle, label: &str, url: Url) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
  let h = app.clone();
  let base = base_url();
  let h2 = app.clone();
  let h3 = app.clone();
  WebviewWindowBuilder::new(app, label, WebviewUrl::External(url))
    .on_page_load(move |w, p| {
      if matches!(p.event(), PageLoadEvent::Started) { h3.state::<Shell>().arrived.lock().unwrap().insert(w.label().to_string()); }
    })
    // target="_blank" and window.open: other sites open in the default browser; the app's own pages in the main window
    .on_new_window(move |url, _| {
      if is_app_page(&url, &base) {
        if let Some(w) = h.get_webview_window("main") { let _ = w.navigate(url); show_main(&h); }
      } else {
        open_outside(&h, &url);
      }
      NewWindowResponse::Deny
    })
    .on_download(move |_, ev| {
      if let DownloadEvent::Requested { destination, .. } = ev {
        if let Some(p) = download_to(&h2, destination) { *destination = p; }
      }
      true
    })
}

/// Started with the Mac, the app can be ahead of the network, and a page that didn't load stays blank: ask again until
/// each window has one.
fn keep_loading(app: &AppHandle) {
  let h = app.clone();
  thread::spawn(move || {
    for wait in [5, 10, 20].into_iter().chain(std::iter::repeat(30)) {
      thread::sleep(Duration::from_secs(wait));
      let arrived = h.state::<Shell>().arrived.lock().unwrap().clone();
      let missing: Vec<_> = [("main", base_url()), ("capture", capture_url())].into_iter().filter(|(l, _)| !arrived.contains(*l)).collect();
      if missing.is_empty() { return; }
      for (label, url) in missing { if let Some(w) = h.get_webview_window(label) { let _ = w.navigate(url); } }
    }
  });
}

/// `visible` false: started in the background, the page loads and answers the launcher with the window put away.
fn build_main(app: &AppHandle, visible: bool) -> tauri::Result<WebviewWindow> {
  let b = web_window(app, "main", base_url())
    .title("Knowledge Hub")
    .visible(visible)
    .inner_size(1240.0, 860.0)
    .min_inner_size(380.0, 480.0)
    // files dropped on the window go to the page (pictures into a note, PLAN.md §44): Tauri's own handler would take
    // them and the page would never see the drop
    .disable_drag_drop_handler();
  // Bear's window (PLAN.md §33): no title bar, the page reaches the top and the traffic lights sit over the sidebar.
  // The flag tells the page (main.tsx: html.mac-overlay), so a build without this keeps the page as it was.
  #[cfg(target_os = "macos")]
  let b = b
    .title_bar_style(tauri::TitleBarStyle::Overlay)
    .hidden_title(true)
    .traffic_light_position(tauri::LogicalPosition::new(18.0, 20.0))
    .initialization_script("window.__kpOverlay = true;");
  b.build()
}

/// The launcher's size: the page's box is inside it, with room for its shadow; the rest of the window is see-through.
/// Wide enough for the preview pane beside the rows (PLAN.md §28); without it the page draws a narrower box.
const LAUNCHER_W: f64 = 980.0;
const LAUNCHER_H: f64 = 560.0;

fn build_capture(app: &AppHandle) -> tauri::Result<WebviewWindow> {
  web_window(app, "capture", capture_url())
    .title("Knowledge Hub")
    .inner_size(LAUNCHER_W, LAUNCHER_H)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .resizable(false)
    .minimizable(false)
    .maximizable(false)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .skip_taskbar(true)
    .visible(false)
    .center()
    .build()
}

/// The floating scratch note: a small window over everything, on every Space, where it was left (window-state).
fn build_scratch(app: &AppHandle) -> tauri::Result<WebviewWindow> {
  web_window(app, "scratch", scratch_url())
    .title("Scratchpad")
    .inner_size(380.0, 460.0)
    .min_inner_size(260.0, 200.0)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .skip_taskbar(true)
    .minimizable(false)
    .maximizable(false)
    .visible(false)
    .build()
}

fn show_scratch(app: &AppHandle) {
  let st = app.state::<Shell>();
  let app_front = ["main", "capture"].iter().any(|l| app.get_webview_window(l).map(|w| w.is_focused().unwrap_or(false)).unwrap_or(false));
  *st.scratch_was_active.lock().unwrap() = app_front;
  if let Some(pid) = stay::front_pid() { *st.before.lock().unwrap() = Some(pid); }
  let w = match app.get_webview_window("scratch") { Some(w) => w, None => match build_scratch(app) { Ok(w) => w, Err(_) => return } };
  let _ = w.show();
  let _ = w.set_focus();
  let _ = w.emit("kp:scratch-shown", ());
}

/// Hide it and give the focus back (as the launcher does); the main window sends what was written.
fn hide_scratch(app: &AppHandle) {
  if let Some(w) = app.get_webview_window("scratch") { let _ = w.hide(); }
  if let Some(m) = app.get_webview_window("main") { let _ = m.emit("kp:scratch-hidden", ()); }
  let was_active = *app.state::<Shell>().scratch_was_active.lock().unwrap();
  if !was_active { give_back(app); }
}

fn is_out(app: &AppHandle, label: &str) -> bool { app.get_webview_window(label).is_some_and(|w| w.is_visible().unwrap_or(false)) }

/// ⌘H hid the app, and any of its windows taking the focus brings them all back: the main window stays unseen while
/// the launcher is open, and `untuck` hides the app again.
fn tuck(app: &AppHandle) {
  let st = app.state::<Shell>();
  if !stay::is_hidden() || !*st.main_out.lock().unwrap() { return; }
  if let Some(w) = app.get_webview_window("main") { *st.tucked.lock().unwrap() = true; stay::see_through(&w, true); }
}

/// `hide`: the launcher closed, so the app is hidden again before its window can be seen; else the window comes back.
fn untuck(app: &AppHandle, hide: bool) -> bool {
  if !std::mem::take(&mut *app.state::<Shell>().tucked.lock().unwrap()) { return false; }
  let h = app.clone();
  let seen = move || if let Some(w) = h.get_webview_window("main") { stay::see_through(&w, false) };
  if !hide { seen(); return true; }
  #[cfg(target_os = "macos")]
  let _ = app.hide();
  let h = app.clone();
  thread::spawn(move || {
    thread::sleep(Duration::from_millis(250));
    let h2 = h.clone();
    // opened again meanwhile: that opening's own closing does it
    let _ = h.run_on_main_thread(move || if !*h2.state::<Shell>().tucked.lock().unwrap() { seen() });
  });
  true
}

/// The focus back to the app that was in front. Hiding this app does that, but takes its other windows along (and the
/// next opening would bring them all back): with one of them out, the app from before is brought forward instead.
fn give_back(app: &AppHandle) {
  if untuck(app, true) { return; }
  if is_out(app, "main") || is_out(app, "scratch") {
    let before = *app.state::<Shell>().before.lock().unwrap();
    if let Some(pid) = before { stay::activate(pid); }
  } else {
    #[cfg(target_os = "macos")]
    let _ = app.hide();
  }
}

/// The shortcut again hides it when it's in front.
fn toggle_scratch(app: &AppHandle) {
  if let Some(w) = app.get_webview_window("scratch") {
    if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) { hide_scratch(app); return; }
  }
  show_scratch(app);
}

fn show_main(app: &AppHandle) {
  if stay::needs_step_back() {
    #[cfg(target_os = "macos")]
    let _ = app.hide();
    let h = app.clone();
    thread::spawn(move || {
      thread::sleep(Duration::from_millis(120));
      let h2 = h.clone();
      let _ = h.run_on_main_thread(move || raise_main(&h2));
    });
  } else { raise_main(app); }
}

fn raise_main(app: &AppHandle) {
  let w = match app.get_webview_window("main") { Some(w) => w, None => match build_main(app, true) { Ok(w) => w, Err(_) => return } };
  let was_hidden = !w.is_visible().unwrap_or(true);
  untuck(app, false);
  *app.state::<Shell>().main_out.lock().unwrap() = true;
  stay::dock(app, true);
  let _ = w.unminimize();
  let _ = w.show();
  let _ = w.set_focus();
  if was_hidden { let _ = w.emit("kp:shown", ()); }
}

/// ⌘W and the close button (and ⌘Q, `leave`) hide the main window: the launcher and the menu bar icon stay, the Dock
/// icon goes, and the page's "on leaving" upload runs (a hidden WKWebView doesn't always say it's hidden, so the page
/// is told).
fn hide_main(app: &AppHandle) {
  let Some(w) = app.get_webview_window("main") else { return };
  if w.is_fullscreen().unwrap_or(false) {
    // hidden in full screen it would leave an empty black Space: out of it first, which macOS animates
    let _ = w.set_fullscreen(false);
    let h = app.clone();
    thread::spawn(move || {
      thread::sleep(Duration::from_millis(1200));
      let h2 = h.clone();
      let _ = h.run_on_main_thread(move || put_away(&h2, &w));
    });
    return;
  }
  put_away(app, &w);
}

fn put_away(app: &AppHandle, w: &WebviewWindow) {
  let _ = w.hide();
  let _ = w.emit("kp:hidden", ());
  *app.state::<Shell>().main_out.lock().unwrap() = false;
  // with no window left, the focus goes to the next app
  #[cfg(target_os = "macos")]
  if !["capture", "scratch", "kindle"].iter().any(|l| is_out(app, l)) { let _ = app.hide(); }
  settle_dock(app);
}

/// No window left: no Dock icon either, unless the app isn't meant to stay on its own (`Prefs::always`). Only once
/// another app is in front: taking the icon from the active app takes the windows it has off the screen for good, the
/// launcher too (it had the focus and couldn't be seen).
fn settle_dock(app: &AppHandle) {
  if std::mem::replace(&mut *app.state::<Shell>().settling.lock().unwrap(), true) { return; }
  let h = app.clone();
  thread::spawn(move || loop {
    thread::sleep(Duration::from_millis(400));
    let (h2, (tx, rx)) = (h.clone(), std::sync::mpsc::channel());
    let sent = h.run_on_main_thread(move || {
      let st = h2.state::<Shell>();
      let (always, main_out) = (st.prefs.lock().unwrap().always, *st.main_out.lock().unwrap());
      let wanted = always && !main_out && !is_out(&h2, "kindle");
      if wanted && stay::is_active() { let _ = tx.send(false); return; }
      if wanted { stay::dock(&h2, false); }
      *st.settling.lock().unwrap() = false;
      let _ = tx.send(true);
    });
    if sent.is_err() || rx.recv().unwrap_or(true) { return; }
  });
}

/// ⌘Q, and Quit in the Dock: the app's windows go, the launcher stays. False when it isn't meant to stay.
fn leave(app: &AppHandle) -> bool {
  if !app.state::<Shell>().prefs.lock().unwrap().always { return false; }
  if let Some(w) = app.get_webview_window("kindle") { let _ = w.destroy(); }
  if is_out(app, "capture") { close_capture(app); }
  let main_out = *app.state::<Shell>().main_out.lock().unwrap();
  if main_out { hide_main(app); }
  true
}

fn emit_menu(app: &AppHandle, id: &str, show: bool) {
  if show { show_main(app); }
  if let Some(w) = app.get_webview_window("main") { let _ = w.emit("kp:menu", id); }
}

// ── quick capture ───────────────────────────────────────────────────────────

/// The name of the app in front (`lsappinfo`, no permission needed).
fn front_app() -> Option<String> {
  let asn = Command::new("/usr/bin/lsappinfo").arg("front").output().ok()?;
  let asn = String::from_utf8_lossy(&asn.stdout).trim().to_string();
  let info = Command::new("/usr/bin/lsappinfo").args(["info", "-only", "name", &asn]).output().ok()?;
  let s = String::from_utf8_lossy(&info.stdout).to_string();
  // "LSDisplayName"="Google Chrome"
  s.split("=\"").nth(1).map(|v| v.trim_end().trim_end_matches('"').to_string())
}

/// The front tab's link and title in Safari or a Chromium browser (AppleScript; macOS asks the first time).
fn front_tab(app_name: &str) -> Option<(String, String)> {
  let script = match app_name {
    "Safari" | "Safari Technology Preview" => format!("tell application \"{app_name}\" to return (URL of front document) & linefeed & (name of front document)"),
    "Google Chrome" | "Brave Browser" | "Microsoft Edge" | "Arc" | "Chromium" | "Vivaldi" =>
      format!("tell application \"{app_name}\" to return (URL of active tab of front window) & linefeed & (title of active tab of front window)"),
    _ => return None,
  };
  let out = Command::new("/usr/bin/osascript").args(["-e", &script]).output().ok()?;
  if !out.status.success() { return None; }
  let s = String::from_utf8_lossy(&out.stdout).to_string();
  let mut lines = s.trim_end().splitn(2, '\n');
  let url = lines.next()?.trim().to_string();
  let title = lines.next().unwrap_or("").trim().to_string();
  url.starts_with("http").then_some((url, title))
}

fn open_capture(app: &AppHandle) { open_capture_with(app, None); }

/// Claude on the clipboard reads at most 12,000 characters (`CLIP_MAX` in shared/clip.ts): a longer clipboard is cut one
/// past that, so the page still sees it's longer and marks the cut (dropping it hid the clipboard rows for long text).
const CLIP_CHARS: usize = 12_001;

/// The clipboard as the launcher gets it: trimmed, cut to `CLIP_CHARS`, nothing when it's empty.
fn clip_text(s: &str) -> Option<String> {
  let t = s.trim();
  (!t.is_empty()).then(|| t.chars().take(CLIP_CHARS).collect())
}

/// Open the launcher (the shortcut again closes it), or with a link's intent.
fn open_capture_with(app: &AppHandle, intent: Option<Intent>) {
  let st = app.state::<Shell>();
  if let Some(w) = app.get_webview_window("capture") {
    if intent.is_none() && w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) { close_capture(app); return; }
  }
  // opened again while it's open (a link): what had the focus before stays as it was
  if !is_out(app, "capture") {
    *st.was_front.lock().unwrap() = ["main", "scratch"].into_iter().find(|l| app.get_webview_window(l).is_some_and(|w| w.is_focused().unwrap_or(false)));
  }
  let main_front = *st.was_front.lock().unwrap() == Some("main");
  if let Some(pid) = stay::front_pid() { *st.before.lock().unwrap() = Some(pid); }
  let clip = app.clipboard().read_text().ok().and_then(|s| clip_text(&s));
  let browser = st.prefs.lock().unwrap().browser_link && !main_front && intent.is_none();
  let h = app.clone();
  // AppleScript can wait on macOS's permission prompt: off the main thread
  thread::spawn(move || {
    let tab = if browser { front_app().and_then(|a| front_tab(&a)) } else { None };
    let seq = { let st = h.state::<Shell>(); let mut n = st.seq.lock().unwrap(); *n += 1; *n };
    let open = CaptureOpen { seq, clip, page_url: tab.as_ref().map(|t| t.0.clone()), page_title: tab.map(|t| t.1), intent };
    let h2 = h.clone();
    let _ = h.run_on_main_thread(move || {
      *h2.state::<Shell>().pending.lock().unwrap() = Some(open);
      let w = match h2.get_webview_window("capture") { Some(w) => w, None => match build_capture(&h2) { Ok(w) => w, Err(_) => return } };
      let _ = w.emit("kp:capture", ());
      place_launcher(&h2, &w);
      tuck(&h2);
      let _ = w.show();
      let _ = w.set_focus();
    });
  });
}

/// A `knowledgehub://` link (Raycast, Alfred, Shortcuts, a script): `open` goes to the main window, the rest to the launcher.
fn handle_link(app: &AppHandle, url: &Url) {
  if url.scheme() != "knowledgehub" { return; }
  // knowledgehub://search?q=… (host "search"), or knowledgehub:search?q=… (path "search")
  let kind = url.host_str().map(str::to_string).filter(|h| !h.is_empty()).unwrap_or_else(|| url.path().trim_matches('/').to_string()).to_ascii_lowercase();
  let params: BTreeMap<String, String> = url.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect();
  match kind.as_str() {
    "open" => {
      // kept until the page takes it (`open_take`): the main window may not have loaded yet (the link started the app)
      *app.state::<Shell>().open_pending.lock().unwrap() = Some(params.clone());
      show_main(app);
      if let Some(w) = app.get_webview_window("main") { let _ = w.emit("kp:open", params); }
    }
    "search" | "capture" | "note" | "journal" | "shop" => open_capture_with(app, Some(Intent { kind, params })),
    "scratch" => show_scratch(app),
    _ => open_capture(app),
  }
}

/// Like Spotlight: centred across the screen the pointer is on, a fifth of the way down.
fn place_launcher(app: &AppHandle, w: &WebviewWindow) {
  let mon = app.cursor_position().ok()
    .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
    .or_else(|| app.primary_monitor().ok().flatten());
  let (Some(m), Ok(size)) = (mon, w.outer_size()) else { let _ = w.center(); return; };
  let (mp, ms) = (m.position(), m.size());
  let x = mp.x + (ms.width as i32 - size.width as i32) / 2;
  let y = mp.y + (ms.height as f64 * 0.16) as i32;
  let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
}

/// Hide the capture window and give the focus back: to the app's own window that had it, else to the app that did.
fn close_capture(app: &AppHandle) {
  if let Some(w) = app.get_webview_window("capture") { let _ = w.hide(); }
  let was_front = *app.state::<Shell>().was_front.lock().unwrap();
  match was_front.filter(|l| is_out(app, l)).and_then(|l| app.get_webview_window(l)) {
    Some(w) => { let _ = w.set_focus(); }
    None => give_back(app),
  }
}

/// The launcher opened another app, which takes the focus by itself: only put away. While that app is still starting,
/// this one has the focus and gives it back as usual.
fn hand_over(app: &AppHandle) {
  if !is_out(app, "capture") { return; }
  if let Some(w) = app.get_webview_window("capture") { let _ = w.hide(); }
  if stay::is_active() { give_back(app); } else { untuck(app, true); }
}

/// `scratch`: the scratch note's shortcut, else the launcher's.
fn register_shortcut(app: &AppHandle, s: &str, scratch: bool) -> Result<(), String> {
  let sc: Shortcut = s.parse().map_err(|e| format!("{e}"))?;
  app.global_shortcut().on_shortcut(sc, move |app, _, ev| {
    if ev.state() == ShortcutState::Pressed { if scratch { toggle_scratch(app) } else { open_capture(app) } }
  }).map_err(|e| format!("{e}"))
}

/// "Control+Alt+Space" → "⌃⌥Space", for the menus.
fn shortcut_label(s: &str) -> String {
  s.split('+').map(|p| match p.to_ascii_lowercase().as_str() {
    "control" | "ctrl" => "⌃".into(),
    "alt" | "option" => "⌥".into(),
    "shift" => "⇧".into(),
    "super" | "command" | "cmd" | "commandorcontrol" | "cmdorctrl" => "⌘".into(),
    _ => p.trim_start_matches("Key").trim_start_matches("Digit").to_string(),
  }).collect()
}

// ── commands (from src/lib/native.ts) ───────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MacInfo { shortcut: String, shortcut_label: String, browser_link: bool, version: String, scratch_shortcut: String, scratch_shortcut_label: String, always: bool }

#[tauri::command]
fn mac_info(app: AppHandle) -> MacInfo {
  let p = app.state::<Shell>().prefs.lock().unwrap().clone();
  MacInfo {
    shortcut_label: shortcut_label(&p.shortcut), shortcut: p.shortcut, browser_link: p.browser_link, version: app.package_info().version.to_string(),
    scratch_shortcut_label: shortcut_label(&p.scratch_shortcut), scratch_shortcut: p.scratch_shortcut,
    always: p.always,
  }
}

// ── the Keychain ─────────────────────────────────────────────
/// This device's secrets (the tokens and keys, one JSON item) and the passphrase for locked notes, as generic passwords
/// in the login Keychain under the service "Knowledge Hub" (PLAN.md §43). The window's WebKit can't keep a CryptoKey
/// in IndexedDB, so without this they'd sit in plain localStorage (src/lib/secrets.ts, src/lib/passphrase.ts). Only
/// these names, only for the main window (capabilities/keychain.json gives the commands to it alone, too).
const KEYCHAIN_SERVICE: &str = "Knowledge Hub";
const KEYCHAIN_NAMES: [&str; 2] = ["secrets", "passphrase"];
#[cfg(target_os = "macos")]
const NOT_FOUND: i32 = -25300; // errSecItemNotFound

fn keychain_check(window: &tauri::Window, name: &str) -> Result<(), String> {
  if window.label() != "main" { return Err("the Keychain is only for the main window".into()); }
  if !KEYCHAIN_NAMES.contains(&name) { return Err(format!("no Keychain item {name}")); }
  Ok(())
}

#[tauri::command]
async fn keychain_get(window: tauri::Window, name: String) -> Result<Option<String>, String> {
  keychain_check(&window, &name)?;
  #[cfg(target_os = "macos")]
  {
    match security_framework::passwords::get_generic_password(KEYCHAIN_SERVICE, &name) {
      Ok(b) => String::from_utf8(b).map(Some).map_err(|_| "the Keychain item isn't text".to_string()),
      Err(e) if e.code() == NOT_FOUND => Ok(None),
      Err(e) => Err(e.to_string()),
    }
  }
  #[cfg(not(target_os = "macos"))]
  { Err("no Keychain here".into()) }
}

/// `value` null removes the item.
#[tauri::command]
async fn keychain_set(window: tauri::Window, name: String, value: Option<String>) -> Result<(), String> {
  keychain_check(&window, &name)?;
  #[cfg(target_os = "macos")]
  {
    use security_framework::passwords::{delete_generic_password, set_generic_password};
    match value {
      Some(v) => set_generic_password(KEYCHAIN_SERVICE, &name, v.as_bytes()).map_err(|e| e.to_string()),
      None => match delete_generic_password(KEYCHAIN_SERVICE, &name) {
        Ok(()) => Ok(()),
        Err(e) if e.code() == NOT_FOUND => Ok(()),
        Err(e) => Err(e.to_string()),
      },
    }
  }
  #[cfg(not(target_os = "macos"))]
  { let _ = value; Err("no Keychain here".into()) }
}

/// `which`: "scratch" for the scratch note's shortcut (PLAN.md §28), else the launcher's (pages from before ask without it).
#[tauri::command]
fn set_shortcut(app: AppHandle, shortcut: String, which: Option<String>) -> Result<String, String> {
  let st = app.state::<Shell>();
  let scratch = which.as_deref() == Some("scratch");
  let (old, other) = {
    let p = st.prefs.lock().unwrap();
    if scratch { (p.scratch_shortcut.clone(), p.shortcut.clone()) } else { (p.shortcut.clone(), p.scratch_shortcut.clone()) }
  };
  if shortcut.eq_ignore_ascii_case(&other) { return Err("it's the other shortcut already".into()); }
  if let Ok(sc) = old.parse::<Shortcut>() { let _ = app.global_shortcut().unregister(sc); }
  if let Err(e) = register_shortcut(&app, &shortcut, scratch) {
    let _ = register_shortcut(&app, &old, scratch);
    return Err(e);
  }
  let mut p = st.prefs.lock().unwrap();
  if scratch { p.scratch_shortcut = shortcut.clone(); } else { p.shortcut = shortcut.clone(); }
  save_prefs(&app, &p);
  let label = shortcut_label(&shortcut);
  if scratch { let _ = st.scratch_item.set_text(format!("Scratchpad  {label}")); }
  else { let _ = st.capture_item.set_text(format!("Search & capture  {label}")); }
  Ok(label)
}

#[tauri::command]
fn scratch_show(app: AppHandle) { show_scratch(&app); }

#[tauri::command]
fn scratch_hide(app: AppHandle) { hide_scratch(&app); }

#[tauri::command]
fn set_browser_link(app: AppHandle, on: bool) {
  let st = app.state::<Shell>();
  let mut p = st.prefs.lock().unwrap();
  p.browser_link = on;
  save_prefs(&app, &p);
}

/// The launcher always there, or only while the app is open (PLAN.md §52).
#[tauri::command]
fn set_always(app: AppHandle, on: bool) -> Result<(), String> {
  stay::login_item(&app.config().identifier, on).map_err(|e| e.to_string())?;
  let st = app.state::<Shell>();
  let mut p = st.prefs.lock().unwrap();
  p.always = on;
  save_prefs(&app, &p);
  Ok(())
}

/// Try the front tab now, so macOS asks for permission while the settings are open.
#[tauri::command]
async fn try_browser_link() -> Option<String> {
  for name in ["Google Chrome", "Safari"] {
    if let Some((url, _)) = front_tab(name) { return Some(url); }
  }
  None
}

/// A short Google Maps link (maps.app.goo.gl) followed to the full one, which says where the place is (PLAN.md §34):
/// a web page can't read where a redirect goes. Only Google's short-link hosts, with the Mac's own curl.
#[tauri::command]
async fn follow_map_link(url: String) -> Option<String> {
  let u = url::Url::parse(&url).ok()?;
  if u.scheme() != "https" || !matches!(u.host_str(), Some("maps.app.goo.gl") | Some("goo.gl") | Some("g.co")) { return None; }
  tauri::async_runtime::spawn_blocking(move || {
    let out = Command::new("/usr/bin/curl")
      .args(["-sS", "-L", "--max-redirs", "6", "--max-time", "10", "-o", "/dev/null", "-w", "%{url_effective}", u.as_str()])
      .output().ok()?;
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    s.starts_with("https://").then_some(s)
  }).await.ok().flatten()
}

// ── books (PLAN.md §38) ──────────────────────────────────────

/// Apple Books' databases: `~/Library/Containers/com.apple.iBooksX/Data/Documents/<name>/<name>*.sqlite` (the
/// largest when there are several). macOS asks once whether Knowledge Hub may read another app's data.
fn apple_db(name: &str) -> Result<Option<PathBuf>, String> {
  let home = std::env::var("HOME").map_err(|_| "missing".to_string())?;
  let dir = PathBuf::from(home).join("Library/Containers/com.apple.iBooksX/Data/Documents").join(name);
  let rd = match fs::read_dir(&dir) {
    Ok(rd) => rd,
    Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => return Err("permission".into()),
    Err(_) => return Ok(None),
  };
  let mut best: Option<(u64, PathBuf)> = None;
  for e in rd.flatten() {
    let n = e.file_name().to_string_lossy().to_string();
    if !n.starts_with(name) || !n.ends_with(".sqlite") { continue; }
    let size = e.metadata().map(|m| m.len()).unwrap_or(0);
    if best.as_ref().map_or(true, |(s, _)| size > *s) { best = Some((size, e.path())); }
  }
  Ok(best.map(|(_, p)| p))
}

/// A copy of a database with its -wal and -shm beside it, so Books' own files are never opened.
fn copy_db(src: &PathBuf, into: &PathBuf) -> Result<PathBuf, String> {
  let name = src.file_name().ok_or("missing")?;
  let to = into.join(name);
  fs::copy(src, &to).map_err(|e| if e.kind() == std::io::ErrorKind::PermissionDenied { "permission".to_string() } else { e.to_string() })?;
  for ext in ["-wal", "-shm"] {
    let mut s = src.clone().into_os_string(); s.push(ext);
    let mut t = to.clone().into_os_string(); t.push(ext);
    let _ = fs::copy(PathBuf::from(s), PathBuf::from(t));
  }
  Ok(to)
}

fn sqlite_json(db: &PathBuf, sql: &str) -> Result<serde_json::Value, String> {
  let out = Command::new("/usr/bin/sqlite3").arg("-json").arg(db).arg(sql).output().map_err(|e| e.to_string())?;
  if !out.status.success() { return Err(String::from_utf8_lossy(&out.stderr).trim().to_string()); }
  let s = String::from_utf8_lossy(&out.stdout);
  if s.trim().is_empty() { return Ok(serde_json::Value::Array(vec![])); }
  serde_json::from_str(&s).map_err(|e| e.to_string())
}

/// A table's column names (none when this version of Books has no such table).
fn columns(db: &PathBuf, table: &str) -> Vec<String> {
  sqlite_json(db, &format!("PRAGMA table_info({table})")).ok()
    .and_then(|v| v.as_array().map(|a| a.iter().filter_map(|c| c.get("name")?.as_str().map(String::from)).collect()))
    .unwrap_or_default()
}

/// SELECT the wanted columns under plain names; a column this version of Books doesn't have reads as NULL.
fn select(db: &PathBuf, table: &str, cols: &[(&str, &str)], rest: impl Fn(&dyn Fn(&str) -> bool) -> String) -> Result<serde_json::Value, String> {
  let have = columns(db, table);
  if have.is_empty() { return Err(format!("no table {table}")); }
  let has = |c: &str| have.iter().any(|h| h == c);
  let list: Vec<String> = cols.iter().map(|(alias, col)| if has(col) { format!("{col} AS {alias}") } else { format!("NULL AS {alias}") }).collect();
  sqlite_json(db, &format!("SELECT {} FROM {table} {}", list.join(", "), rest(&has)))
}

/// Which collection each book is in: rows `{ book (asset id), collection (its name), collectionId }`; the built-in
/// collections (Books, PDFs, Finished…) have ids starting `com.apple.`, mine a UUID. Nothing when the tables differ.
fn collections(db: &PathBuf) -> serde_json::Value {
  let m = columns(db, "ZBKCOLLECTIONMEMBER");
  let c = columns(db, "ZBKCOLLECTION");
  let mh = |x: &str| m.iter().any(|h| h == x);
  let ch = |x: &str| c.iter().any(|h| h == x);
  let none = serde_json::Value::Array(vec![]);
  if !mh("ZCOLLECTION") || !ch("ZTITLE") || !ch("Z_PK") { return none; }
  let book = if mh("ZASSETID") { "m.ZASSETID".to_string() }
    else if mh("ZASSET") { "(SELECT a.ZASSETID FROM ZBKLIBRARYASSET a WHERE a.Z_PK = m.ZASSET)".to_string() }
    else { return none; };
  let id = if ch("ZCOLLECTIONID") { "c.ZCOLLECTIONID" } else { "NULL" };
  let mut wh = vec!["c.ZTITLE IS NOT NULL".to_string()];
  if ch("ZDELETEDFLAG") { wh.push("IFNULL(c.ZDELETEDFLAG, 0) = 0".into()); }
  if mh("ZDELETEDFLAG") { wh.push("IFNULL(m.ZDELETEDFLAG, 0) = 0".into()); }
  sqlite_json(db, &format!(
    "SELECT {book} AS book, c.ZTITLE AS collection, {id} AS collectionId FROM ZBKCOLLECTIONMEMBER m JOIN ZBKCOLLECTION c ON c.Z_PK = m.ZCOLLECTION WHERE {}",
    wh.join(" AND "),
  )).unwrap_or(none)
}

/// The Apple Books library and highlights on this Mac, as rows for `readAppleRows` / `readAppleAnnotations`
/// (shared/bookimport.ts). Errors: "permission" (macOS said no), "missing" (no Apple Books library here).
#[tauri::command]
async fn apple_books() -> Result<serde_json::Value, String> {
  tauri::async_runtime::spawn_blocking(|| {
    let lib = apple_db("BKLibrary")?.ok_or("missing")?;
    let tmp = std::env::temp_dir().join(format!("kh-books-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let run = || -> Result<serde_json::Value, String> {
      let db = copy_db(&lib, &tmp)?;
      let books = select(&db, "ZBKLIBRARYASSET", &[
        ("id", "ZASSETID"), ("title", "ZTITLE"), ("author", "ZAUTHOR"), ("progress", "ZREADINGPROGRESS"), ("finished", "ZISFINISHED"),
        ("finishedAt", "ZDATEFINISHED"), ("lastOpened", "ZLASTOPENDATE"), ("created", "ZCREATIONDATE"), ("purchased", "ZPURCHASEDATE"),
        ("sample", "ZISSAMPLE"), ("kind", "ZCONTENTTYPE"), ("storeId", "ZSTOREID"),
      ], |_| "WHERE ZTITLE IS NOT NULL AND ZASSETID IS NOT NULL".into())?;
      let shelves = collections(&db);
      let notes = match apple_db("AEAnnotation") {
        Ok(Some(src)) => {
          let db = copy_db(&src, &tmp)?;
          select(&db, "ZAEANNOTATION", &[
            ("book", "ZANNOTATIONASSETID"), ("quote", "ZANNOTATIONSELECTEDTEXT"), ("note", "ZANNOTATIONNOTE"),
            ("chapter", "ZFUTUREPROOFING5"), ("created", "ZANNOTATIONCREATIONDATE"),
          ], |has| format!(
            "WHERE ZANNOTATIONSELECTEDTEXT IS NOT NULL AND length(ZANNOTATIONSELECTEDTEXT) > 0{} ORDER BY ZANNOTATIONASSETID, {}",
            if has("ZANNOTATIONDELETED") { " AND ZANNOTATIONDELETED = 0" } else { "" },
            if has("ZPLLOCATIONRANGESTART") { "ZPLLOCATIONRANGESTART" } else { "ZANNOTATIONCREATIONDATE" },
          )).unwrap_or_else(|_| serde_json::Value::Array(vec![]))
        }
        _ => serde_json::Value::Array(vec![]),
      };
      Ok(serde_json::json!({ "books": books, "notes": notes, "collections": shelves }))
    };
    let r = run();
    let _ = fs::remove_dir_all(&tmp);
    r
  }).await.map_err(|e| e.to_string())?
}

/// Kindle's web reader, where its library and notebook can be read with my Amazon login (kept in this window's
/// cookies). The main window runs the reading script in it (`kindle_run`); the script sends what it found back
/// with `kindle_data`, the only command that page may call (capabilities/kindle.json).
/// Kindle's web reader hosts: the same list as capabilities/kindle.json (a prefix check let read.amazon.<anything> in).
const KINDLE_HOSTS: &[&str] = &[
  "read.amazon.com", "read.amazon.co.uk", "read.amazon.de", "read.amazon.ca", "read.amazon.com.au",
  "read.amazon.in", "read.amazon.co.jp", "read.amazon.fr", "read.amazon.es", "read.amazon.it",
];

fn kindle_url(url: Option<String>) -> Option<Url> {
  let u = Url::parse(url.as_deref().unwrap_or("https://read.amazon.com/kindle-library")).ok()?;
  let host = u.host_str()?.to_string();
  (u.scheme() == "https" && KINDLE_HOSTS.contains(&host.as_str())).then_some(u)
}

/// A page of this app: the same origin and under the app's own path. Other apps on the same github.io origin
/// (/piano-path/, /language-path/) are other sites.
fn is_app_page(url: &Url, base: &Url) -> bool {
  url.origin() == base.origin() && url.path().starts_with(base.path())
}

#[tauri::command]
fn kindle_open(app: AppHandle, url: Option<String>, show: Option<bool>) -> Result<(), String> {
  let u = kindle_url(url).ok_or("not a Kindle page")?;
  let w = match app.get_webview_window("kindle") {
    Some(w) => { let _ = w.navigate(u); w }
    None => {
      let h = app.clone();
      WebviewWindowBuilder::new(&app, "kindle", WebviewUrl::External(u))
        .title("Kindle · sign in to Amazon")
        .inner_size(1000.0, 760.0)
        .visible(show.unwrap_or(true))
        .on_page_load(move |_w, p| {
          if matches!(p.event(), tauri::webview::PageLoadEvent::Finished) {
            if let Some(m) = h.get_webview_window("main") { let _ = m.emit("kp:kindle-page", p.url().to_string()); }
          }
        })
        .build().map_err(|e| e.to_string())?
    }
  };
  if show.unwrap_or(true) { stay::dock(&app, true); let _ = w.show(); let _ = w.set_focus(); }
  Ok(())
}

#[tauri::command]
fn kindle_run(app: AppHandle, script: String, show: Option<bool>) -> Result<(), String> {
  let w = app.get_webview_window("kindle").ok_or("closed")?;
  if let Some(s) = show {
    if s { stay::dock(&app, true); }
    let _ = if s { w.show() } else { w.hide() };
  }
  w.eval(&script).map_err(|e| e.to_string())
}

/// `destroy`, not `close`: close() asks first (CloseRequested), and the window event handler would take that ask for
/// another window's.
#[tauri::command]
fn kindle_close(app: AppHandle) {
  if let Some(w) = app.get_webview_window("kindle") { let _ = w.destroy(); }
}

/// From the Kindle window's page: what the script read, handed to the main window.
#[tauri::command]
fn kindle_data(app: AppHandle, kind: String, payload: String) -> Result<(), String> {
  if payload.len() > 40_000_000 { return Err("too big".into()); }
  let m = app.get_webview_window("main").ok_or("no main window")?;
  m.emit("kp:kindle-data", serde_json::json!({ "kind": kind, "payload": payload })).map_err(|e| e.to_string())
}

/// The menu bar menu's live lines: flashcards due, a running fast.
#[tauri::command]
fn tray_status(app: AppHandle, cards: u32, fast: Option<String>) {
  let st = app.state::<Shell>();
  let _ = st.cards_item.set_text(if cards > 0 { format!("Flashcards · {cards} due") } else { "Flashcards".into() });
  let mut shown = st.fast_shown.lock().unwrap();
  match fast {
    Some(t) => {
      let _ = st.fast_item.set_text(t);
      if !*shown {
        // right after Flashcards, wherever that is in the menu
        let at = st.tray_menu.items().ok().and_then(|items| items.iter().position(|i| i.id() == st.cards_item.id())).map_or(4, |i| i + 1);
        let _ = st.tray_menu.insert(&st.fast_item, at);
        *shown = true;
      }
    }
    None => if *shown { let _ = st.tray_menu.remove(&st.fast_item); *shown = false; },
  }
}

#[tauri::command]
fn capture_take(app: AppHandle) -> Option<CaptureOpen> { app.state::<Shell>().pending.lock().unwrap().clone() }

#[tauri::command]
fn capture_done(app: AppHandle) { close_capture(&app); }

/// The page a `knowledgehub://open` link asked for, once (the main window asks when it starts and on `kp:open`).
#[tauri::command]
fn open_take(app: AppHandle) -> Option<BTreeMap<String, String>> { app.state::<Shell>().open_pending.lock().unwrap().take() }

#[tauri::command]
fn capture_open_app(app: AppHandle) {
  if let Some(w) = app.get_webview_window("capture") { let _ = w.hide(); }
  show_main(&app);
}

#[tauri::command]
fn quit_now(app: AppHandle) { app.exit(0); }

/// A line for the terminal (`npm run mac`): the page's checks of what WebKit offers here.
#[tauri::command]
fn mac_log(line: String) { eprintln!("[page] {line}"); }

/// Quit after the page has sent what's unsent (it calls quit_now), or after 5 s whatever happens.
fn request_quit(app: &AppHandle) {
  let st = app.state::<Shell>();
  let mut q = st.quitting.lock().unwrap();
  if *q { return; }
  *q = true;
  match app.get_webview_window("main") {
    Some(w) => {
      let _ = w.emit("kp:quit", ());
      let h = app.clone();
      thread::spawn(move || { thread::sleep(Duration::from_secs(5)); h.exit(0); });
    }
    None => app.exit(0),
  }
}

// ── menus ───────────────────────────────────────────────────────────────────

fn app_menu(app: &AppHandle, label: &str, scratch_label: &str) -> tauri::Result<Menu<Wry>> {
  let about = PredefinedMenuItem::about(app, Some("About Knowledge Hub"), None)?;
  let settings = MenuItemBuilder::with_id("settings", "Settings…").accelerator("CmdOrCtrl+,").build(app)?;
  let quit = MenuItemBuilder::with_id("quit", "Quit Knowledge Hub").accelerator("CmdOrCtrl+Q").build(app)?;
  let app_sub = SubmenuBuilder::new(app, "Knowledge Hub")
    .item(&about).separator().item(&settings).separator()
    .item(&PredefinedMenuItem::services(app, None)?).separator()
    .item(&PredefinedMenuItem::hide(app, None)?).item(&PredefinedMenuItem::hide_others(app, None)?).item(&PredefinedMenuItem::show_all(app, None)?)
    .separator().item(&quit)
    .build()?;
  let file = SubmenuBuilder::new(app, "File")
    .item(&MenuItemBuilder::with_id("new", "New…").accelerator("CmdOrCtrl+N").build(app)?)
    .item(&MenuItemBuilder::with_id("capture", format!("Search & capture  {label}")).build(app)?)
    .item(&MenuItemBuilder::with_id("scratch", format!("Scratchpad  {scratch_label}")).build(app)?)
    .separator()
    .item(&MenuItemBuilder::with_id("search", "Search…").accelerator("CmdOrCtrl+K").build(app)?)
    .item(&MenuItemBuilder::with_id("journal", "Today's journal").build(app)?)
    .separator()
    .item(&PredefinedMenuItem::close_window(app, None)?)
    .build()?;
  let edit = SubmenuBuilder::new(app, "Edit")
    .undo().redo().separator().cut().copy().paste().select_all()
    .build()?;
  let mut view = SubmenuBuilder::new(app, "View")
    .item(&MenuItemBuilder::with_id("reload", "Reload").accelerator("CmdOrCtrl+R").build(app)?);
  if cfg!(debug_assertions) {
    view = view.item(&MenuItemBuilder::with_id("devtools", "Web Inspector").accelerator("CmdOrCtrl+Alt+I").build(app)?);
  }
  let view = view.separator().item(&PredefinedMenuItem::fullscreen(app, None)?).build()?;
  let window = SubmenuBuilder::new(app, "Window")
    .item(&PredefinedMenuItem::minimize(app, None)?)
    .item(&PredefinedMenuItem::maximize(app, Some("Zoom"))?)
    .separator()
    .item(&MenuItemBuilder::with_id("main", "Knowledge Hub").accelerator("CmdOrCtrl+0").build(app)?)
    .separator()
    .item(&PredefinedMenuItem::bring_all_to_front(app, None)?)
    .build()?;
  MenuBuilder::new(app).items(&[&app_sub, &file, &edit, &view, &window]).build()
}

fn on_menu(app: &AppHandle, ev: MenuEvent) {
  match ev.id().as_ref() {
    "quit" => if !leave(app) { request_quit(app) },
    "quit-all" => request_quit(app),
    "capture" => open_capture(app),
    "scratch" => show_scratch(app),
    "main" | "open" => show_main(app),
    "reload" => if let Some(w) = app.get_webview_window("main") { let _ = w.eval("location.reload()"); },
    "devtools" => {
      #[cfg(debug_assertions)]
      if let Some(w) = app.webview_windows().values().find(|w| w.is_focused().unwrap_or(false)).cloned().or_else(|| app.get_webview_window("main")) { w.open_devtools(); }
    }
    id @ ("new" | "search" | "settings" | "journal" | "review" | "fast") => emit_menu(app, id, true),
    _ => {}
  }
}

/// What's remembered of the windows: where they were, not whether they were showing (the plugin would show the main
/// window when the app starts in the background; nor full screen then, which shows it too).
fn window_state(background: bool) -> tauri_plugin_window_state::StateFlags {
  use tauri_plugin_window_state::StateFlags as F;
  let f = F::all() - F::VISIBLE;
  if background { f - F::FULLSCREEN } else { f }
}

/// capabilities/default.json and apps.json again, for the page `base_url()` loads when that isn't the live site.
fn dev_capability(app: &AppHandle) {
  let base = base_url();
  if base.as_str() == LIVE { return; }
  for (id, file) in [("dev", include_str!("../capabilities/default.json")), ("dev-apps", include_str!("../capabilities/apps.json"))] {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(file) else { continue };
    let mut c = tauri::ipc::CapabilityBuilder::new(id).remote(format!("{}*", base.as_str()));
    for w in v["windows"].as_array().into_iter().flatten().filter_map(|w| w.as_str()) { c = c.window(w); }
    for p in v["permissions"].as_array().into_iter().flatten().filter_map(|p| p.as_str()) { c = c.permission(p); }
    if let Err(e) = app.add_capability(c) { eprintln!("Couldn't allow {base}: {e}"); }
  }
}

// ── the app ─────────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let background = stay::is_background(std::env::args());
  tauri::Builder::default()
    // first, so a second launch only brings the window forward
    // (the login item's launch doesn't, when macOS already opened the app again)
    .plugin(tauri_plugin_single_instance::init(|app, args, _| {
      if stay::is_background(args) { return; }
      let h = app.clone();
      let _ = app.run_on_main_thread(move || show_main(&h));
    }))
    .plugin(tauri_plugin_window_state::Builder::default().with_denylist(&["capture"]).with_state_flags(window_state(background)).build())
    .plugin(tauri_plugin_global_shortcut::Builder::new().build())
    .plugin(tauri_plugin_deep_link::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_clipboard_manager::init())
    .invoke_handler(tauri::generate_handler![
      mac_info, set_shortcut, set_browser_link, set_always, try_browser_link, tray_status, capture_take, capture_done, capture_open_app, quit_now, mac_log,
      scratch_show, scratch_hide, open_take, follow_map_link, apple_books, kindle_open, kindle_run, kindle_close, kindle_data,
      keychain_get, keychain_set, apps::apps_list, apps::app_icon, apps::app_do
    ])
    .setup(move |app| {
      let h = app.handle().clone();
      if background { app.set_activation_policy(tauri::ActivationPolicy::Accessory); }
      // `npm run mac` (or KP_URL): the same bridge for the page it loads; a release build gives it only to the live site
      if cfg!(debug_assertions) || std::env::var("KP_URL").is_ok() { dev_capability(&h); }
      let prefs = load_prefs(&h);
      let label = shortcut_label(&prefs.shortcut);
      let scratch_label = shortcut_label(&prefs.scratch_shortcut);

      h.set_menu(app_menu(&h, &label, &scratch_label)?)?;
      h.on_menu_event(on_menu);

      // the menu bar icon (a template image: macOS colours it for light and dark menu bars)
      let capture_item = MenuItemBuilder::with_id("capture", format!("Search & capture  {label}")).build(&h)?;
      let scratch_item = MenuItemBuilder::with_id("scratch", format!("Scratchpad  {scratch_label}")).build(&h)?;
      let cards_item = MenuItemBuilder::with_id("review", "Flashcards").build(&h)?;
      let fast_item = MenuItemBuilder::with_id("fast", "Fast").build(&h)?;
      let tray_menu = MenuBuilder::new(&h)
        .item(&capture_item)
        .item(&scratch_item)
        .item(&MenuItemBuilder::with_id("journal", "Today's journal").build(&h)?)
        .item(&cards_item)
        .separator()
        .item(&MenuItemBuilder::with_id("open", "Open Knowledge Hub").build(&h)?)
        .item(&MenuItemBuilder::with_id("quit-all", "Quit Completely").build(&h)?)
        .build()?;
      TrayIconBuilder::with_id("kp")
        .icon_templated(tauri::include_image!("icons/tray.png"))
        .tooltip("Knowledge Hub")
        .menu(&tray_menu)
        .show_menu_on_left_click(true)
        .build(&h)?;

      app.manage(apps::Known::default());
      app.manage(Shell {
        prefs: Mutex::new(prefs.clone()),
        tray_menu, capture_item, scratch_item, cards_item, fast_item,
        fast_shown: Mutex::new(false),
        was_front: Mutex::new(None),
        scratch_was_active: Mutex::new(false),
        before: Mutex::new(None),
        main_out: Mutex::new(!background),
        tucked: Mutex::new(false),
        settling: Mutex::new(false),
        arrived: Mutex::new(BTreeSet::new()),
        pending: Mutex::new(None),
        open_pending: Mutex::new(None),
        seq: Mutex::new(0),
        quitting: Mutex::new(false),
      });

      if let Err(e) = register_shortcut(&h, &prefs.shortcut, false) { eprintln!("Couldn't register {}: {e}", prefs.shortcut); }
      if let Err(e) = register_shortcut(&h, &prefs.scratch_shortcut, true) { eprintln!("Couldn't register {}: {e}", prefs.scratch_shortcut); }

      if let Err(e) = stay::login_item(&h.config().identifier, prefs.always) { eprintln!("Couldn't set the login item: {e}"); }
      let h1 = h.clone();
      stay::on_quit(move || leave(&h1));

      build_main(&h, !background)?;
      // loaded now, hidden, so the shortcut opens it at once
      build_capture(&h)?;
      keep_loading(&h);

      // knowledgehub:// links: those that started the app, then each one while it runs
      let h2 = h.clone();
      h.deep_link().on_open_url(move |ev| for u in ev.urls() { handle_link(&h2, &u); });
      if let Ok(Some(urls)) = h.deep_link().get_current() { for u in urls { handle_link(&h, &u); } }
      Ok(())
    })
    .on_window_event(|w, ev| {
      if let WindowEvent::CloseRequested { api, .. } = ev {
        match w.label() {
          "main" => { api.prevent_close(); hide_main(w.app_handle()) }
          "scratch" => { api.prevent_close(); hide_scratch(w.app_handle()) }
          "capture" => { api.prevent_close(); close_capture(w.app_handle()) }
          // the Kindle window really closes (its sign-in stays in the cookies); the page hears it's gone
          "kindle" => if let Some(m) = w.app_handle().get_webview_window("main") { let _ = m.emit("kp:kindle-closed", ()); },
          _ => {}
        }
      }
      if matches!(ev, WindowEvent::Destroyed) && w.label() == "kindle" { settle_dock(w.app_handle()); }
      if let WindowEvent::Focused(false) = ev {
        // the capture window is a panel: clicking elsewhere puts it away
        if w.label() == "capture" && w.is_visible().unwrap_or(false) { let _ = w.hide(); untuck(w.app_handle(), true); }
      }
    })
    .build(tauri::generate_context!())
    .expect("error while building the app")
    .run(|app, ev| match ev {
      // the Dock icon clicked with the window hidden
      #[cfg(target_os = "macos")]
      RunEvent::Reopen { .. } => show_main(app),
      // the last window gone without ⌘Q: let the page send what's unsent first (the Dock's Quit is stay::on_quit)
      RunEvent::ExitRequested { api, code: None, .. } => {
        if !*app.state::<Shell>().quitting.lock().unwrap() { api.prevent_exit(); request_quit(app); }
      }
      _ => {}
    });
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn kindle_hosts_are_exact() {
    assert!(kindle_url(None).is_some());
    assert!(kindle_url(Some("https://read.amazon.co.uk/notebook".into())).is_some());
    assert!(kindle_url(Some("https://read.amazon.evil.com/".into())).is_none());
    assert!(kindle_url(Some("http://read.amazon.com/".into())).is_none());
  }

  #[test]
  fn other_apps_on_the_same_origin_are_other_sites() {
    let base = Url::parse("https://itzik-a.github.io/knowledge-path/").unwrap();
    assert!(is_app_page(&Url::parse("https://itzik-a.github.io/knowledge-path/#home").unwrap(), &base));
    assert!(!is_app_page(&Url::parse("https://itzik-a.github.io/language-path/").unwrap(), &base));
    assert!(!is_app_page(&Url::parse("https://example.com/knowledge-path/").unwrap(), &base));
  }

  #[test]
  fn clip_text_cuts_a_long_clipboard_instead_of_dropping_it() {
    assert_eq!(clip_text("  \n "), None);
    assert_eq!(clip_text("  hello \n").as_deref(), Some("hello"));
    let long = "שלום ".repeat(5_000); // 25,000 characters, 45,000 bytes
    let cut = clip_text(&long).unwrap();
    assert_eq!(cut.chars().count(), CLIP_CHARS);
    assert!(long.starts_with(&cut));
  }
}
