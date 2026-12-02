#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --no-audit --no-fund --ignore-scripts=false
mkdir -p .render-bin
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
curl --fail --silent --show-error --location --max-time 60 'https://github.com/cli/cli/releases/download/v2.106.0/gh_2.106.0_linux_amd64.tar.gz' --output "$tmp/gh.tar.gz"
printf '%s  %s\n' a476449fa9625413c54a3734eded62e9e480e49f421ff08e7f3b3879c059a033 "$tmp/gh.tar.gz" | sha256sum --check --status
tar -xzf "$tmp/gh.tar.gz" -C "$tmp" gh_2.106.0_linux_amd64/bin/gh
install -m 755 "$tmp/gh_2.106.0_linux_amd64/bin/gh" .render-bin/gh
