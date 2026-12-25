"""Module 3: Real GitHub / Git pinned-commit intake & stack discovery."""

from __future__ import annotations

import os
import re
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

_SKIP_DIRS = {
    ".git",
    "node_modules",
    ".venv",
    "venv",
    "target",
    "dist",
    "build",
    "__pycache__",
    ".pytest_cache",
}
_MAX_SCAN_FILES = 120
_MAX_FILE_BYTES = 256 * 1024


@dataclass
class ClonedRepoInspection:
    commit_sha: str | None
    source_mode: str
    temp_dir: tempfile.TemporaryDirectory[str] | None
    repo_root: Path | None
    dockerfile_content: str
    ci_workflow_content: str
    terraform_content: str
    files: dict[str, str] = field(default_factory=dict)
    detected_files: list[str] = field(default_factory=list)
    languages: list[str] = field(default_factory=list)
    frameworks: list[str] = field(default_factory=list)
    databases: list[str] = field(default_factory=list)
    has_dockerfile: bool = False
    has_docker_compose: bool = False
    has_ci: bool = False
    has_terraform: bool = False
    clone_duration_ms: int = 0

    def cleanup(self) -> None:
        if self.temp_dir is not None:
            self.temp_dir.cleanup()
            self.temp_dir = None


def _run_git(args: list[str], cwd: Path | None = None, timeout: int = 60) -> str:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd) if cwd else None,
        env=env,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout).strip()
        raise RuntimeError(f"git {' '.join(args)} failed (exit {proc.returncode}): {err}")
    return proc.stdout.strip()


def clone_pinned_repository(
    repo_url: str,
    branch: str = "main",
    commit_sha: str | None = None,
) -> tuple[tempfile.TemporaryDirectory[str], Path, str]:
    """Clones a git repository and checks out either an exact commit SHA or branch HEAD."""
    tmp = tempfile.TemporaryDirectory(prefix="faultlab_intake_")
    target = Path(tmp.name) / "repo"
    try:
        if commit_sha and commit_sha.strip():
            # Full clone or fetch specific SHA so checkout is exact and verifiable
            _run_git(["clone", "--no-checkout", repo_url, str(target)], timeout=60)
            _run_git(["checkout", "--detach", commit_sha.strip()], cwd=target, timeout=30)
        else:
            _run_git(
                ["clone", "--depth", "1", "--branch", branch, repo_url, str(target)],
                timeout=60,
            )
        resolved_sha = _run_git(["rev-parse", "HEAD"], cwd=target, timeout=15)
        return tmp, target, resolved_sha
    except Exception:
        tmp.cleanup()
        raise


def detect_stack_from_files(
    repo_url: str,
    files: dict[str, str],
    dockerfile: str,
    ci_yaml: str,
    terraform: str,
) -> tuple[list[str], list[str], list[str], bool, bool, bool, bool]:
    """Detects languages, frameworks, databases, and infra manifests from real repository files."""
    lower_names = {name.lower() for name in files}
    combined_manifest = "\n".join(
        [
            repo_url,
            dockerfile,
            ci_yaml,
            terraform,
            *(
                content
                for name, content in files.items()
                if any(
                    name.lower().endswith(ext)
                    for ext in (
                        "package.json",
                        "pyproject.toml",
                        "requirements.txt",
                        "cargo.toml",
                        "go.mod",
                        ".yml",
                        ".yaml",
                        ".tf",
                        "dockerfile",
                        ".env.example",
                    )
                )
            ),
        ]
    ).lower()

    languages: list[str] = []
    if (
        any(n.endswith("cargo.toml") or n.endswith(".rs") for n in lower_names)
        or "cargo " in combined_manifest
        or "from rust" in combined_manifest
    ):
        languages.append("Rust")
    if (
        any(n.endswith(("pyproject.toml", "requirements.txt", ".py")) for n in lower_names)
        or "pytest" in combined_manifest
        or "from python" in combined_manifest
        or "pip install" in combined_manifest
    ):
        languages.append("Python")
    if (
        any(n.endswith(("package.json", ".ts", ".tsx", ".js", ".jsx")) for n in lower_names)
        or "npm " in combined_manifest
        or "from node" in combined_manifest
    ):
        languages.append("Node.js")
    if (
        any(n.endswith(("go.mod", ".go")) for n in lower_names)
        or re.search(r"\bgo\s+(build|test)\b", combined_manifest)
        or "from golang" in combined_manifest
    ):
        languages.append("Go")
    if not languages:
        languages.append("Generic Container")

    frameworks: list[str] = []
    fw_rules = [
        ("React", r'"react"|from\s+["\']react["\']'),
        ("Next.js", r'"next"'),
        ("Vite", r'"vite"'),
        ("Express", r'"express"'),
        ("FastAPI", r"\bfastapi\b"),
        ("Django", r"\bdjango\b"),
        ("Flask", r"\bflask\b"),
        ("Axum", r"\baxum\b"),
        ("TailwindCSS", r"tailwindcss"),
    ]
    for fw_name, pattern in fw_rules:
        if re.search(pattern, combined_manifest):
            frameworks.append(fw_name)

    databases: list[str] = []
    db_rules = [
        ("PostgreSQL", r"\b(postgres|postgresql|psycopg|pg_dump|asyncpg|sqlx.*postgres)\b"),
        ("SQLite", r"\b(sqlite|rusqlite|sqlite3)\b"),
        ("Redis", r"\b(redis|ioredis)\b"),
        ("MongoDB", r"\b(mongo|mongodb|mongoose|pymongo)\b"),
        ("MySQL", r"\b(mysql|mariadb|pymysql)\b"),
    ]
    for db_name, pattern in db_rules:
        if re.search(pattern, combined_manifest):
            databases.append(db_name)

    has_dockerfile = bool(dockerfile.strip()) or any(
        Path(n).name.lower().startswith("dockerfile") for n in lower_names
    )
    has_docker_compose = any(
        "docker-compose" in n or Path(n).name.lower() in {"compose.yml", "compose.yaml"}
        for n in lower_names
    )
    has_ci = bool(ci_yaml.strip()) or any(
        ".github/workflows/" in n.replace("\\", "/") for n in lower_names
    )
    has_terraform = bool(terraform.strip()) or any(n.endswith(".tf") for n in lower_names)

    return (
        languages,
        frameworks,
        databases,
        has_dockerfile,
        has_docker_compose,
        has_ci,
        has_terraform,
    )


def inspect_cloned_directory(
    root: Path,
    repo_url: str,
    commit_sha: str,
    temp_dir: tempfile.TemporaryDirectory[str] | None,
    clone_duration_ms: int,
    dockerfile_override: str | None = None,
    ci_override: str | None = None,
    terraform_override: str | None = None,
) -> ClonedRepoInspection:
    files: dict[str, str] = {}
    detected_files: list[str] = []
    dockerfile_parts: list[str] = []
    ci_parts: list[str] = []
    tf_parts: list[str] = []

    for current, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in _SKIP_DIRS)
        for fname in sorted(filenames):
            if len(files) >= _MAX_SCAN_FILES:
                break
            fpath = Path(current) / fname
            rel = fpath.relative_to(root).as_posix()
            detected_files.append(rel)
            try:
                if fpath.stat().st_size > _MAX_FILE_BYTES:
                    continue
                text = fpath.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            files[rel] = text

            lower_rel = rel.lower()
            if fname.lower() == "dockerfile" or fname.lower().endswith(".dockerfile"):
                dockerfile_parts.append(text)
            if ".github/workflows/" in lower_rel and lower_rel.endswith((".yml", ".yaml")):
                ci_parts.append(text)
            if lower_rel.endswith(".tf"):
                tf_parts.append(text)

    dockerfile_content = (
        dockerfile_override if dockerfile_override else "\n\n".join(dockerfile_parts)
    )
    ci_content = ci_override if ci_override else "\n\n".join(ci_parts)
    tf_content = terraform_override if terraform_override else "\n\n".join(tf_parts)

    (
        languages,
        frameworks,
        databases,
        has_dockerfile,
        has_docker_compose,
        has_ci,
        has_terraform,
    ) = detect_stack_from_files(repo_url, files, dockerfile_content, ci_content, tf_content)

    return ClonedRepoInspection(
        commit_sha=commit_sha,
        source_mode="git_clone_pinned",
        temp_dir=temp_dir,
        repo_root=root,
        dockerfile_content=dockerfile_content,
        ci_workflow_content=ci_content,
        terraform_content=tf_content,
        files=files,
        detected_files=detected_files[:60],
        languages=languages,
        frameworks=frameworks,
        databases=databases,
        has_dockerfile=has_dockerfile,
        has_docker_compose=has_docker_compose,
        has_ci=has_ci,
        has_terraform=has_terraform,
        clone_duration_ms=clone_duration_ms,
    )
