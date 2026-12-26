"""Item 14: Benchmark Workload Library — Google Online Boutique & OpenTelemetry Demo.

Loads real manifests from `benchmarks/` and exposes deterministic smoke, load (k6),
and failure (fault-injection) profiles for repeatable platform benchmarking.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel


def _resolve_benchmarks_dir() -> tuple[Path, Path]:
    env_dir = os.environ.get("FAULTLAB_BENCHMARKS_DIR")
    if env_dir:
        bdir = Path(env_dir).resolve()
        return bdir.parent, bdir
    repo_root = Path(__file__).resolve().parents[2]
    if (repo_root / "benchmarks").is_dir():
        return repo_root, repo_root / "benchmarks"
    app_dir = Path("/app")
    if (app_dir / "benchmarks").is_dir():
        return app_dir, app_dir / "benchmarks"
    return repo_root, repo_root / "benchmarks"


_REPO_ROOT, _BENCHMARKS_DIR = _resolve_benchmarks_dir()


class BenchmarkWorkloadSummary(BaseModel):
    id: str
    name: str
    upstream_repo: str
    license: str
    service_count: int
    languages: list[str]
    available_profiles: list[str]
    manifest_path: str


class BenchmarkProfileDetail(BaseModel):
    workload_id: str
    profile: str  # "smoke" | "load" | "failure"
    target_services: list[str]
    assertions_or_steps: list[str]
    k6_script: str | None = None
    fault_scenarios: list[dict[str, Any]]
    estimated_local_ram_mb: int


def _load_manifest(workload_id: str) -> tuple[Path, dict[str, Any]]:
    path = _BENCHMARKS_DIR / workload_id / "manifest.yaml"
    if not path.is_file():
        raise KeyError(f"Benchmark workload '{workload_id}' not found at {path}")
    data: dict[str, Any] = yaml.safe_load(path.read_text(encoding="utf-8"))
    return path, data


def list_benchmarks() -> list[BenchmarkWorkloadSummary]:
    items: list[BenchmarkWorkloadSummary] = []
    if not _BENCHMARKS_DIR.is_dir():
        return items
    for sub in sorted(_BENCHMARKS_DIR.iterdir()):
        mf = sub / "manifest.yaml"
        if not mf.is_file():
            continue
        data: dict[str, Any] = yaml.safe_load(mf.read_text(encoding="utf-8"))
        items.append(
            BenchmarkWorkloadSummary(
                id=str(data["id"]),
                name=str(data["name"]),
                upstream_repo=str(data["upstream_repo"]),
                license=str(data["license"]),
                service_count=len(data.get("services", [])),
                languages=[str(x) for x in data.get("languages", [])],
                available_profiles=sorted(list((data.get("profiles") or {}).keys())),
                manifest_path=mf.relative_to(_REPO_ROOT).as_posix(),
            )
        )
    return items


def get_benchmark_profile(workload_id: str, profile: str) -> BenchmarkProfileDetail:
    _, data = _load_manifest(workload_id)
    profiles: dict[str, Any] = data.get("profiles") or {}
    key = profile.strip().lower()
    if key not in profiles:
        raise KeyError(
            f"Profile '{profile}' not found for '{workload_id}'. Valid: {sorted(profiles)}"
        )
    prof: dict[str, Any] = profiles[key]
    return BenchmarkProfileDetail(
        workload_id=str(data["id"]),
        profile=key,
        target_services=[str(s) for s in data.get("services", [])],
        assertions_or_steps=[str(x) for x in prof.get("steps", [])],
        k6_script=str(prof["k6_script"]) if prof.get("k6_script") else None,
        fault_scenarios=list(prof.get("fault_scenarios", [])),
        estimated_local_ram_mb=int(prof.get("estimated_local_ram_mb", 512)),
    )
