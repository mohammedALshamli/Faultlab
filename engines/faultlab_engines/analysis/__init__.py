"""Analysis engine scaffold (Docker/CI validation, minimal-cost VPS sizing, migration readiness)."""

from faultlab_engines.models import EngineJobRequest, Finding


def run_analysis_scaffold(req: EngineJobRequest) -> list[Finding]:
    _ = req
    return []
