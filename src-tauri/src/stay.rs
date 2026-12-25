//! The launcher always there, whatever the app's window does (PLAN.md §52): the login item that starts it in the
//! background, the Dock icon that comes and goes with the window, the Dock's Quit, and giving the focus back to the
//! app that was in front without touching this one's window.

use std::{fs, path::{Path, PathBuf}};

use tauri::{ActivationPolicy, AppHandle};

/// How the login item starts the app: the launcher, the Scratchpad and the menu bar icon, no window, no Dock icon.
pub const BACKGROUND: &str = "--background";

pub fn is_background<S: AsRef<str>>(args: impl IntoIterator<Item = S>) -> bool { args.into_iter().any(|a| a.as_ref() == BACKGROUND) }

// ── the login item ───────────────────────────────────────────────────────────

/// The LaunchAgent's label and file name (what the autostart plugin called it, so an older one is replaced).
const AGENT: &str = "Knowledge Hub";

/// `KeepAlive` / `SuccessfulExit` false: started again after a crash, not after "Quit completely" (nor when a second
/// copy finds the first one running and leaves). `Interactive`: launchd slows other kinds of agents down.
fn agent_plist(exe: &str, bundle: &str) -> String {
  let esc = |s: &str| s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
  format!(r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{AGENT}</string>
  <key>AssociatedBundleIdentifiers</key>
  <array><string>{}</string></array>
  <key>ProgramArguments</key>
  <array><string>{}</string><string>{BACKGROUND}</string></array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict><key>SuccessfulExit</key><false/></dict>
  <key>ProcessType</key>
  <string>Interactive</string>
</dict>
</plist>
"#, esc(bundle), esc(exe))
}

/// Only an installed copy starts at login: not one run from src-tauri/target or from the .dmg.
fn installed(exe: &Path, home: &Path) -> bool { exe.starts_with("/Applications") || exe.starts_with(home.join("Applications")) }

/// Put the login item in place (or take it away). Written again only when it changed: macOS tells me about each new one.
pub fn login_item(bundle: &str, on: bool) -> std::io::Result<()> {
  let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else { return Ok(()) };
  let exe = std::env::current_exe()?.canonicalize()?;
  if !installed(&exe, &home) { return Ok(()); }
  let dir = home.join("Library/LaunchAgents");
  let file = dir.join(format!("{AGENT}.plist"));
  if !on { return if file.exists() { fs::remove_file(file) } else { Ok(()) }; }
  let want = agent_plist(&exe.to_string_lossy(), bundle);
  if fs::read_to_string(&file).is_ok_and(|have| have == want) { return Ok(()); }
  fs::create_dir_all(&dir)?;
  fs::write(file, want)
}

// ── the Dock icon and the focus ──────────────────────────────────────────────

/// With a Dock icon and menus while a window is out, like Spotlight (neither) while only the launcher is there. Not
/// Tauri's `set_dock_visibility`: it makes every window one that ⌘H can't hide.
pub fn dock(app: &AppHandle, shown: bool) {
  let _ = app.set_activation_policy(if shown { ActivationPolicy::Regular } else { ActivationPolicy::Accessory });
}

/// This app has the focus. Main thread only.
pub fn is_active() -> bool {
  objc2::MainThreadMarker::new().is_some_and(|m| objc2_app_kit::NSApplication::sharedApplication(m).isActive())
}

/// In front already without a Dock icon (the launcher is open): macOS then gives the Dock icon but leaves the app from
/// before its menus, unless this one steps back first.
pub fn needs_step_back() -> bool {
  objc2::MainThreadMarker::new().is_some_and(|m| {
    let a = objc2_app_kit::NSApplication::sharedApplication(m);
    a.isActive() && a.activationPolicy() == objc2_app_kit::NSApplicationActivationPolicy::Accessory
  })
}

/// The app in front, if it isn't this one.
pub fn front_pid() -> Option<i32> {
  let pid = objc2_app_kit::NSWorkspace::sharedWorkspace().frontmostApplication()?.processIdentifier();
  (pid > 0 && pid as u32 != std::process::id()).then_some(pid)
}

/// Bring that app forward again.
pub fn activate(pid: i32) {
  use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};
  if let Some(a) = NSRunningApplication::runningApplicationWithProcessIdentifier(pid) { a.activateWithOptions(NSApplicationActivationOptions::empty()); }
}

/// This app was hidden with ⌘H (its windows come back when any of them takes the focus). Main thread only.
pub fn is_hidden() -> bool {
  objc2::MainThreadMarker::new().is_some_and(|m| objc2_app_kit::NSApplication::sharedApplication(m).isHidden())
}

/// See-through and out of the pointer's way, or as it was. Main thread only.
pub fn see_through(w: &tauri::WebviewWindow, on: bool) {
  if objc2::MainThreadMarker::new().is_none() { return; }
  let Ok(p) = w.ns_window() else { return };
  // SAFETY: the window's own NSWindow, alive as long as `w`, on the main thread
  if let Some(n) = unsafe { p.cast::<objc2_app_kit::NSWindow>().as_ref() } {
    n.setAlphaValue(if on { 0.0 } else { 1.0 });
    n.setIgnoresMouseEvents(on);
  }
}

// ── the Dock's Quit ──────────────────────────────────────────────────────────

type OnQuit = Box<dyn Fn() -> bool + Send + Sync>;
static ON_QUIT: std::sync::OnceLock<OnQuit> = std::sync::OnceLock::new();

/// macOS is logging out, restarting or shutting down: its quit event says why, the Dock's and ⌘Tab's doesn't.
fn session_ending() -> bool {
  const REASON: u32 = u32::from_be_bytes(*b"why?"); // kAEQuitReason
  let Some(event) = objc2_foundation::NSAppleEventManager::sharedAppleEventManager().currentAppleEvent() else { return false };
  // SAFETY: takes an AEKeyword (a u32) and returns a descriptor or nil
  let why: Option<objc2::rc::Retained<objc2::runtime::AnyObject>> = unsafe { objc2::msg_send![&event, attributeDescriptorForKeyword: REASON] };
  why.is_some()
}

/// `applicationShouldTerminate:`, which tao leaves out (without it the Dock's Quit ends the process, launcher and all).
extern "C-unwind" fn should_terminate(_this: &objc2::runtime::AnyObject, _cmd: objc2::runtime::Sel, _app: &objc2::runtime::AnyObject) -> usize {
  const CANCEL: usize = 0;
  const NOW: usize = 1;
  if session_ending() { return NOW; }
  if ON_QUIT.get().is_some_and(|f| f()) { CANCEL } else { NOW }
}

/// Ask `f` when something other than this app's own menus quits it (the Dock, ⌘Tab then Q, a script); true: it stays.
/// Never asked when the Mac logs out or shuts down.
pub fn on_quit(f: impl Fn() -> bool + Send + Sync + 'static) {
  use objc2::{runtime::{AnyObject, Imp, Sel}, sel, MainThreadMarker};
  if ON_QUIT.set(Box::new(f)).is_err() { return; }
  let Some(delegate) = MainThreadMarker::new().and_then(|m| objc2_app_kit::NSApplication::sharedApplication(m).delegate()) else { return };
  let obj: &AnyObject = (*delegate).as_ref();
  let imp: extern "C-unwind" fn(&AnyObject, Sel, &AnyObject) -> usize = should_terminate;
  // SAFETY: the signature is applicationShouldTerminate:'s (NSUInteger, one object argument), as "Q@:@" says; adding
  // a method the class already has does nothing
  unsafe {
    let imp: Imp = std::mem::transmute(imp);
    let cls = obj.class() as *const _ as *mut objc2::runtime::AnyClass;
    if !objc2::ffi::class_addMethod(cls, sel!(applicationShouldTerminate:), imp, c"Q@:@".as_ptr()).as_bool() {
      eprintln!("The Dock's Quit still ends the launcher: the app has its own applicationShouldTerminate");
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn background_only_when_asked() {
    assert!(is_background(["/Applications/Knowledge Hub.app/Contents/MacOS/knowledge-hub", BACKGROUND]));
    assert!(!is_background(["/Applications/Knowledge Hub.app/Contents/MacOS/knowledge-hub"]));
    assert!(!is_background(Vec::<String>::new()));
  }

  #[test]
  fn only_an_installed_copy_starts_at_login() {
    let home = Path::new("/Users/me");
    assert!(installed(Path::new("/Applications/Knowledge Hub.app/Contents/MacOS/knowledge-hub"), home));
    assert!(installed(Path::new("/Users/me/Applications/Knowledge Hub.app/Contents/MacOS/knowledge-hub"), home));
    assert!(!installed(Path::new("/Users/me/Projects/knowledge-path/src-tauri/target/release/knowledge-hub"), home));
    assert!(!installed(Path::new("/Volumes/Knowledge Hub/Knowledge Hub.app/Contents/MacOS/knowledge-hub"), home));
  }

  /// launchd's own parser reads it, with the values that matter.
  #[test]
  fn the_login_item_is_a_plist_launchd_can_read() {
    let f = std::env::temp_dir().join(format!("kh-agent-{}.plist", std::process::id()));
    fs::write(&f, agent_plist("/Applications/A & B.app/Contents/MacOS/x", "io.example")).unwrap();
    let get = |key: &str| {
      let o = std::process::Command::new("/usr/bin/plutil").args(["-extract", key, "raw", "-n", "-o", "-"]).arg(&f).output().unwrap();
      assert!(o.status.success(), "{key}: {}", String::from_utf8_lossy(&o.stdout));
      String::from_utf8(o.stdout).unwrap()
    };
    assert_eq!(get("ProgramArguments.0"), "/Applications/A & B.app/Contents/MacOS/x");
    assert_eq!(get("ProgramArguments.1"), BACKGROUND);
    assert_eq!(get("RunAtLoad"), "true");
    assert_eq!(get("KeepAlive.SuccessfulExit"), "false");
    assert_eq!(get("ProcessType"), "Interactive");
    let _ = fs::remove_file(f);
  }
}
