//! The Mac's apps in the launcher (PLAN.md §53): their names and icons, opening one (or bringing it forward), showing
//! it in Finder, asking it to quit. Only for the launcher window (capabilities/apps.json), and only what the list
//! itself found: the page names an app by its path, and a path that isn't in the list does nothing.

use std::{collections::BTreeSet, fs, path::{Path, PathBuf}, process::Command, sync::Mutex};

use base64::Engine;
use objc2::{rc::autoreleasepool, AnyThread};
use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSDeviceRGBColorSpace, NSGraphicsContext, NSRunningApplication, NSWorkspace};
use objc2_foundation::{NSDictionary, NSFileManager, NSPoint, NSRect, NSSize, NSString};
use serde::Serialize;
use tauri::{AppHandle, Manager};

/// Every app found the last time the launcher asked.
#[derive(Default)]
pub struct Known(Mutex<BTreeSet<PathBuf>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MacApp {
  path: String,
  /// as Finder shows it (in the Mac's language)
  name: String,
  /// the file's own name, when it's another one
  file: Option<String>,
  running: bool,
}

/// `.app` folders in `dir` and up to `depth` folders below it (Utilities, Chrome Apps); never inside an app.
fn find(dir: &Path, depth: u8, out: &mut BTreeSet<PathBuf>) {
  for e in fs::read_dir(dir).into_iter().flatten().flatten() {
    let p = e.path();
    if e.file_name().to_string_lossy().starts_with('.') { continue; }
    if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("app")) { out.insert(p); }
    else if depth > 0 && p.is_dir() { find(&p, depth - 1, out); }
  }
}

fn scan() -> BTreeSet<PathBuf> {
  let mut out = BTreeSet::new();
  find(Path::new("/Applications"), 1, &mut out);
  find(Path::new("/System/Applications"), 1, &mut out);
  find(Path::new("/System/Library/CoreServices/Applications"), 0, &mut out);
  if let Some(home) = std::env::var_os("HOME") { find(&Path::new(&home).join("Applications"), 1, &mut out); }
  let finder = PathBuf::from("/System/Library/CoreServices/Finder.app");
  if finder.exists() { out.insert(finder); }
  // not the launcher's own app: "Open the app" is always there
  if let Some(me) = std::env::current_exe().ok().and_then(|e| e.canonicalize().ok()) { out.retain(|p| !me.starts_with(p)); }
  out
}

/// Whether a running app's bundle is the listed one. Safari runs from a sealed volume and is listed in /Applications.
fn same_app(running: &Path, listed: &Path) -> bool {
  running == listed || (running.to_string_lossy().contains("/Cryptexes/") && listed.starts_with("/Applications") && running.file_name() == listed.file_name())
}

fn bundle_of(a: &NSRunningApplication) -> Option<PathBuf> { a.bundleURL().and_then(|u| u.path()).map(|p| PathBuf::from(p.to_string())) }

fn list() -> (BTreeSet<PathBuf>, Vec<MacApp>) {
  autoreleasepool(|_| {
    let paths = scan();
    let running: Vec<PathBuf> = NSWorkspace::sharedWorkspace().runningApplications().iter().filter_map(|a| bundle_of(&a)).collect();
    let files = NSFileManager::defaultManager();
    let rows = paths.iter().map(|p| {
      let file = p.file_stem().unwrap_or_default().to_string_lossy().to_string();
      let shown = files.displayNameAtPath(&NSString::from_str(&p.to_string_lossy())).to_string();
      let name = shown.strip_suffix(".app").unwrap_or(&shown).to_string();
      MacApp { path: p.to_string_lossy().to_string(), running: running.iter().any(|r| same_app(r, p)), file: (file != name).then_some(file), name }
    }).collect();
    (paths, rows)
  })
}

fn known(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
  let st = app.state::<Known>();
  let mut k = st.0.lock().unwrap();
  if k.is_empty() { *k = scan(); }
  k.get(Path::new(path)).cloned().ok_or_else(|| "That app isn't in the list any more".into())
}

/// The icon macOS shows for it, as a PNG.
fn icon_png(path: &Path) -> Option<Vec<u8>> {
  const PX: isize = 96;
  autoreleasepool(|_| {
    let img = NSWorkspace::sharedWorkspace().iconForFile(&NSString::from_str(&path.to_string_lossy()));
    // SAFETY: no planes given, so the rep makes its own buffer for this size; the context draws only into it, and is
    // this thread's current one just for the drawing
    unsafe {
      let rep = NSBitmapImageRep::initWithBitmapDataPlanes_pixelsWide_pixelsHigh_bitsPerSample_samplesPerPixel_hasAlpha_isPlanar_colorSpaceName_bytesPerRow_bitsPerPixel(
        NSBitmapImageRep::alloc(), std::ptr::null_mut(), PX, PX, 8, 4, true, false, NSDeviceRGBColorSpace, 0, 0)?;
      let g = NSGraphicsContext::graphicsContextWithBitmapImageRep(&rep)?;
      NSGraphicsContext::saveGraphicsState_class();
      NSGraphicsContext::setCurrentContext(Some(&g));
      img.drawInRect(NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(PX as f64, PX as f64)));
      g.flushGraphics();
      NSGraphicsContext::restoreGraphicsState_class();
      rep.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new()).map(|d| d.to_vec())
    }
  })
}

async fn off_main<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
  tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn apps_list(app: AppHandle) -> Result<Vec<MacApp>, String> {
  let (paths, rows) = off_main(list).await?;
  *app.state::<Known>().0.lock().unwrap() = paths;
  Ok(rows)
}

/// A `data:` address for the row's picture.
#[tauri::command]
pub async fn app_icon(app: AppHandle, path: String) -> Result<Option<String>, String> {
  let p = known(&app, &path)?;
  Ok(off_main(move || icon_png(&p)).await?.map(|png| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png))))
}

/// `how`: "open" (or bring forward), "reveal" (in Finder), "quit" (as ⌘Q in it: it may ask about unsaved work).
#[tauri::command]
pub async fn app_do(app: AppHandle, path: String, how: String) -> Result<(), String> {
  let p = known(&app, &path)?;
  match how.as_str() {
    "open" | "reveal" => {
      let reveal = how == "reveal";
      let out = off_main(move || {
        let mut c = Command::new("/usr/bin/open");
        if reveal { c.arg("-R"); }
        c.arg(&p).output()
      }).await?.map_err(|e| e.to_string())?;
      if !out.status.success() {
        let why = String::from_utf8_lossy(&out.stderr).lines().next().unwrap_or("").trim().to_string();
        return Err(if why.is_empty() { "macOS couldn't open it".into() } else { why });
      }
      let h = app.clone();
      app.run_on_main_thread(move || crate::hand_over(&h)).map_err(|e| e.to_string())
    }
    "quit" => off_main(move || autoreleasepool(|_| {
      let asked = NSWorkspace::sharedWorkspace().runningApplications().iter()
        .filter(|a| bundle_of(a).is_some_and(|r| same_app(&r, &p))).filter(|a| a.terminate()).count();
      if asked > 0 { Ok(()) } else { Err("It isn't running".into()) }
    })).await?,
    _ => Err("open, reveal or quit".into()),
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn finds_apps_but_not_the_ones_inside_apps() {
    let d = std::env::temp_dir().join(format!("kh-apps-{}", std::process::id()));
    for p in ["One.app/Contents/Helper.app", "Utilities/Two.app", "Utilities/Deep/Three.app", ".hidden/Four.app", "Notes"] { fs::create_dir_all(d.join(p)).unwrap(); }
    let mut out = BTreeSet::new();
    find(&d, 1, &mut out);
    let names: Vec<_> = out.iter().map(|p| p.strip_prefix(&d).unwrap().to_string_lossy().to_string()).collect();
    fs::remove_dir_all(&d).unwrap();
    assert_eq!(names, ["One.app", "Utilities/Two.app"]);
  }

  #[test]
  fn safari_runs_from_another_place_than_it_is_listed_in() {
    let listed = Path::new("/Applications/Safari.app");
    assert!(same_app(Path::new("/System/Volumes/Preboot/Cryptexes/App/System/Applications/Safari.app"), listed));
    assert!(same_app(listed, listed));
    assert!(!same_app(Path::new("/Users/me/Applications/Safari.app"), listed));
  }

  #[test]
  fn this_mac_lists_finder_with_an_icon() {
    let (paths, rows) = list();
    assert_eq!(paths.len(), rows.len());
    let f = rows.iter().find(|r| r.path.ends_with("/Finder.app")).expect("Finder");
    assert!(!f.name.ends_with(".app"));
    let png = icon_png(Path::new(&f.path)).expect("an icon");
    assert!(png.starts_with(b"\x89PNG"));
    assert!(png.len() > 1000, "an empty picture: {} bytes", png.len());
  }
}
