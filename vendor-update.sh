#!/usr/bin/env bash
# Re-syncs all (or selected) vendored local cloud emulators under vendor/ to their
# latest upstream release tags, strips nested .git directories, prunes non-source
# files (>10 MB / caches / node_modules / target), updates vendor/VERSIONS.json &
# vendor/PRUNED_LOG.json, and prints exactly what changed. NEVER runs automatically in CI.
#
# Usage:
#   ./vendor-update.sh                        # Update all 7 tools to latest release tags
#   ./vendor-update.sh --pinned               # Re-sync to exact pinned tags in vendor/VERSIONS.json
#   ./vendor-update.sh floci-az floci         # Update specific tool(s) to latest release tag
#   ./vendor-update.sh --full-aws aws-emulator # Full 463-crate aws-emulator checkout (>2 GB / 100 GB build disk)

set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="--latest"
EXTRA_FLAGS=()
TARGETS=()
for arg in "$@"; do
  if [ "$arg" = "--pinned" ]; then
    MODE=""
  elif [ "$arg" = "--full-aws" ]; then
    EXTRA_FLAGS+=("--full-aws")
  else
    TARGETS+=("$arg")
  fi
done

CMD=(python3 scripts/vendor_sync.py)
if [ -n "$MODE" ]; then
  CMD+=("$MODE")
fi
if [ "${#EXTRA_FLAGS[@]}" -gt 0 ]; then
  CMD+=("${EXTRA_FLAGS[@]}")
fi
if [ "${#TARGETS[@]}" -gt 0 ]; then
  CMD+=(--only "${TARGETS[@]}")
fi

"${CMD[@]}"

echo ""
echo "=== Vendored Changes Summary (git status / diff --stat) ==="
git status -s vendor/
git diff --stat vendor/VERSIONS.json vendor/PRUNED_LOG.json
