//! Ad blocking: the Windows on/off switch and the Android block list. Android's WebView runs no extensions, so MainActivity.kt refuses requests to the addresses
//! saved here. The lists are GPLv3, so they are downloaded rather than shipped with the app.
use crate::trakt;
use serde_json::{Value, json};
use std::{collections::BTreeSet, path::PathBuf, time::Duration};

// Pop-up networks, general ads, and AdGuard's list for the Google ad servers the other two leave alone. Pro++ is the strongest
// of HaGeZi's lists that spares what players need: Ultimate also blocks IP lookups and bot checks, which can stop a video.
const LISTS: [&str; 3] = [
    "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/popupads-onlydomains.txt",
    "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/pro.plus-onlydomains.txt",
    "https://adguardteam.github.io/HostlistsRegistry/assets/filter_1.txt",
];

pub const OFF_FILE: &str = "adblock-off";

/// The addresses in a list, from plain lines or AdGuard's `||domain^`. Its `@@||domain^` exceptions come out as `@domain`.
/// Comments and rules that need more than a domain are dropped.
fn domains(list: &str) -> impl Iterator<Item = String> {
    list.lines().map(str::trim).filter_map(|l| {
        let (exception, rule) = l.strip_prefix("@@").map_or(("", l), |r| ("@", r));
        let domain = match rule.strip_prefix("||") {
            Some(r) => r.strip_suffix('|').unwrap_or(r).strip_suffix('^')?,
            None if exception.is_empty() => rule,
            None => return None,
        };
        let plain =
            domain.contains('.') && domain.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'-' | b'_'));
        plain.then(|| format!("{exception}{domain}"))
    })
}

fn path(s: &trakt::State) -> PathBuf {
    s.library_path.with_file_name("adblock.txt")
}

/// How many addresses the saved list has and when it was saved, in seconds. Both are 0 before the first download.
#[tauri::command(async)]
pub fn adblock_info(s: tauri::State<'_, trakt::State>) -> Value {
    let path = path(&s);
    let count = std::fs::read_to_string(&path).map_or(0, |t| t.lines().filter(|l| !l.starts_with('@')).count());
    let updated = std::fs::metadata(&path).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok());
    json!({ "count": count, "updated": updated.map_or(0, |d| d.as_secs()) })
}

#[tauri::command]
pub async fn adblock_update(s: tauri::State<'_, trakt::State>) -> Result<(), String> {
    let mut all = BTreeSet::new();
    for url in LISTS {
        let res =
            s.http.get(url).timeout(Duration::from_secs(120)).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
        let found = domains(&res.text().await.map_err(|e| e.to_string())?).collect::<Vec<_>>();
        // A moved or emptied list must not replace a working one.
        if found.len() < 20_000 {
            return Err("A block list looked wrong, so the old one was kept.".into());
        }
        all.extend(found);
    }
    let path = path(&s);
    let tmp = path.with_extension("tmp");
    let text = all.into_iter().collect::<Vec<_>>().join("\n");
    std::fs::write(&tmp, text).and_then(|_| std::fs::rename(&tmp, &path)).map_err(|e| e.to_string())
}

/// Windows reads this file before it makes the window, because uBlock Origin Lite loads with it. So it counts from the next start.
#[tauri::command(async)]
pub fn adblock_off(s: tauri::State<'_, trakt::State>, off: bool) -> Result<(), String> {
    let path = s.library_path.with_file_name(OFF_FILE);
    if off {
        return std::fs::write(path, "").map_err(|e| e.to_string());
    }
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn domains_reads_plain_and_adguard_lists() {
        let list = "# Title: ads\n\nads.example.com\r\n  pop.example \n*.wild.example\n404: Not Found\nlocalhost\n<html>a.b</html>\n";
        assert_eq!(domains(list).collect::<Vec<_>>(), ["ads.example.com", "pop.example"]);
        let adguard = "! Title\n||ads.example^\n||ad*.example^\n||part.example\n@@||good.example^|\n@@||fine.example^\n@@|odd.example^\n||x.example^$dnstype=A\n";
        assert_eq!(domains(adguard).collect::<Vec<_>>(), ["ads.example", "@good.example", "@fine.example"]);
    }
}
