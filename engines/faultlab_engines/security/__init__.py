"""Security engine scaffold (Checkov, Ansible, FortiGate analysis, AI/MCP checks)."""

from faultlab_engines.models import EngineJobRequest, Finding


def run_security_scaffold(req: EngineJobRequest) -> list[Finding]:
    _ = req
    return []
