#!/bin/bash
# Pluck installer for Mac. Paste this into Terminal:
#
#   curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/main/install.sh | bash
#
# What it does:
#   1. Puts Pluck in ~/Pluck (or updates it there).
#   2. Adds the small Messages helper, so Pluck can catch codes sent by text and read the Mail app.
#   3. Tells your Chromium browsers (Chrome, Brave, Edge, Arc…) where that helper is.
#   4. Opens Chrome's extensions page and shows you the last three clicks.
# It doesn't change anything else on your Mac, and needs no password.
#
# Got Pluck from the Chrome Web Store? Then only the Messages helper is needed:
#
#   curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/main/install.sh | bash -s -- --helper-only
#
# Run it again any time to update Pluck. To remove everything it added:
#
#   curl -fsSL https://raw.githubusercontent.com/germanndarian/pluck/main/install.sh | bash -s -- --uninstall

set -euo pipefail

main() {
  local repo="germanndarian/pluck"
  # The extensions that may talk to the Messages helper: Pluck loaded from its folder (its ID is
  # fixed by the "key" in manifest.json) and Pluck from the Chrome Web Store.
  local dev_id="lhfcjmeiekjabacidebgfmmnbofoknah"
  local store_id="jaeekghajdblpjgfnhdadpnacinacckc" # Pluck in the Chrome Web Store
  # Downloads come from this one release, and the Messages helper has to match this SHA-256
  # before it's installed. Making a release? Update both lines (see the README).
  local release="v1.4.1"
  local helper_sha256="95e20618d4ae809575846a543d1ccf53e192dc97b714d795a8bc7105bcaf1e56"
  local dest="${PLUCK_DIR:-$HOME/Pluck}"
  local no_open="${PLUCK_NO_OPEN:-}"
  local helper_only=""
  [[ "${1:-}" == "--helper-only" ]] && helper_only=1

  local b=$'\033[1m' d=$'\033[2m' g=$'\033[32m' c=$'\033[36m' r=$'\033[31m' x=$'\033[0m'
  step() { printf "  %s→%s %s\n" "$c" "$x" "$1"; }
  ok() { printf "  %s✓%s %s\n" "$g" "$x" "$1"; }
  note() { printf "  %s%s%s\n" "$d" "$1" "$x"; }
  fail() { printf "\n  %s✗ %s%s\n\n" "$r" "$1" "$x" >&2; exit 1; }

  printf "\n  %sPluck%s %s· verification codes, caught mid-air%s\n\n" "$b" "$x" "$d" "$x"

  [[ "$(uname -s)" == "Darwin" ]] || fail "This installer is for Mac. For other computers: https://github.com/$repo#install"

  if [[ "${1:-}" == "--uninstall" ]]; then
    if [[ -f "$dest/manifest.json" ]] && is_ours "$dest"; then
      rm -rf "$dest"
      ok "Removed $dest"
    elif is_ours "$dest"; then
      rm -rf "$dest/helper"
      rmdir "$dest" 2>/dev/null || true
      ok "Removed the Messages helper from $dest"
    fi
    find "$HOME/Library/Application Support" -maxdepth 4 -path "*NativeMessagingHosts/com.pluck.messages.json" -delete 2>/dev/null || true
    ok "Disconnected the Messages helper from your browsers"
    printf "\n  Two things only you can do:\n"
    printf "   %s1%s  In Chrome, open %schrome://extensions%s and click %sRemove%s on Pluck.\n" "$g" "$x" "$b" "$x" "$b" "$x"
    printf "   %s2%s  In System Settings → Privacy & Security → Full Disk Access, remove %spluck-messages%s.\n\n" "$g" "$x" "$b" "$x"
    return 0
  fi

  # Never overwrite a folder that isn't Pluck's.
  local updating=""
  if [[ -f "$dest/manifest.json" ]]; then
    is_ours "$dest" || fail "$dest exists and isn't Pluck. Move it away, or run with PLUCK_DIR=/another/folder."
    updating=1
  elif is_ours "$dest"; then
    updating=1 # an earlier --helper-only install
  elif [[ -d "$dest" && -n "$(ls -A "$dest")" ]]; then
    fail "$dest exists and isn't Pluck. Move it away, or run with PLUCK_DIR=/another/folder."
  fi

  work="$(mktemp -d)" # global, so the cleanup below can still see it when the script ends
  trap 'rm -rf "$work"' EXIT

  # Use the files next to this script when run from a copy of the repo, else download the release.
  # --helper-only needs none of them.
  local here="" src="" local_mode=""
  if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
    here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  fi
  if [[ -n "$here" && -f "$here/manifest.json" ]]; then
    src="$here"
    local_mode=1
    step "Using the Pluck files in $here"
  elif [[ -z "$helper_only" ]]; then
    step "Downloading Pluck ($release)…"
    curl -fsSL "https://github.com/$repo/archive/refs/tags/$release.tar.gz" | tar -xz -C "$work" \
      || fail "The download didn't work. Check your internet connection and try again."
    src="$(find "$work" -mindepth 1 -maxdepth 1 -type d | head -1)"
  fi

  # The Messages helper, fetched before anything on this Mac changes. From a copy of the repo on a
  # Mac with Xcode it's built from that copy. Otherwise it's downloaded from the release and has to
  # match its SHA-256: if it doesn't, the installer stops and installs nothing.
  step "Getting the Messages helper (for codes sent by text, and for the Mail app)…"
  local new_helper=""
  if [[ -n "$local_mode" ]] && command -v swiftc >/dev/null 2>&1 \
     && bash "$src/helper/build.sh" "$work/pluck-messages" >/dev/null 2>&1; then
    new_helper="$work/pluck-messages"
  elif curl -fsSL "https://github.com/$repo/releases/download/$release/pluck-messages" -o "$work/pluck-messages" 2>/dev/null; then
    [[ "$(shasum -a 256 "$work/pluck-messages" | cut -d' ' -f1)" == "$helper_sha256" ]] \
      || fail "The downloaded Messages helper doesn't match its checksum, so nothing was installed. Please report it: https://github.com/$repo/issues"
    new_helper="$work/pluck-messages"
  fi

  # 1. The extension's own files (not the tests, pictures or helper source).
  #    The helper folder is kept until a new helper is in place.
  #    Skipped with --helper-only: the Chrome Web Store keeps the extension up to date.
  mkdir -p "$dest"
  if [[ -z "$helper_only" ]]; then
    find "$dest" -mindepth 1 -maxdepth 1 ! -name helper -exec rm -rf {} +
    cp -R "$src"/manifest.json "$src"/*.js "$src"/*.html "$src"/*.css "$src"/icons "$dest/"
    ok "Pluck is in $dest"
  fi

  # 2. Put the helper in place.
  local helper="$dest/helper/pluck-messages"
  mkdir -p "$dest/helper"
  if [[ -n "$new_helper" ]]; then
    mv -f "$new_helper" "$helper"
    chmod +x "$helper"
    xattr -d com.apple.quarantine "$helper" 2>/dev/null || true
    ok "Messages helper ready"
  elif [[ -x "$helper" ]]; then
    note "Couldn't download a new Messages helper, so the one you have stays."
  else
    note "Couldn't get the Messages helper. Gmail codes work anyway; run this again later for texts and the Mail app."
  fi

  # 3. Tell every installed Chromium browser where the helper is.
  local lib="$HOME/Library/Application Support" registered=0 browser
  local host_json
  local origins="\"chrome-extension://$dev_id/\""
  [[ -n "$store_id" ]] && origins="$origins, \"chrome-extension://$store_id/\""
  host_json=$(printf '{\n  "name": "com.pluck.messages",\n  "description": "Pluck: reads verification codes from Messages",\n  "path": "%s",\n  "type": "stdio",\n  "allowed_origins": [%s]\n}\n' "$helper" "$origins")
  for browser in "Google/Chrome" "Google/Chrome Beta" "Google/Chrome Canary" "Chromium" \
                 "BraveSoftware/Brave-Browser" "Microsoft Edge" "Arc/User Data" "Vivaldi"; do
    if [[ -d "$lib/$browser" ]]; then
      mkdir -p "$lib/$browser/NativeMessagingHosts"
      printf '%s' "$host_json" > "$lib/$browser/NativeMessagingHosts/com.pluck.messages.json"
      registered=$((registered + 1))
    fi
  done
  if [[ $registered -eq 0 ]]; then
    mkdir -p "$lib/Google/Chrome/NativeMessagingHosts"
    printf '%s' "$host_json" > "$lib/Google/Chrome/NativeMessagingHosts/com.pluck.messages.json"
  fi
  ok "Browser connected to the helper"

  # 4. What's left: three clicks in Chrome (or nothing, with --helper-only).
  if [[ -n "$helper_only" ]]; then
    printf "\n  %sDone.%s Go back to Pluck's welcome page in Chrome: the steps for texts and the Mail app tick themselves off.\n\n" "$b" "$x"
    return 0
  fi
  if [[ -n "$updating" ]]; then
    printf "\n  %sUpdated.%s In Chrome, open %schrome://extensions%s and click the ↻ arrow on Pluck.\n\n" "$b" "$x" "$b" "$x"
    if [[ -z "$no_open" ]]; then open_extensions_page; fi
    return 0
  fi

  if [[ -z "$no_open" ]]; then printf '%s' "$dest" | pbcopy; fi
  printf "\n  %sAlmost done. Add Pluck to Chrome:%s\n\n" "$b" "$x"
  printf "   %s1%s  In the Chrome tab that just opened, switch on %sDeveloper mode%s (top right).\n" "$g" "$x" "$b" "$x"
  printf "   %s2%s  Click %sLoad unpacked%s.\n" "$g" "$x" "$b" "$x"
  printf "   %s3%s  Press %s⌘ ⇧ G%s, then %s⌘ V%s, then %sReturn%s, then click %sSelect%s.\n" "$g" "$x" "$b" "$x" "$b" "$x" "$b" "$x" "$b" "$x"
  note "     (Pluck's folder, $dest, is already copied for you.)"
  printf "\n  Pluck then opens a welcome page that walks you through the rest.\n\n"
  if [[ -z "$no_open" ]]; then open_extensions_page; fi
  return 0
}

# True when the folder holds Pluck: the extension, or only its helper.
is_ours() {
  { [[ -f "$1/manifest.json" ]] && grep -q '"name": "Pluck"' "$1/manifest.json"; } || [[ -f "$1/helper/pluck-messages" ]]
}

open_extensions_page() {
  if [[ -d "/Applications/Google Chrome.app" ]]; then
    open -a "Google Chrome" "chrome://extensions" 2>/dev/null || true
  fi
}

main "$@"
