//! Store packages are read-only and move on upgrade. WebView2 persists unpacked extensions
//! by path and Chromium writes indexed rules under _metadata. Refresh a private writable copy
//! before the main profile opens. Only stage files from the current package.
use std::{
    fs, io,
    path::{Path, PathBuf},
};
use tauri::Manager;
use tokio::sync::watch;
use webview2_com::{
    BrowserExtensionRemoveCompletedHandler,
    Microsoft::Web::WebView2::Win32::{ICoreWebView2_13, ICoreWebView2BrowserExtension, ICoreWebView2Profile7},
    ProfileAddBrowserExtensionCompletedHandler, ProfileGetBrowserExtensionsCompletedHandler, take_pwstr,
};
use windows::core::{BOOL, Error, HSTRING, Interface, PWSTR, Result};

type Status = watch::Sender<&'static str>;

fn copy_tree(source: &Path, dest: &Path) -> io::Result<()> {
    fs::create_dir(dest)?;
    for item in fs::read_dir(source)? {
        let item = item?;
        let target = dest.join(item.file_name());
        if item.file_type()?.is_dir() {
            copy_tree(&item.path(), &target)?;
        } else {
            fs::copy(item.path(), target)?;
        }
    }
    Ok(())
}

fn stage(source: &Path, root: &Path) -> io::Result<PathBuf> {
    fs::File::open(source.join("manifest.json"))?;
    fs::create_dir_all(root)?;
    let dest = root.join("ubol");
    if dest.try_exists()? {
        fs::remove_dir_all(&dest)?;
    }
    copy_tree(source, &dest)?;
    Ok(dest)
}

pub fn prepare(app: &tauri::App, off: bool) -> Option<(PathBuf, Status)> {
    let (status, receiver) = watch::channel(if off { "off" } else { "" });
    app.manage(receiver);
    if off {
        return None;
    }
    let source = app.path().resource_dir().ok()?.join("extensions/ubol");
    let root = super::variant_dir(app.path().app_local_data_dir().ok()?, true).join("extensions");
    match stage(&source, &root) {
        Ok(path) => Some((path, status)),
        Err(e) => {
            eprintln!("uBOL staging: {e}");
            None
        }
    }
}

// A dropped sender without a success result is a failure, including synchronous COM errors.
// Keep all WebView2 calls on its UI thread without blocking the message loop.
fn checked(operation: impl FnOnce() -> Result<()>) -> Result<()> {
    if let Err(e) = operation() {
        eprintln!("uBOL registration: {e}");
    }
    Ok(())
}

pub fn register(view: tauri::webview::PlatformWebview, path: PathBuf, status: Status) {
    // SAFETY: with_webview and WebView2 completion handlers run on the controller's STA.
    unsafe {
        checked(|| {
            let profile = view.controller().CoreWebView2()?.cast::<ICoreWebView2_13>()?.Profile()?.cast::<ICoreWebView2Profile7>()?;
            let next = profile.clone();
            profile.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |hr, list| {
                checked(|| {
                    hr?;
                    let list = list.ok_or_else(Error::empty)?;
                    let mut count = 0;
                    list.Count(&mut count)?;
                    let mut old = Vec::new();
                    for i in 0..count {
                        let ext = list.GetValueAtIndex(i)?;
                        let mut name = PWSTR::null();
                        ext.Name(&mut name)?;
                        // The pinned build has no manifest key. Each loose or versioned path can have a different ID.
                        if take_pwstr(name) == "uBlock Origin Lite" {
                            old.push(ext);
                        }
                    }
                    replace(next, old, path, status)
                })
            })))
        })
        .ok();
    }
}

fn replace(profile: ICoreWebView2Profile7, mut old: Vec<ICoreWebView2BrowserExtension>, path: PathBuf, status: Status) -> Result<()> {
    // SAFETY: called only from the profile's STA callbacks. Remove only Filmie's blocker, never Edge components.
    unsafe {
        if let Some(ext) = old.pop() {
            return ext.Remove(&BrowserExtensionRemoveCompletedHandler::create(Box::new(move |hr| {
                checked(|| {
                    hr?;
                    replace(profile, old, path, status)
                })
            })));
        }
        profile.AddBrowserExtension(
            &HSTRING::from(path.as_path()),
            &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |hr, ext| {
                checked(|| {
                    hr?;
                    let mut enabled = BOOL::default();
                    ext.ok_or_else(Error::empty)?.IsEnabled(&mut enabled)?;
                    if enabled.as_bool() {
                        status.send_replace("active");
                    }
                    Ok(())
                })
            })),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upgrade_replaces_only_the_staged_blocker() -> io::Result<()> {
        let temp = std::env::temp_dir().join(format!("filmie-ubol-{}", std::process::id()));
        fs::create_dir(&temp)?;
        let source = temp.join("package");
        let root = temp.join("extensions");
        fs::create_dir_all(source.join("rules"))?;
        fs::write(source.join("manifest.json"), "{}")?;
        fs::write(source.join("rules/list"), "old")?;
        let dest = stage(&source, &root)?;
        fs::write(root.join("other"), "keep")?;
        fs::write(dest.join("obsolete"), "old")?;
        fs::write(source.join("rules/list"), "new")?;
        assert_eq!(stage(&source, &root)?, dest);
        assert_eq!(fs::read_to_string(dest.join("rules/list"))?, "new");
        assert!(!dest.join("obsolete").exists());
        assert_eq!(fs::read_to_string(root.join("other"))?, "keep");
        fs::remove_file(source.join("manifest.json"))?;
        assert!(stage(&source, &root).is_err());
        fs::remove_dir_all(temp)
    }
}
