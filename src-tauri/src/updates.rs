use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    version: String,
    download_url: Option<String>,
}

#[cfg(any(target_os = "android", test))]
fn android_update_info(response: &serde_json::Value, current_version: &str) -> Result<Option<UpdateInfo>, String> {
    let tag = response["version"].as_str().ok_or("GitHub release has no version")?;
    let tag = tag.strip_prefix('v').unwrap_or(tag);
    let current = semver::Version::parse(current_version).map_err(|e| e.to_string())?;
    let version = semver::Version::parse(tag).map_err(|e| e.to_string())?;
    let download_url = response["android_url"].as_str().ok_or("GitHub release has no Android APK")?;
    let url = reqwest::Url::parse(download_url).map_err(|e| e.to_string())?;
    let path = url.path();
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || !(path.starts_with("/abusayed0206/filmie/releases/latest/download/")
            || path.starts_with("/abusayed0206/filmie/releases/download/"))
        || !path.ends_with("/Filmie-Android-arm64.apk")
    {
        return Err("GitHub release has an invalid Android download URL".into());
    }
    Ok((version > current).then(|| UpdateInfo { version: version.to_string(), download_url: Some(url.to_string()) }))
}

#[cfg(desktop)]
pub(super) mod desktop {
    use super::UpdateInfo;
    use std::sync::Mutex;
    use tauri::{AppHandle, State};
    use tauri_plugin_updater::{Update, UpdaterExt};

    pub struct PendingUpdate(pub Mutex<Option<Update>>);

    #[cfg(target_os = "linux")]
    fn ensure_appimage() -> Result<(), String> {
        if std::env::var_os("APPIMAGE").is_some() {
            Ok(())
        } else {
            Err("Automatic updates are available for AppImage installs. For .deb and .rpm, install the latest package from GitHub Releases.".into())
        }
    }

    #[tauri::command]
    pub async fn update_check(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<Option<UpdateInfo>, String> {
        #[cfg(target_os = "linux")]
        ensure_appimage()?;
        let mut update = app
            .updater_builder()
            .timeout(std::time::Duration::from_secs(8))
            .build()
            .map_err(|e| e.to_string())?
            .check()
            .await
            .map_err(|e| e.to_string())?;
        if let Some(update) = update.as_mut() {
            update.timeout = Some(std::time::Duration::from_secs(60 * 60));
        }
        let info = update.as_ref().map(|u| UpdateInfo { version: u.version.clone(), download_url: None });
        *pending.0.lock().map_err(|e| e.to_string())? = update;
        Ok(info)
    }

    #[tauri::command]
    pub async fn update_install(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<(), String> {
        #[cfg(target_os = "linux")]
        ensure_appimage()?;
        let update = pending.0.lock().map_err(|e| e.to_string())?.take();
        let mut update = match update {
            Some(update) => update,
            None => app
                .updater_builder()
                .timeout(std::time::Duration::from_secs(8))
                .build()
                .map_err(|e| e.to_string())?
                .check()
                .await
                .map_err(|e| e.to_string())?
                .ok_or("No update is available")?,
        };
        update.timeout = Some(std::time::Duration::from_secs(60 * 60));
        update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
        app.restart();
    }
}

#[cfg(target_os = "android")]
#[tauri::command]
pub async fn android_update_check(state: tauri::State<'_, crate::trakt::State>) -> Result<Option<UpdateInfo>, String> {
    let response: serde_json::Value = state
        .http
        .get("https://github.com/abusayed0206/filmie/releases/latest/download/latest.json")
        .timeout(std::time::Duration::from_secs(8))
        .header(reqwest::header::USER_AGENT, concat!("Filmie/", env!("CARGO_PKG_VERSION")))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    android_update_info(&response, env!("CARGO_PKG_VERSION"))
}

#[cfg(desktop)]
pub use desktop::PendingUpdate;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn android_update_uses_published_manifest_version() {
        let manifest = serde_json::json!({
            "version": "0.7.4",
            "android_url": "https://github.com/abusayed0206/filmie/releases/latest/download/Filmie-Android-arm64.apk"
        });
        let update = android_update_info(&manifest, "0.7.3").unwrap().unwrap();
        assert_eq!(update.version, "0.7.4");
        assert_eq!(
            update.download_url.as_deref(),
            Some("https://github.com/abusayed0206/filmie/releases/latest/download/Filmie-Android-arm64.apk")
        );
        assert!(android_update_info(&manifest, "0.7.4").unwrap().is_none());
    }
}
