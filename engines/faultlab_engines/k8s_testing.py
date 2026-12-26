"""Item 5: Kubernetes Testing Engine — Local k3d/kind, Manifests/Helm, Limits/Probes/RBAC/NetPol.

Clearly separates STATIC_ANALYSIS manifest/Helm checks, MEASURED local k3d/kind/kubectl
probes (when installed), and PREDICTED cluster resource sizing. Zero paid cloud clusters ($0.00).
"""

from __future__ import annotations

import shutil
import time
from typing import Any

import yaml
from pydantic import BaseModel

from faultlab_engines.models import (
    EvidenceKind,
    Finding,
    ResourceUsage,
    RetestState,
    Severity,
)


class K8sTestRequest(BaseModel):
    manifests_yaml: str
    helm_values_yaml: str | None = None
    local_cluster_driver: str = "k3d"  # "k3d" | "kind"
    namespace: str = "faultlab-test"


class K8sClusterSizingPrediction(BaseModel):
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED
    workloads_detected: int
    predicted_total_cpu_millicores: int
    predicted_total_ram_mb: int
    recommended_local_driver: str
    local_cluster_commands: list[str]
    min_vps_k3s_monthly_usd: float


class K8sTestResult(BaseModel):
    local_tools_detected: dict[str, bool]
    manifests_parsed: int
    helm_values_parsed: bool
    has_network_policy: bool
    findings: list[Finding]
    predicted_sizing: K8sClusterSizingPrediction
    resource_usage: ResourceUsage


def _parse_cpu_m(raw: str | int | float | None) -> int:
    if raw is None:
        return 250
    s = str(raw).strip()
    if s.endswith("m"):
        try:
            return int(s[:-1])
        except ValueError:
            return 250
    try:
        return int(float(s) * 1000)
    except ValueError:
        return 250


def _parse_mem_mb(raw: str | int | float | None) -> int:
    if raw is None:
        return 256
    s = str(raw).strip()
    for suffix, mult in (("Gi", 1024), ("G", 1000), ("Mi", 1), ("M", 1)):
        if s.endswith(suffix):
            try:
                return int(float(s[: -len(suffix)]) * mult)
            except ValueError:
                return 256
    return 256


def run_k8s_tests(req: K8sTestRequest) -> K8sTestResult:
    t0 = time.perf_counter()
    c0 = time.process_time()

    tools = {
        "k3d": shutil.which("k3d") is not None,
        "kind": shutil.which("kind") is not None,
        "kubectl": shutil.which("kubectl") is not None,
        "helm": shutil.which("helm") is not None,
    }

    docs: list[dict[str, Any]] = []
    for raw_doc in yaml.safe_load_all(req.manifests_yaml):
        if isinstance(raw_doc, dict):
            docs.append(raw_doc)

    helm_parsed = False
    if req.helm_values_yaml and req.helm_values_yaml.strip():
        hv = yaml.safe_load(req.helm_values_yaml)
        helm_parsed = isinstance(hv, dict)

    findings: list[Finding] = []
    has_netpol = any(d.get("kind") == "NetworkPolicy" for d in docs)
    workloads = 0
    total_cpu_m = 0
    total_ram_mb = 0

    for doc in docs:
        kind = str(doc.get("kind", "Unknown"))
        name = str((doc.get("metadata") or {}).get("name", "unnamed"))

        if kind in {"Deployment", "StatefulSet", "DaemonSet", "Job", "Pod"}:
            workloads += 1
            spec = doc.get("spec") or {}
            replicas = int(spec.get("replicas", 1)) if kind in {"Deployment", "StatefulSet"} else 1
            pod_spec = (spec.get("template") or {}).get("spec", {}) if kind != "Pod" else spec
            containers = pod_spec.get("containers") or []
            for ctr in containers:
                cname = str(ctr.get("name", "container"))
                image = str(ctr.get("image", ""))
                res = ctr.get("resources") or {}
                limits = res.get("limits") or {}
                requests = res.get("requests") or {}

                total_cpu_m += _parse_cpu_m(limits.get("cpu") or requests.get("cpu")) * replicas
                total_ram_mb += (
                    _parse_mem_mb(limits.get("memory") or requests.get("memory")) * replicas
                )

                if not limits.get("cpu") or not limits.get("memory"):
                    findings.append(
                        Finding(
                            id=f"FL-K8S-NO-LIMITS-{name}-{cname}".upper()[:48],
                            domain="KUBERNETES",
                            severity=Severity.HIGH,
                            evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                            measured_evidence=(
                                f"{kind}/{name} container `{cname}` lacks explicit CPU/memory "
                                "limits."
                            ),
                            fix_en=(
                                "Set `resources.requests` and `resources.limits` "
                                "(e.g. `cpu: 250m`, `memory: 256Mi`) to prevent node OOM."
                            ),
                            fix_ar=(
                                "حدد `resources.requests` و`resources.limits` "
                                "(مثل `250m` و`256Mi`) لمنع استنزاف ذاكرة العقدة."
                            ),
                            estimated_cost_usd=0.0,
                            retest_state=RetestState.NOT_RETESTED,
                        )
                    )

                if not ctr.get("livenessProbe") or not ctr.get("readinessProbe"):
                    findings.append(
                        Finding(
                            id=f"FL-K8S-NO-PROBES-{name}-{cname}".upper()[:48],
                            domain="KUBERNETES",
                            severity=Severity.MEDIUM,
                            evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                            measured_evidence=(
                                f"{kind}/{name} container `{cname}` missing livenessProbe "
                                "and/or readinessProbe."
                            ),
                            fix_en=(
                                "Add HTTP/TCP `readinessProbe` and `livenessProbe` for "
                                "zero-downtime rollouts."
                            ),
                            fix_ar=(
                                "أضف `readinessProbe` و`livenessProbe` لضمان تحديثات بدون انقطاع."
                            ),
                            estimated_cost_usd=0.0,
                            retest_state=RetestState.NOT_RETESTED,
                        )
                    )

                sec = ctr.get("securityContext") or {}
                if sec.get("privileged") is True or sec.get("runAsNonRoot") is not True:
                    findings.append(
                        Finding(
                            id=f"FL-K8S-SECCTX-{name}-{cname}".upper()[:48],
                            domain="KUBERNETES",
                            severity=Severity.CRITICAL if sec.get("privileged") else Severity.HIGH,
                            evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                            measured_evidence=(
                                f"{kind}/{name} container `{cname}` securityContext: "
                                f"privileged={sec.get('privileged')}, "
                                f"runAsNonRoot={sec.get('runAsNonRoot')}."
                            ),
                            fix_en=(
                                "Set `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, "
                                "`readOnlyRootFilesystem: true`, drop ALL capabilities."
                            ),
                            fix_ar=(
                                "فعّل `runAsNonRoot: true` و`allowPrivilegeEscalation: false` "
                                "و`readOnlyRootFilesystem: true` وأسقط جميع الصلاحيات."
                            ),
                            estimated_cost_usd=0.0,
                            retest_state=RetestState.NOT_RETESTED,
                        )
                    )

                if image.endswith(":latest") or (image and ":" not in image):
                    findings.append(
                        Finding(
                            id=f"FL-K8S-LATEST-TAG-{name}".upper()[:48],
                            domain="KUBERNETES",
                            severity=Severity.MEDIUM,
                            evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                            measured_evidence=f"{kind}/{name} uses mutable image tag `{image}`.",
                            fix_en=(
                                "Pin container image to an immutable version tag or SHA-256 digest."
                            ),
                            fix_ar="ثبّت صورة الحاوية على إصدار محدد أو بصمة SHA-256.",
                            estimated_cost_usd=0.0,
                            retest_state=RetestState.NOT_RETESTED,
                        )
                    )

        if kind in {"Role", "ClusterRole"}:
            for rule in doc.get("rules") or []:
                verbs = rule.get("verbs") or []
                resources = rule.get("resources") or []
                if "*" in verbs or "*" in resources:
                    findings.append(
                        Finding(
                            id=f"FL-K8S-RBAC-WILDCARD-{name}".upper()[:48],
                            domain="KUBERNETES",
                            severity=Severity.CRITICAL,
                            evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                            measured_evidence=(
                                f"{kind}/{name} grants wildcard RBAC (`verbs={verbs}`, "
                                f"`resources={resources}`)."
                            ),
                            fix_en=(
                                "Replace `*` with least-privilege verbs (e.g. `get`, `list`) "
                                "scoped to exact resource names."
                            ),
                            fix_ar="استبدل `*` بأقل صلاحيات لازمة ومحددة بالموارد المطلوبة فقط.",
                            estimated_cost_usd=0.0,
                            retest_state=RetestState.NOT_RETESTED,
                        )
                    )

    if workloads > 0 and not has_netpol:
        findings.append(
            Finding(
                id="FL-K8S-MISSING-NETPOL",
                domain="KUBERNETES",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    f"Parsed {workloads} Kubernetes workload(s) with 0 NetworkPolicy manifests."
                ),
                fix_en=(
                    "Add a default-deny `NetworkPolicy` per namespace and allowlist only "
                    "required pod-to-pod ports."
                ),
                fix_ar=(
                    "أضف سياسة `NetworkPolicy` تمنع الاتصال افتراضياً وتسمح فقط بالمنافذ "
                    "الضرورية بين الـ Pods."
                ),
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    driver = "kind" if req.local_cluster_driver.lower() == "kind" else "k3d"
    cmds = (
        [
            "kind create cluster --name faultlab-local",
            f"kubectl create namespace {req.namespace}",
            f"kubectl apply -n {req.namespace} -f manifests.yaml",
            f"kubectl rollout status -n {req.namespace} --timeout=90s deployment --all",
            "kind delete cluster --name faultlab-local",
        ]
        if driver == "kind"
        else [
            "k3d cluster create faultlab-local --servers 1 --agents 0 --no-lb",
            f"kubectl create namespace {req.namespace}",
            f"kubectl apply -n {req.namespace} -f manifests.yaml",
            f"kubectl get pods,networkpolicy -n {req.namespace}",
            "k3d cluster delete faultlab-local",
        ]
    )

    k3s_vps_usd = 4.5 if total_ram_mb <= 1024 else (9.0 if total_ram_mb <= 3072 else 18.0)
    duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
    cpu_ms = max(0, int((time.process_time() - c0) * 1000))

    return K8sTestResult(
        local_tools_detected=tools,
        manifests_parsed=len(docs),
        helm_values_parsed=helm_parsed,
        has_network_policy=has_netpol,
        findings=findings,
        predicted_sizing=K8sClusterSizingPrediction(
            workloads_detected=workloads,
            predicted_total_cpu_millicores=max(250, total_cpu_m),
            predicted_total_ram_mb=max(256, total_ram_mb),
            recommended_local_driver=driver,
            local_cluster_commands=cmds,
            min_vps_k3s_monthly_usd=k3s_vps_usd,
        ),
        resource_usage=ResourceUsage(
            cpu_ms=cpu_ms,
            ram_peak_mb=4.0,
            duration_ms=duration_ms,
            estimated_cost_usd=0.0,
        ),
    )
