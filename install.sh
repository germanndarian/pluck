#!/bin/bash
# Swoop installer for Mac. Paste this into Terminal:
#
#   curl -fsSL https://raw.githubusercontent.com/germanndarian/swoop/main/install.sh | bash
#
# What it does:
#   1. Puts Swoop in ~/Swoop (or updates it there).
#   2. Adds the small Messages helper, so Swoop can catch codes sent by text.
#   3. Tells your Chromium browsers (Chrome, Brave, Edge, Arc…) where that helper is.
#   4. Opens Chrome's extensions page and shows you the last three clicks.
# It doesn't change anything else on your Mac, and needs no password.
#
# Run it again any time to update Swoop. To remove everything it added:
#
#   curl -fsSL https://raw.githubusercontent.com/germanndarian/swoop/main/install.sh | bash -s -- --uninstall

set -euo pipefail

main() {
  local repo="germanndarian/swoop"
  local ext_id="lhfcjmeiekjabacidebgfmmnbofoknah" # fixed by the "key" in manifest.json
  local dest="${SWOOP_DIR:-$HOME/Swoop}"
  local no_open="${SWOOP_NO_OPEN:-}"

  local b=$'\033[1m' d=$'\033[2m' g=$'\033[32m' c=$'\033[36m' r=$'\033[31m' x=$'\033[0m'
  step() { printf "  %s→%s %s\n" "$c" "$x" "$1"; }
  ok() { printf "  %s✓%s %s\n" "$g" "$x" "$1"; }
  note() { printf "  %s%s%s\n" "$d" "$1" "$x"; }
  fail() { printf "\n  %s✗ %s%s\n\n" "$r" "$1" "$x" >&2; exit 1; }

  printf "\n  %sSwoop%s %s· verification codes, caught mid-air%s\n\n" "$b" "$x" "$d" "$x"

  [[ "$(uname -s)" == "Darwin" ]] || fail "This installer is for Mac. For other computers: https://github.com/$repo#install"

  if [[ "${1:-}" == "--uninstall" ]]; then
    if [[ -f "$dest/manifest.json" ]] && grep -q '"name": "Swoop"' "$dest/manifest.json"; then
      rm -rf "$dest"
      ok "Removed $dest"
    fi
    find "$HOME/Library/Application Support" -maxdepth 4 -path "*NativeMessagingHosts/com.swoop.messages.json" -delete 2>/dev/null || true
    ok "Disconnected the Messages helper from your browsers"
    printf "\n  Two things only you can do:\n"
    printf "   %s1%s  In Chrome, open %schrome://extensions%s and click %sRemove%s on Swoop.\n" "$g" "$x" "$b" "$x" "$b" "$x"
    printf "   %s2%s  In System Settings → Privacy & Security → Full Disk Access, remove %sswoop-messages%s.\n\n" "$g" "$x" "$b" "$x"
    return 0
  fi

  # Never overwrite a folder that isn't Swoop's.
  local updating=""
  if [[ -f "$dest/manifest.json" ]]; then
    grep -q '"name": "Swoop"' "$dest/manifest.json" || fail "$dest exists and isn't Swoop. Move it away, or run with SWOOP_DIR=/another/folder."
    updating=1
  elif [[ -d "$dest" && -n "$(ls -A "$dest")" ]]; then
    fail "$dest exists and isn't Swoop. Move it away, or run with SWOOP_DIR=/another/folder."
  fi

  work="$(mktemp -d)" # global, so the cleanup below can still see it when the script ends
  trap 'rm -rf "$work"' EXIT

  # Use the files next to this script when run from a download of the repo, else fetch them.
  local here="" src=""
  if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
    here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  fi
  if [[ -n "$here" && -f "$here/manifest.json" ]]; then
    src="$here"
    step "Using the Swoop files in $here"
  else
    step "Downloading Swoop…"
    curl -fsSL "https://github.com/$repo/archive/refs/heads/main.tar.gz" | tar -xz -C "$work" \
      || fail "The download didn't work. Check your internet connection and try again."
    src="$(find "$work" -mindepth 1 -maxdepth 1 -type d | head -1)"
  fi

  # 1. The extension's own files (not the tests, pictures or helper source).
  #    The helper folder is kept until a new helper is in place.
  mkdir -p "$dest"
  find "$dest" -mindepth 1 -maxdepth 1 ! -name helper -exec rm -rf {} +
  cp -R "$src"/manifest.json "$src"/*.js "$src"/*.html "$src"/*.css "$src"/icons "$dest/"
  ok "Swoop is in $dest"

  # 2. The Messages helper: a ready-made copy, or built from source when this Mac has Xcode.
  local helper="$dest/helper/swoop-messages"
  mkdir -p "$dest/helper"
  step "Adding the Messages helper (for codes sent by text)…"
  fetch_helper() {
    curl -fsSL "https://github.com/$repo/releases/latest/download/swoop-messages" -o "$work/swoop-messages" 2>/dev/null \
      && file "$work/swoop-messages" | grep -q "Mach-O" \
      && mv -f "$work/swoop-messages" "$helper"
  }
  build_helper() {
    command -v swiftc >/dev/null 2>&1 && [[ -f "$src/helper/build.sh" ]] && bash "$src/helper/build.sh" "$helper" >/dev/null 2>&1
  }
  if [[ -n "$here" ]]; then build_helper || fetch_helper || true; else fetch_helper || build_helper || true; fi
  if [[ -x "$helper" ]] || chmod +x "$helper" 2>/dev/null; then
    xattr -d com.apple.quarantine "$helper" 2>/dev/null || true
    ok "Messages helper ready"
  else
    note "Couldn't get the Messages helper. Email codes work anyway; run this again later for texts."
  fi

  # 3. Tell every installed Chromium browser where the helper is.
  local lib="$HOME/Library/Application Support" registered=0 browser
  local host_json
  host_json=$(printf '{\n  "name": "com.swoop.messages",\n  "description": "Swoop: reads verification codes from Messages",\n  "path": "%s",\n  "type": "stdio",\n  "allowed_origins": ["chrome-extension://%s/"]\n}\n' "$helper" "$ext_id")
  for browser in "Google/Chrome" "Google/Chrome Beta" "Google/Chrome Canary" "Chromium" \
                 "BraveSoftware/Brave-Browser" "Microsoft Edge" "Arc/User Data" "Vivaldi"; do
    if [[ -d "$lib/$browser" ]]; then
      mkdir -p "$lib/$browser/NativeMessagingHosts"
      printf '%s' "$host_json" > "$lib/$browser/NativeMessagingHosts/com.swoop.messages.json"
      registered=$((registered + 1))
    fi
  done
  if [[ $registered -eq 0 ]]; then
    mkdir -p "$lib/Google/Chrome/NativeMessagingHosts"
    printf '%s' "$host_json" > "$lib/Google/Chrome/NativeMessagingHosts/com.swoop.messages.json"
  fi
  ok "Browser connected to the helper"

  # 4. What's left: three clicks in Chrome.
  if [[ -n "$updating" ]]; then
    printf "\n  %sUpdated.%s In Chrome, open %schrome://extensions%s and click the ↻ arrow on Swoop.\n\n" "$b" "$x" "$b" "$x"
    if [[ -z "$no_open" ]]; then open_extensions_page; fi
    return 0
  fi

  if [[ -z "$no_open" ]]; then printf '%s' "$dest" | pbcopy; fi
  printf "\n  %sAlmost done. Add Swoop to Chrome:%s\n\n" "$b" "$x"
  printf "   %s1%s  In the Chrome tab that just opened, switch on %sDeveloper mode%s (top right).\n" "$g" "$x" "$b" "$x"
  printf "   %s2%s  Click %sLoad unpacked%s.\n" "$g" "$x" "$b" "$x"
  printf "   %s3%s  Press %s⌘ ⇧ G%s, then %s⌘ V%s, then %sReturn%s, then click %sSelect%s.\n" "$g" "$x" "$b" "$x" "$b" "$x" "$b" "$x" "$b" "$x"
  note "     (Swoop's folder, $dest, is already copied for you.)"
  printf "\n  Swoop then opens a welcome page that walks you through the rest.\n\n"
  if [[ -z "$no_open" ]]; then open_extensions_page; fi
  return 0
}

open_extensions_page() {
  if [[ -d "/Applications/Google Chrome.app" ]]; then
    open -a "Google Chrome" "chrome://extensions" 2>/dev/null || true
  fi
}

main "$@"
