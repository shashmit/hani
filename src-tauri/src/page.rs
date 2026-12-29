//! Reads a web page for the link add line. A web view may not read other sites' pages (most
//! refuse cross-origin requests), so the page is fetched here, with the system's own `curl`:
//! macOS and Windows both ship it, and it follows the system's certificates.

use std::io::{self, Read};
use std::process::{Command, Stdio};

/// Everything a preview needs sits near the top of a page.
const KEEP: u64 = 1_000_000;

#[derive(serde::Serialize)]
pub struct Page {
  /// Where the address led in the end.
  pub url: String,
  pub content_type: String,
  pub text: String,
}

pub fn read(url: &str) -> Result<Page, String> {
  let lower = url.to_ascii_lowercase();
  if !(lower.starts_with("https://") || lower.starts_with("http://")) || url.chars().any(char::is_control) {
    return Err("not a web address".into());
  }
  let mut curl = Command::new(if cfg!(target_os = "macos") { "/usr/bin/curl" } else { "curl" });
  // -q comes first: it leaves the user's own curl settings out of this.
  curl.args(["-q", "--silent", "--location", "--fail", "--globoff", "--compressed"]);
  // Web addresses only, also after a redirect.
  curl.args(["--proto", "=http,https", "--proto-redir", "=http,https", "--max-redirs", "8"]);
  curl.args(["--connect-timeout", "6", "--max-time", "10", "--max-filesize", "10000000"]);
  curl.args(["--user-agent", "Mozilla/5.0 (compatible; LinkPreview/1.0)"]);
  curl.args(["--header", "Accept: text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"]);
  curl.args(["--write-out", "%{stderr}%{content_type}\n%{url_effective}"]);
  curl.args(["--url", url]);
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    curl.creation_flags(0x0800_0000); // no console window
  }
  let mut child = curl
    .stdin(Stdio::null())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .spawn()
    .map_err(|e| e.to_string())?;

  let mut out = child.stdout.take().ok_or("no output")?;
  let mut body = Vec::new();
  let got = out.by_ref().take(KEEP).read_to_end(&mut body).and_then(|_| io::copy(&mut out, &mut io::sink()));
  let end = child.wait_with_output().map_err(|e| e.to_string())?;
  got.map_err(|e| e.to_string())?;
  if !end.status.success() {
    return Err(format!("the page could not be read ({})", end.status));
  }

  let facts = String::from_utf8_lossy(&end.stderr);
  let (content_type, landed) = facts.split_once('\n').unwrap_or((&facts, url));
  Ok(Page {
    url: landed.trim().into(),
    content_type: content_type.trim().into(),
    text: String::from_utf8_lossy(&body).into_owned(),
  })
}
