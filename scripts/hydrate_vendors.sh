#!/usr/bin/env bash
# Compatibility wrapper: all 7 emulators now live as full vendored source trees under vendor/.
# Use ./vendor-update.sh --pinned to re-sync to pinned versions, or ./vendor-update.sh for latest.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec "$ROOT_DIR/vendor-update.sh" --pinned "$@"
