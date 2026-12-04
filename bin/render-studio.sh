#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
export STUDIO_HOSTED_FULL=true
export STUDIO_STAGING_PREVIEWS=true
export STUDIO_GH="$root/.render-bin/gh"
export GH_TOKEN="${STUDIO_ACTIONS_TOKEN:-}"
export STUDIO_HOME="${STUDIO_HOME:-/tmp/ai-org-full-studio}"
export STUDIO_WORKSPACE="${STUDIO_WORKSPACE:-/tmp/ai-org-products}"
mkdir -p "$STUDIO_HOME" "$STUDIO_WORKSPACE"
chmod 700 "$STUDIO_HOME" "$STUDIO_WORKSPACE"
product="$STUDIO_WORKSPACE/parent-plus"
if [[ ! -d "$product/.git" ]]; then
  git clone --depth 1 --single-branch https://github.com/appsworld2027/Parent-plus-.git "$product"
fi
export STUDIO_CONFIG="$STUDIO_HOME/render-config.json"
STUDIO_PRODUCT_DIR="$product" node --input-type=module - <<'JS'
import { writeFileSync } from "node:fs";
writeFileSync(process.env.STUDIO_CONFIG, JSON.stringify({
  defaultProductId: "parent-plus",
  products: [{
    id: "parent-plus", name: "Parent Plus", repo: "appsworld2027/Parent-plus-",
    dir: process.env.STUDIO_PRODUCT_DIR, productionUrl: "https://parent-plus-varcel.vercel.app",
    backlog: "docs/product/BACKLOG.md",
    prototypes: ["founders/prototypes/ParentPlus_Coach_Tutor_App.html", "founders/prototypes/Parent_Plus_Aurora.html"],
  }],
}), { mode: 0o600 });
JS
exec node "$root/server/server.mjs"
