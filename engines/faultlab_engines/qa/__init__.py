"""QA engine scaffold (Pytest, Playwright-Python, resource-aware QA checks)."""

from faultlab_engines.models import EngineJobRequest, Finding


def run_qa_scaffold(req: EngineJobRequest) -> list[Finding]:
    _ = req
    return []
