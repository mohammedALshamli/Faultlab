#!/usr/bin/env bash
set -euo pipefail

echo "Hydrating all 7 pinned FaultLab vendored emulator repositories (shallow full source)..."
git submodule update --init --depth 1

python3 - <<'PY'
import json, pathlib, subprocess

manifest = json.loads(pathlib.Path("vendor/VERSIONS.json").read_text(encoding="utf-8"))
for tool in manifest["tools"]:
    path = pathlib.Path(tool["vendor_path"])
    if not (path / ".git").exists():
        raise SystemExit(f"Missing hydrated submodule at {path}")
    actual = subprocess.check_output(["git", "-C", str(path), "rev-parse", "HEAD"], text=True).strip()
    expected = tool["commit_sha"]
    if actual != expected:
        raise SystemExit(f"SHA mismatch for {tool['id']}: actual={actual} expected={expected}")
    print(f"OK {tool['id']:16s} @ {tool['release_tag']} ({actual[:12]})")
PY
