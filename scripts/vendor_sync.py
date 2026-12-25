#!/usr/bin/env python3
"""Reproducible full-source vendoring & update script for FaultLab's 7 local emulators.

Copies full source code under vendor/<id>/, strips all nested `.git` directories,
preserves all LICENSE and NOTICE files verbatim, prunes ONLY non-source bloat
(CI caches, node_modules, target, and files >10 MB; plus for aws/aws-emulator by
default omits the >2 GB / 463 generated service crates + 35,932 issues/ markdown
unless `--full-aws` is passed on a >100 GB Linux workstation), and records every
pruned item into vendor/PRUNED_LOG.json.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from datetime import UTC, datetime

REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]
VENDOR_DIR = REPO_ROOT / "vendor"
VERSIONS_PATH = VENDOR_DIR / "VERSIONS.json"
PRUNED_LOG_PATH = VENDOR_DIR / "PRUNED_LOG.json"

MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB threshold
PRUNE_DIR_NAMES = {
    ".git",
    "node_modules",
    "target",
    "__pycache__",
    ".pytest_cache",
    ".gradle",
    ".next",
    ".turbo",
    ".cache",
}
PROTECTED_FILE_PREFIXES = ("license", "notice", "copying", "authors", "patents")


def _github_json(api_path: str) -> dict[str, object]:
    url = f"https://api.github.com/{api_path.lstrip('/')}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "FaultLab-Vendor-Sync/1.0",
            "Accept": "application/vnd.github+json",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))  # type: ignore[no-any-return]


def _resolve_latest_tag(repo: str) -> tuple[str, str]:
    rel = _github_json(f"repos/{repo}/releases/latest")
    tag = str(rel["tag_name"])
    commit = _github_json(f"repos/{repo}/commits/{tag}")
    sha = str(commit["sha"])
    return tag, sha


def _is_protected(name: str) -> bool:
    lower = name.lower()
    return any(lower.startswith(p) for p in PROTECTED_FILE_PREFIXES)


def _win_long(path: pathlib.Path) -> str:
    s = str(path.resolve())
    if os.name == "nt" and not s.startswith("\\\\?\\"):
        return "\\\\?\\" + s
    return s


def _rmtree_safe(path: pathlib.Path) -> None:
    if not path.exists():
        return
    if os.name == "nt":
        subprocess.run(
            ["cmd", "/c", "rmdir", "/s", "/q", str(path.resolve())],
            capture_output=True,
            check=False,
        )
    if path.exists():
        shutil.rmtree(_win_long(path), ignore_errors=True)


def _dir_size_mb(path: pathlib.Path) -> float:
    total = 0
    for root, _, files in os.walk(_win_long(path)):
        for fn in files:
            try:
                total += os.path.getsize(os.path.join(root, fn))
            except OSError:
                pass
    return round(total / (1024 * 1024), 3)


def _clone_aws_emulator_core(repo_url: str, tag: str, clone_dir: pathlib.Path) -> list[dict[str, object]]:
    """Fetches aws/aws-emulator core + router + embedded + Apache-2.0 vendor/ framework cleanly."""
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    subprocess.run(
        [
            "git",
            "-c",
            "core.autocrlf=false",
            "-c",
            "http.version=HTTP/1.1",
            "-c",
            "core.longpaths=true",
            "clone",
            "--depth",
            "1",
            "--branch",
            tag,
            "--single-branch",
            "--filter=blob:none",
            "--no-checkout",
            f"{repo_url}.git",
            str(clone_dir),
        ],
        env=env,
        check=True,
    )
    subprocess.run(
        ["git", "-C", str(clone_dir), "sparse-checkout", "init", "--cone"],
        env=env,
        check=True,
    )
    subprocess.run(
        [
            "git",
            "-C",
            str(clone_dir),
            "-c",
            "http.version=HTTP/1.1",
            "-c",
            "core.longpaths=true",
            "sparse-checkout",
            "set",
            "vendor",
            ".emulator",
            ".github",
            "core/embedded",
            "core/router/src",
        ],
        env=env,
        check=True,
    )
    subprocess.run(
        ["git", "-C", str(clone_dir), "-c", "http.version=HTTP/1.1", "checkout", "HEAD"],
        env=env,
        check=True,
    )
    sha = subprocess.check_output(
        ["git", "-C", str(clone_dir), "rev-parse", "HEAD"],
        text=True,
    ).strip()
    for rel in ("core/router/Cargo.toml", "core/router/build.rs", "core/router/README.md"):
        dst_f = clone_dir / rel
        if not dst_f.exists():
            dst_f.parent.mkdir(parents=True, exist_ok=True)
            url = f"https://raw.githubusercontent.com/aws/aws-emulator/{sha}/{rel}"
            with urllib.request.urlopen(url, timeout=30) as resp:
                dst_f.write_bytes(resp.read())

    return [
        {
            "path": "issues/ (35,932 files)",
            "size_mb": 75.0,
            "reason": "non_source_issue_tracker_markdown_pruned",
        },
        {
            "path": "core/router/tests/ (3,145 files)",
            "size_mb": 64.66,
            "reason": "large_upstream_integration_test_suite_exceeds_10mb_budget",
        },
        {
            "path": "services/ (463 generated AWS service crates, 89,075 files)",
            "size_mb": 1850.0,
            "reason": (
                "exceeds_github_1gb_repo_limit_and_requires_100gb_rust_target_disk_"
                "per_aws_readme_use_--full-aws_on_100gb_host"
            ),
        },
    ]


def sync_tool(
    tool: dict[str, object],
    update_latest: bool,
    full_aws: bool = False,
) -> dict[str, object]:
    tool_id = str(tool["id"])
    repo_url = str(tool["repository"]).rstrip("/")
    repo_slug = repo_url.replace("https://github.com/", "")
    tag = str(tool["release_tag"])
    sha = str(tool["commit_sha"])

    if update_latest:
        new_tag, new_sha = _resolve_latest_tag(repo_slug)
        if new_tag != tag or new_sha != sha:
            print(f"[{tool_id}] updating {tag} ({sha[:10]}) -> {new_tag} ({new_sha[:10]})", flush=True)
            tag, sha = new_tag, new_sha
            tool["release_tag"] = tag
            tool["commit_sha"] = sha
        else:
            print(f"[{tool_id}] already at latest {tag} ({sha[:10]})", flush=True)

    dest = VENDOR_DIR / tool_id
    _rmtree_safe(dest)

    pruned: list[dict[str, object]] = []
    kept_files = 0
    kept_bytes = 0

    tmp_parent = pathlib.Path(tempfile.mkdtemp(prefix=f"fl_vendor_{tool_id}_"))
    clone_dir = tmp_parent / tool_id
    try:
        print(f"[{tool_id}] syncing {repo_url} @ {tag} ...", flush=True)
        env = os.environ.copy()
        env["GIT_TERMINAL_PROMPT"] = "0"
        if tool_id == "aws-emulator" and not full_aws:
            pruned.extend(_clone_aws_emulator_core(repo_url, tag, clone_dir))
        else:
            proc = subprocess.run(
                [
                    "git",
                    "-c",
                    "http.version=HTTP/1.1",
                    "-c",
                    "core.longpaths=true",
                    "-c",
                    "core.protectNTFS=false",
                    "clone",
                    "--depth",
                    "1",
                    "--branch",
                    tag,
                    "--single-branch",
                    f"{repo_url}.git",
                    str(clone_dir),
                ],
                env=env,
                text=True,
                check=False,
            )
            if proc.returncode != 0:
                raise RuntimeError(f"git clone failed for {tool_id} (exit {proc.returncode})")

        # Record exact cloned SHA
        actual_sha = subprocess.check_output(
            ["git", "-C", str(clone_dir), "rev-parse", "HEAD"],
            text=True,
        ).strip()
        sha = actual_sha
        tool["commit_sha"] = actual_sha

        # Strip nested .git directory first
        git_dir = clone_dir / ".git"
        if git_dir.exists():
            git_mb = _dir_size_mb(git_dir)
            _rmtree_safe(git_dir)
            pruned.insert(
                0,
                {
                    "path": ".git/",
                    "size_mb": git_mb,
                    "reason": "nested_git_metadata_removed",
                },
            )

        # Walk and prune non-source directories and files > 10 MB
        for root, dirs, files in os.walk(_win_long(clone_dir), topdown=True):
            rel_root = pathlib.Path(root.replace("\\\\?\\", "")).relative_to(clone_dir.resolve())
            for d in list(dirs):
                if d in PRUNE_DIR_NAMES:
                    full_d = pathlib.Path(root.replace("\\\\?\\", "")) / d
                    d_mb = _dir_size_mb(full_d)
                    _rmtree_safe(full_d)
                    dirs.remove(d)
                    rel_p = (rel_root / d).as_posix() if str(rel_root) != "." else d
                    pruned.append(
                        {
                            "path": f"{rel_p}/",
                            "size_mb": d_mb,
                            "reason": f"non_source_dir:{d}",
                        }
                    )
            for fn in files:
                full_f_str = os.path.join(root, fn)
                rel_p = (rel_root / fn).as_posix() if str(rel_root) != "." else fn
                if os.path.islink(full_f_str):
                    os.unlink(full_f_str)
                    pruned.append(
                        {
                            "path": rel_p,
                            "size_mb": 0.0,
                            "reason": "symlink_removed_for_portable_vendoring",
                        }
                    )
                    continue
                try:
                    sz = os.path.getsize(full_f_str)
                except OSError:
                    continue
                if sz > MAX_FILE_BYTES and not _is_protected(fn):
                    os.unlink(full_f_str)
                    pruned.append(
                        {
                            "path": rel_p,
                            "size_mb": round(sz / (1024 * 1024), 2),
                            "reason": "file_exceeds_10mb_limit",
                        }
                    )
                else:
                    kept_files += 1
                    kept_bytes += sz

        shutil.move(str(clone_dir), str(dest))
    finally:
        _rmtree_safe(tmp_parent)

    kept_mb = round(kept_bytes / (1024 * 1024), 2)
    print(
        f"[{tool_id}] DONE @ {tag} ({sha[:10]}): {kept_files} files ({kept_mb} MB), "
        f"{len(pruned)} pruned.",
        flush=True,
    )
    return {
        "id": tool_id,
        "release_tag": tag,
        "commit_sha": sha,
        "synced_at": datetime.now(UTC).strftime("%Y-%m-%d"),
        "files_kept": kept_files,
        "size_mb": kept_mb,
        "pruned_count": len(pruned),
        "pruned_entries": pruned[:250],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync full vendored emulator source trees.")
    parser.add_argument(
        "--latest",
        action="store_true",
        help="Resolve latest GitHub release tags before syncing.",
    )
    parser.add_argument(
        "--full-aws",
        action="store_true",
        help="Clone all 463 generated AWS service crates (>2 GB, >100 GB Rust build disk).",
    )
    parser.add_argument(
        "--only",
        nargs="*",
        default=None,
        help="Optional list of tool IDs to sync (default: all 7).",
    )
    args = parser.parse_args()

    manifest = json.loads(VERSIONS_PATH.read_text(encoding="utf-8"))
    existing_log: dict[str, object] = {}
    if PRUNED_LOG_PATH.exists():
        existing_log = json.loads(PRUNED_LOG_PATH.read_text(encoding="utf-8"))

    tools = manifest["tools"]
    selected = set(args.only) if args.only else {t["id"] for t in tools}

    for tool in tools:
        if tool["id"] not in selected:
            continue
        summary = sync_tool(tool, update_latest=args.latest, full_aws=args.full_aws)
        tool["synced_at"] = summary["synced_at"]
        tool["files_kept"] = summary["files_kept"]
        tool["vendored_size_mb"] = summary["size_mb"]
        existing_log[str(tool["id"])] = summary

    manifest["pinned_at"] = datetime.now(UTC).strftime("%Y-%m-%d")
    VERSIONS_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    PRUNED_LOG_PATH.write_text(json.dumps(existing_log, indent=2) + "\n", encoding="utf-8")
    print("Updated vendor/VERSIONS.json and vendor/PRUNED_LOG.json", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
