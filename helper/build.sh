#!/bin/bash
# Builds the Messages helper as one file that runs on both Apple Silicon and Intel Macs.
# Needs Xcode. Most people never run this: the installer downloads a ready-made copy.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:-$here/build/pluck-messages}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$(dirname "$out")"
for arch in arm64 x86_64; do
  swiftc -O -suppress-warnings -target "$arch-apple-macos12" "$here/messages-host.swift" -o "$work/$arch"
done
lipo -create "$work/arm64" "$work/x86_64" -o "$out"
codesign --force --sign - "$out" # ad-hoc signature, required to run on Apple Silicon
echo "Built $out"
