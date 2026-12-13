//! The Android ad block list. Android's WebView runs no extensions, so MainActivity.kt refuses requests to the addresses
//! saved here. The lists are GPLv3, so they are downloaded rather than shipped with the app.
use crate::trakt;
use serde_json::{Value, json};
use std::{collections::BTreeSet, path::PathBuf, time::Duration};

// Pop-up networks, then general ads and trackers. The light list is the one made not to break sites.
const LISTS: [&str; 2] = [
    "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/popupads-onlydomains.txt",
    "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/light-onlydomains.txt",
];

/// The domains in a list, one per line. Comments and anything that isn't a plain domain are dropped.
fn domains(list: &str) -> impl Iterator<Item = &str> {
    list.lines()
        .map(str::trim)
        .filter(|l| l.contains('.') && l.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'-' | b'_')))
}

fn path(s: &trakt::State) -> PathBuf {
    s.library_path.with_file_name("adblock.txt")
}

/// How many addresses the saved list has and when it was saved, in seconds. Both are 0 before the first download.
#[tauri::command(async)]
pub fn adblock_info(s: tauri::State<'_, trakt::State>) -> Value {
    let path = path(&s);
    let count = std::fs::read_to_string(&path).map_or(0, |t| t.lines().count());
    let updated = std::fs::metadata(&path).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok());
    json!({ "count": count, "updated": updated.map_or(0, |d| d.as_secs()) })
}

#[tauri::command]
pub async fn adblock_update(s: tauri::State<'_, trakt::State>) -> Result<(), String> {
    let mut all = BTreeSet::new();
    for url in LISTS {
        let res =
            s.http.get(url).timeout(Duration::from_secs(120)).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
        all.extend(domains(&res.text().await.map_err(|e| e.to_string())?).map(String::from));
    }
    // A moved or emptied list must not replace a working one.
    if all.len() < 10_000 {
        return Err("The block list looked wrong, so the old one was kept.".into());
    }
    let path = path(&s);
    let tmp = path.with_extension("tmp");
    let text = all.into_iter().collect::<Vec<_>>().join("\n");
    std::fs::write(&tmp, text).and_then(|_| std::fs::rename(&tmp, &path)).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn domains_keeps_only_plain_domains() {
        let list = "# Title: ads\n\nads.example.com\r\n  pop.example \n*.wild.example\n404: Not Found\nlocalhost\n<html>a.b</html>\n";
        assert_eq!(domains(list).collect::<Vec<_>>(), ["ads.example.com", "pop.example"]);
    }
}
