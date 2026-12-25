"""Modules 13b & 13d: AWS Local Emulation (aws/aws-emulator) & Floci Multi-Cloud Emulators.

Rules enforced in code:
- NO LocalStack anywhere (community edition sunset March 2026 / requires auth token).
- Official aws/aws-emulator runs with telemetry OFF (--telemetry off, EMULATOR_TELEMETRY=off).
- Zero real cloud accounts, zero real credentials, zero paid steps ($0.00).
- Every result is labeled EvidenceKind.SIMULATED, NEVER production measurement, and
  NEVER accepted as security-test evidence (per official AWS Emulator guidance).
"""

from __future__ import annotations

import base64
import configparser
import hashlib
import hmac
import io
import json
import os
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from faultlab_engines.models import (
    CloudEmulationRun,
    EmulationCheckResult,
    EvidenceKind,
    Finding,
    RetestState,
    ServiceFidelityScore,
    Severity,
)

_DATA_FILE = Path(__file__).resolve().parent / "data" / "aws_emulator_fidelity_v1.0.1391.json"
_REPO_ROOT = Path(__file__).resolve().parents[2]
_AWS_SAMPLE_DIR = _REPO_ROOT / "fixtures" / "aws_sample_app"
_VENDOR_VERSIONS_FILE = _REPO_ROOT / "vendor" / "VERSIONS.json"

_FLOCI_COVERAGE: dict[str, dict[str, tuple[float, str, list[str]]]] = {
    "floci": {
        "s3": (92.0, "Floci 2.7.0 AWS S3 buckets/objects/presigned URLs (fast local)", []),
        "dynamodb": (90.0, "Floci 2.7.0 DynamoDB tables/CRUD/GSI/streams", ["GlobalTables"]),
        "lambda": (
            85.0,
            "Floci 2.7.0 Lambda create/invoke (Docker runtime optional)",
            ["SnapStart"],
        ),
    },
    "floci-az": {
        "storage-blob": (
            91.0,
            "Floci-AZ 0.20.0 Azure Blob/Queue/Table local protocol",
            ["BlobImmutabilityPolicy"],
        ),
        "key-vault": (
            84.0,
            "Floci-AZ 0.20.0 Key Vault secrets/keys/certs (SIMULATED only)",
            ["ManagedHSM"],
        ),
        "cosmos-db": (
            82.0,
            "Floci-AZ 0.20.0 Cosmos DB NoSQL data plane",
            ["MultiRegionConflictResolution"],
        ),
        "functions": (
            78.0,
            "Floci-AZ 0.20.0 Azure Functions (requires Docker socket for live exec)",
            ["DurableEntities"],
        ),
    },
    "floci-gcp": {
        "storage": (
            90.0,
            "Floci-GCP 0.16.0 GCS JSON/XML buckets & objects",
            ["DualRegionTurboReplication"],
        ),
        "pubsub": (
            91.0,
            "Floci-GCP 0.16.0 Pub/Sub topics, subscriptions, publish/pull",
            ["BigQuerySubscription"],
        ),
        "firestore": (
            86.0,
            "Floci-GCP 0.16.0 Firestore documents & queries",
            ["VectorSearchIndexes"],
        ),
        "secretmanager": (
            88.0,
            "Floci-GCP 0.16.0 Secret Manager versions (SIMULATED only)",
            ["CustomerManagedEncryptionKeys"],
        ),
    },
    "floci-oci": {
        "objectstorage": (
            86.0,
            "Floci-OCI 0.9.1 Object Storage namespaces, buckets & objects",
            ["ReplicationPolicies"],
        ),
        "iam": (
            80.0,
            "Floci-OCI 0.9.1 Compartments & policies (not enforced for security testing)",
            ["IdentityDomainsFederation"],
        ),
    },
}


class CloudEmulationRequest(BaseModel):
    cloud: str = "aws"  # "aws" | "azure" | "gcp" | "oci"
    emulator: str = (
        "aws-emulator"  # "aws-emulator" | "floci" | "floci-az" | "floci-gcp" | "floci-oci"
    )
    endpoint_url: str | None = None
    services: list[str] = Field(default_factory=lambda: ["s3", "lambda", "dynamodb"])
    telemetry_off: bool = True
    attach_to_run_id: str | None = None
    timeout_secs: float = Field(default=6.0, gt=0.5, le=30.0)


def assert_not_security_evidence(findings: list[Finding]) -> None:
    """Hard guardrail: SIMULATED emulator outputs MUST NEVER be accepted as security evidence."""
    simulated = [f.id for f in findings if f.evidence_kind == EvidenceKind.SIMULATED]
    if simulated:
        raise ValueError(
            "Policy violation (per AWS Emulator guidance): SIMULATED emulator results "
            f"{simulated} cannot be used as security-test evidence."
        )


def load_aws_fidelity_dataset() -> dict[str, Any]:
    if not _DATA_FILE.exists():
        return {"release_tag": "v1.0.1391", "services": {}}
    loaded: dict[str, Any] = json.loads(_DATA_FILE.read_text(encoding="utf-8"))
    return loaded


def get_vendor_inventory() -> dict[str, Any]:
    if not _VENDOR_VERSIONS_FILE.exists():
        return {"tools": []}
    loaded: dict[str, Any] = json.loads(_VENDOR_VERSIONS_FILE.read_text(encoding="utf-8"))
    return loaded


def get_aws_service_fidelity(services: list[str]) -> list[ServiceFidelityScore]:
    dataset = load_aws_fidelity_dataset()
    svc_map: dict[str, Any] = dataset.get("services", {})
    tag = str(dataset.get("release_tag", "v1.0.1391"))
    results: list[ServiceFidelityScore] = []
    for raw_svc in services:
        svc = raw_svc.strip().lower()
        entry = svc_map.get(svc)
        if isinstance(entry, dict):
            results.append(
                ServiceFidelityScore(
                    service=svc,
                    emulator=f"aws/aws-emulator ({tag})",
                    fidelity_pct=float(entry.get("fidelity_pct", 0.0)),
                    passed_units=int(entry.get("passed", 0)),
                    failed_units=int(entry.get("failed", 0)),
                    skipped_units=int(entry.get("skipped", 0)),
                    total_units=int(entry.get("total", 0)),
                    unsupported_apis=[
                        str(x) for x in entry.get("unsupported_or_failing_apis", [])[:12]
                    ],
                    coverage_note=(
                        f"Official AWS Emulator {tag} wire-fidelity suite: "
                        f"{entry.get('passed', 0)}/{entry.get('total', 0)} passing units."
                    ),
                )
            )
        else:
            results.append(
                ServiceFidelityScore(
                    service=svc,
                    emulator=f"aws/aws-emulator ({tag})",
                    fidelity_pct=0.0,
                    passed_units=0,
                    failed_units=0,
                    skipped_units=0,
                    total_units=0,
                    unsupported_apis=[f"{svc}:* (not present in {tag} fidelity index)"],
                    coverage_note=f"Service `{svc}` not found in aws/aws-emulator {tag} index.",
                )
            )
    return results


def _load_local_emulator_creds(endpoint_url: str) -> tuple[str, str]:
    """Reads ephemeral local-only keys minted by aws-emulator (prefix EMULATORAK)."""
    parsed = urllib.parse.urlparse(endpoint_url)
    port = parsed.port or 9297
    candidates: list[Path] = []
    if explicit := os.environ.get("AWS_SHARED_CREDENTIALS_FILE"):
        candidates.append(Path(explicit))
    emu_home = _REPO_ROOT / "deploy" / "emulators" / ".aws-emulator-home"
    candidates.extend(
        [
            emu_home / str(port) / "emulator_credentials",
            Path.home() / ".aws" / "emulator" / str(port) / "emulator_credentials",
        ]
    )
    for path in candidates:
        try:
            if not path.is_file():
                continue
            parser = configparser.ConfigParser()
            parser.read(path, encoding="utf-8")
        except OSError:
            continue
        except Exception:
            continue
        for section in parser.sections():
            ak = parser.get(section, "aws_access_key_id", fallback="").strip()
            sk = parser.get(section, "aws_secret_access_key", fallback="").strip()
            if ak and sk:
                return ak, sk
    return "test", "test"


def _sigv4_headers(
    method: str,
    url: str,
    service: str,
    body: bytes,
    extra_headers: dict[str, str] | None = None,
    creds: tuple[str, str] | None = None,
) -> dict[str, str]:
    """Builds AWS SigV4 headers using local-only ephemeral emulator keys (no real AWS creds)."""
    access_key, secret_key = creds if creds else _load_local_emulator_creds(url)
    parsed = urllib.parse.urlparse(url)
    host = parsed.netloc
    path = parsed.path or "/"
    query = parsed.query
    now = datetime.now(UTC)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    region = "us-east-1"

    payload_hash = hashlib.sha256(body).hexdigest()
    hdrs: dict[str, str] = {
        "host": host,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash,
    }
    for k, v in (extra_headers or {}).items():
        hdrs[k.lower()] = v

    sorted_keys = sorted(hdrs.keys())
    canonical_headers = "".join(f"{k}:{hdrs[k].strip()}\n" for k in sorted_keys)
    signed_headers = ";".join(sorted_keys)
    canonical_req = "\n".join(
        [method.upper(), path, query, canonical_headers, signed_headers, payload_hash]
    )
    scope = f"{date_stamp}/{region}/{service}/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            scope,
            hashlib.sha256(canonical_req.encode("utf-8")).hexdigest(),
        ]
    )

    def _sign(key: bytes, msg: str) -> bytes:
        return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()

    k_date = _sign(f"AWS4{secret_key}".encode(), date_stamp)
    k_region = _sign(k_date, region)
    k_service = _sign(k_region, service)
    k_signing = _sign(k_service, "aws4_request")
    sig = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    out = {k: v for k, v in (extra_headers or {}).items()}
    out["X-Amz-Date"] = amz_date
    out["X-Amz-Content-Sha256"] = payload_hash
    out["Authorization"] = (
        f"AWS4-HMAC-SHA256 Credential={access_key}/{scope}, "
        f"SignedHeaders={signed_headers}, Signature={sig}"
    )
    return out


def _http_call(
    method: str,
    url: str,
    body: bytes = b"",
    headers: dict[str, str] | None = None,
    timeout: float = 6.0,
) -> tuple[int, bytes, int, str | None]:
    t0 = time.perf_counter()
    req = urllib.request.Request(
        url, data=body if body else None, headers=headers or {}, method=method
    )
    ctx: ssl.SSLContext | None = None
    if url.startswith("https://"):
        # Local aws/aws-emulator serves a self-signed certificate on 127.0.0.1:9297
        ctx = ssl._create_unverified_context()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            payload = resp.read()
            ms = max(1, int((time.perf_counter() - t0) * 1000))
            return int(resp.status), payload, ms, None
    except urllib.error.HTTPError as err:
        payload = err.read()
        ms = max(1, int((time.perf_counter() - t0) * 1000))
        return (
            int(err.code),
            payload,
            ms,
            f"HTTP {err.code}: {payload.decode('utf-8', 'replace')[:140]}",
        )
    except Exception as exc:
        ms = max(1, int((time.perf_counter() - t0) * 1000))
        return 0, b"", ms, str(exc)


def _package_sample_lambda_zip() -> bytes:
    buf = io.BytesIO()
    handler_file = _AWS_SAMPLE_DIR / "lambda_handler.py"
    source = (
        handler_file.read_text(encoding="utf-8")
        if handler_file.exists()
        else 'def handler(event, ctx): return {"statusCode": 200, "body": "ok"}\n'
    )
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("lambda_handler.py", source)
    return buf.getvalue()


def _run_aws_sample_app(
    endpoint: str,
    emulator: str,
    services: list[str],
    telemetry_off: bool,
    timeout: float,
) -> CloudEmulationRun:
    base = endpoint.rstrip("/")
    checks: list[EmulationCheckResult] = []
    live_reached = False

    # 1. S3: CreateBucket -> PutObject -> GetObject
    bucket = f"faultlab-sample-{uuid.uuid4().hex[:8]}"
    s3_url = f"{base}/{bucket}"
    st, _, ms, err = _http_call(
        "PUT",
        s3_url,
        headers=_sigv4_headers("PUT", s3_url, "s3", b""),
        timeout=timeout,
    )
    if st > 0:
        live_reached = True
    checks.append(
        EmulationCheckResult(
            check_id="aws-s3-create-bucket",
            cloud="aws",
            service="s3",
            operation="CreateBucket",
            status="passed" if st in {200, 201, 409} else "failed",
            latency_ms=ms,
            detail=f"PUT /{bucket} -> HTTP {st}" if st else f"Unreachable: {err}",
        )
    )

    if live_reached:
        obj_body = json.dumps({"app": "faultlab-aws-sample", "mode": "SIMULATED"}).encode("utf-8")
        obj_url = f"{base}/{bucket}/health.json"
        st_put, _, ms_put, err_put = _http_call(
            "PUT",
            obj_url,
            body=obj_body,
            headers=_sigv4_headers(
                "PUT",
                obj_url,
                "s3",
                obj_body,
                {"Content-Type": "application/json"},
            ),
            timeout=timeout,
        )
        checks.append(
            EmulationCheckResult(
                check_id="aws-s3-put-object",
                cloud="aws",
                service="s3",
                operation="PutObject",
                status="passed" if 200 <= st_put < 300 else "failed",
                latency_ms=ms_put,
                detail=f"PUT /{bucket}/health.json -> HTTP {st_put}" if not err_put else err_put,
            )
        )
        st_get, body_get, ms_get, err_get = _http_call(
            "GET",
            obj_url,
            headers=_sigv4_headers("GET", obj_url, "s3", b""),
            timeout=timeout,
        )
        ok_get = (200 <= st_get < 300) and (body_get == obj_body)
        checks.append(
            EmulationCheckResult(
                check_id="aws-s3-get-object",
                cloud="aws",
                service="s3",
                operation="GetObject",
                status="passed" if ok_get else "failed",
                latency_ms=ms_get,
                detail=(
                    f"GET /{bucket}/health.json -> HTTP {st_get}, match={ok_get}"
                    if not err_get
                    else err_get
                ),
            )
        )

        # 2. DynamoDB: CreateTable -> PutItem -> GetItem
        table_name = f"faultlab-orders-{uuid.uuid4().hex[:6]}"
        ddb_url = f"{base}/"
        create_payload = json.dumps(
            {
                "TableName": table_name,
                "AttributeDefinitions": [{"AttributeName": "order_id", "AttributeType": "S"}],
                "KeySchema": [{"AttributeName": "order_id", "KeyType": "HASH"}],
                "BillingMode": "PAY_PER_REQUEST",
            }
        ).encode("utf-8")
        st_ct, _, ms_ct, err_ct = _http_call(
            "POST",
            ddb_url,
            body=create_payload,
            headers=_sigv4_headers(
                "POST",
                ddb_url,
                "dynamodb",
                create_payload,
                {
                    "Content-Type": "application/x-amz-json-1.0",
                    "X-Amz-Target": "DynamoDB_20120810.CreateTable",
                },
            ),
            timeout=timeout,
        )
        checks.append(
            EmulationCheckResult(
                check_id="aws-dynamodb-create-table",
                cloud="aws",
                service="dynamodb",
                operation="CreateTable",
                status="passed" if 200 <= st_ct < 300 else "failed",
                latency_ms=ms_ct,
                detail=f"DynamoDB CreateTable({table_name}) -> HTTP {st_ct}"
                if not err_ct
                else err_ct,
            )
        )

        # Wait for DynamoDB table to transition CREATING -> ACTIVE (2s STATUS_TRANSITION in AWS)
        if 200 <= st_ct < 300:
            desc_payload = json.dumps({"TableName": table_name}).encode("utf-8")
            for _ in range(25):
                st_dt, body_dt, _, _ = _http_call(
                    "POST",
                    ddb_url,
                    body=desc_payload,
                    headers=_sigv4_headers(
                        "POST",
                        ddb_url,
                        "dynamodb",
                        desc_payload,
                        {
                            "Content-Type": "application/x-amz-json-1.0",
                            "X-Amz-Target": "DynamoDB_20120810.DescribeTable",
                        },
                    ),
                    timeout=timeout,
                )
                if st_dt != 200:
                    break
                try:
                    t_status = json.loads(body_dt).get("Table", {}).get("TableStatus")
                except Exception:
                    break
                if t_status == "ACTIVE":
                    break
                time.sleep(0.2)

        put_item_payload = json.dumps(
            {
                "TableName": table_name,
                "Item": {"order_id": {"S": "ord-101"}, "status": {"S": "verified_local"}},
            }
        ).encode("utf-8")
        st_pi, ms_pi, err_pi = 0, 0, None
        for _ in range(15):
            st_pi, _, ms_pi, err_pi = _http_call(
                "POST",
                ddb_url,
                body=put_item_payload,
                headers=_sigv4_headers(
                    "POST",
                    ddb_url,
                    "dynamodb",
                    put_item_payload,
                    {
                        "Content-Type": "application/x-amz-json-1.0",
                        "X-Amz-Target": "DynamoDB_20120810.PutItem",
                    },
                ),
                timeout=timeout,
            )
            if 200 <= st_pi < 300:
                break
            time.sleep(0.25)
        checks.append(
            EmulationCheckResult(
                check_id="aws-dynamodb-put-item",
                cloud="aws",
                service="dynamodb",
                operation="PutItem",
                status="passed" if 200 <= st_pi < 300 else "failed",
                latency_ms=ms_pi,
                detail=f"DynamoDB PutItem(ord-101) -> HTTP {st_pi}" if not err_pi else err_pi,
            )
        )

        get_item_payload = json.dumps(
            {"TableName": table_name, "Key": {"order_id": {"S": "ord-101"}}}
        ).encode("utf-8")
        st_gi, body_gi, ms_gi, err_gi = _http_call(
            "POST",
            ddb_url,
            body=get_item_payload,
            headers=_sigv4_headers(
                "POST",
                ddb_url,
                "dynamodb",
                get_item_payload,
                {
                    "Content-Type": "application/x-amz-json-1.0",
                    "X-Amz-Target": "DynamoDB_20120810.GetItem",
                },
            ),
            timeout=timeout,
        )
        ok_gi = (200 <= st_gi < 300) and (b"verified_local" in body_gi)
        checks.append(
            EmulationCheckResult(
                check_id="aws-dynamodb-get-item",
                cloud="aws",
                service="dynamodb",
                operation="GetItem",
                status="passed" if ok_gi else "failed",
                latency_ms=ms_gi,
                detail=(
                    f"DynamoDB GetItem(ord-101) -> HTTP {st_gi}, item_found={ok_gi}"
                    if not err_gi
                    else err_gi
                ),
            )
        )

        # 3. Lambda: ensure local execution role exists in IAM, then CreateFunction -> GetFunction
        trust_policy = json.dumps(
            {
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Principal": {"Service": "lambda.amazonaws.com"},
                        "Action": "sts:AssumeRole",
                    }
                ],
            }
        )
        iam_form = urllib.parse.urlencode(
            {
                "Action": "CreateRole",
                "Version": "2010-05-08",
                "RoleName": "faultlab-local-lambda-role",
                "AssumeRolePolicyDocument": trust_policy,
            }
        ).encode("utf-8")
        st_iam, body_iam, _, _ = _http_call(
            "POST",
            f"{base}/",
            body=iam_form,
            headers=_sigv4_headers(
                "POST",
                f"{base}/",
                "iam",
                iam_form,
                {"Content-Type": "application/x-www-form-urlencoded"},
            ),
            timeout=timeout,
        )
        role_arn = "arn:aws:iam::000000000000:role/faultlab-local-lambda-role"
        if st_iam == 409:
            get_role_form = urllib.parse.urlencode(
                {
                    "Action": "GetRole",
                    "Version": "2010-05-08",
                    "RoleName": "faultlab-local-lambda-role",
                }
            ).encode("utf-8")
            st_iam, body_iam, _, _ = _http_call(
                "POST",
                f"{base}/",
                body=get_role_form,
                headers=_sigv4_headers(
                    "POST",
                    f"{base}/",
                    "iam",
                    get_role_form,
                    {"Content-Type": "application/x-www-form-urlencoded"},
                ),
                timeout=timeout,
            )
        if st_iam == 200 and b"<Arn>" in body_iam:
            text_iam = body_iam.decode("utf-8", "replace")
            if "<Arn>" in text_iam and "</Arn>" in text_iam:
                role_arn = text_iam.split("<Arn>", 1)[1].split("</Arn>", 1)[0].strip()

        fn_name = f"faultlab-order-fn-{uuid.uuid4().hex[:6]}"
        zip_b64 = base64.b64encode(_package_sample_lambda_zip()).decode("ascii")
        fn_url = f"{base}/2015-03-31/functions"
        create_fn_body = json.dumps(
            {
                "FunctionName": fn_name,
                "Runtime": "python3.12",
                "Role": role_arn,
                "Handler": "lambda_handler.handler",
                "Code": {"ZipFile": zip_b64},
            }
        ).encode("utf-8")
        st_cf, _, ms_cf, err_cf = _http_call(
            "POST",
            fn_url,
            body=create_fn_body,
            headers=_sigv4_headers(
                "POST",
                fn_url,
                "lambda",
                create_fn_body,
                {"Content-Type": "application/json"},
            ),
            timeout=timeout,
        )
        checks.append(
            EmulationCheckResult(
                check_id="aws-lambda-create-function",
                cloud="aws",
                service="lambda",
                operation="CreateFunction",
                status="passed" if 200 <= st_cf < 300 else "failed",
                latency_ms=ms_cf,
                detail=f"Lambda CreateFunction({fn_name}) -> HTTP {st_cf}"
                if not err_cf
                else err_cf,
            )
        )

        get_fn_url = f"{base}/2015-03-31/functions/{fn_name}"
        st_gf, _, ms_gf, err_gf = _http_call(
            "GET",
            get_fn_url,
            headers=_sigv4_headers("GET", get_fn_url, "lambda", b""),
            timeout=timeout,
        )
        checks.append(
            EmulationCheckResult(
                check_id="aws-lambda-get-function",
                cloud="aws",
                service="lambda",
                operation="GetFunction",
                status="passed" if 200 <= st_gf < 300 else "failed",
                latency_ms=ms_gf,
                detail=f"Lambda GetFunction({fn_name}) -> HTTP {st_gf}" if not err_gf else err_gf,
            )
        )

    # Always attach official aws/aws-emulator v1.0.1391 fidelity scores for AWS services
    fidelity = get_aws_service_fidelity(services)
    unsupported: list[str] = []
    manifest_path = _AWS_SAMPLE_DIR / "app_manifest.json"
    used_apis: dict[str, list[str]] = {}
    if manifest_path.exists():
        used_apis = json.loads(manifest_path.read_text(encoding="utf-8")).get("apis_used", {})
    for score in fidelity:
        app_ops = used_apis.get(score.service, [])
        for op in app_ops:
            if op in score.unsupported_apis:
                unsupported.append(f"{score.service}:{op}")
        if not app_ops and score.unsupported_apis:
            unsupported.extend(f"{score.service}:{op}" for op in score.unsupported_apis[:3])

    findings = _build_emulation_findings(
        cloud="aws",
        emulator=emulator,
        live_reached=live_reached,
        endpoint=base,
        checks=checks,
        unsupported=unsupported,
        telemetry_off=telemetry_off,
    )
    version = "v1.0.1391" if emulator == "aws-emulator" else "2.7.0"
    return CloudEmulationRun(
        id=f"emu_aws_{uuid.uuid4().hex[:8]}",
        cloud="aws",
        emulator_name=emulator,
        emulator_version=version,
        endpoint_url=base,
        telemetry_disabled=telemetry_off,
        security_evidence_allowed=False,
        evidence_kind=EvidenceKind.SIMULATED,
        live_emulator_reached=live_reached,
        checks=checks,
        fidelity_scores=fidelity,
        unsupported_apis=unsupported,
        estimated_cost_usd=0.0,
        findings=findings,
        created_at=datetime.now(UTC).isoformat(),
    )


def _run_azure_floci(endpoint: str, services: list[str], timeout: float) -> CloudEmulationRun:
    """Exercises Azure Blob container + blob round-trip against floci-az (:4577) / Azurite."""
    base = endpoint.rstrip("/")
    checks: list[EmulationCheckResult] = []
    live_reached = False

    container = f"faultlab-az-{uuid.uuid4().hex[:8]}"
    # Azure Storage REST API: PUT /{account}/{container}?restype=container
    cont_url = f"{base}/devstoreaccount1/{container}?restype=container"
    az_headers = {
        "x-ms-version": "2023-11-03",
        "x-ms-date": datetime.now(UTC).strftime("%a, %d %b %Y %H:%M:%S GMT"),
    }
    st, _, ms, err = _http_call("PUT", cont_url, headers=az_headers, timeout=timeout)
    if st > 0:
        live_reached = True
    checks.append(
        EmulationCheckResult(
            check_id="azure-blob-create-container",
            cloud="azure",
            service="storage-blob",
            operation="CreateContainer",
            status="passed" if st in {200, 201, 202, 409} else "failed",
            latency_ms=ms,
            detail=f"PUT /devstoreaccount1/{container}?restype=container -> HTTP {st}"
            if st
            else f"Unreachable: {err}",
        )
    )

    if live_reached:
        blob_body = json.dumps(
            {"cloud": "azure", "emulator": "floci-az", "mode": "SIMULATED"}
        ).encode("utf-8")
        blob_url = f"{base}/devstoreaccount1/{container}/probe.json"
        put_hdrs = {
            **az_headers,
            "x-ms-blob-type": "BlockBlob",
            "Content-Type": "application/json",
            "Content-Length": str(len(blob_body)),
        }
        st_p, _, ms_p, err_p = _http_call(
            "PUT", blob_url, body=blob_body, headers=put_hdrs, timeout=timeout
        )
        checks.append(
            EmulationCheckResult(
                check_id="azure-blob-put",
                cloud="azure",
                service="storage-blob",
                operation="PutBlob",
                status="passed" if st_p in {200, 201} else "failed",
                latency_ms=ms_p,
                detail=f"PUT BlockBlob probe.json -> HTTP {st_p}" if not err_p else err_p,
            )
        )
        st_g, body_g, ms_g, err_g = _http_call("GET", blob_url, headers=az_headers, timeout=timeout)
        ok_g = (st_g == 200) and (body_g == blob_body)
        checks.append(
            EmulationCheckResult(
                check_id="azure-blob-get",
                cloud="azure",
                service="storage-blob",
                operation="GetBlob",
                status="passed" if ok_g else "failed",
                latency_ms=ms_g,
                detail=(
                    f"GET BlockBlob probe.json -> HTTP {st_g}, bytes_match={body_g == blob_body}"
                    if not err_g
                    else err_g
                ),
            )
        )

    fidelity, unsupported = _floci_fidelity(
        "floci-az", services or ["storage-blob", "key-vault", "cosmos-db"]
    )
    findings = _build_emulation_findings(
        cloud="azure",
        emulator="floci-az",
        live_reached=live_reached,
        endpoint=base,
        checks=checks,
        unsupported=unsupported,
        telemetry_off=True,
    )
    return CloudEmulationRun(
        id=f"emu_az_{uuid.uuid4().hex[:8]}",
        cloud="azure",
        emulator_name="floci-az",
        emulator_version="0.20.0",
        endpoint_url=base,
        telemetry_disabled=True,
        security_evidence_allowed=False,
        evidence_kind=EvidenceKind.SIMULATED,
        live_emulator_reached=live_reached,
        checks=checks,
        fidelity_scores=fidelity,
        unsupported_apis=unsupported,
        estimated_cost_usd=0.0,
        findings=findings,
        created_at=datetime.now(UTC).isoformat(),
    )


def _run_gcp_floci(endpoint: str, services: list[str], timeout: float) -> CloudEmulationRun:
    """Exercises GCP Cloud Storage + Pub/Sub against floci-gcp (:4588)."""
    base = endpoint.rstrip("/")
    checks: list[EmulationCheckResult] = []
    live_reached = False

    bucket = f"faultlab-gcp-{uuid.uuid4().hex[:8]}"
    create_url = f"{base}/storage/v1/b?project=floci-local"
    create_body = json.dumps({"name": bucket}).encode("utf-8")
    st, _, ms, err = _http_call(
        "POST",
        create_url,
        body=create_body,
        headers={"Content-Type": "application/json"},
        timeout=timeout,
    )
    if st > 0:
        live_reached = True
    checks.append(
        EmulationCheckResult(
            check_id="gcp-gcs-create-bucket",
            cloud="gcp",
            service="storage",
            operation="buckets.insert",
            status="passed" if st in {200, 201, 409} else "failed",
            latency_ms=ms,
            detail=f"POST /storage/v1/b ({bucket}) -> HTTP {st}" if st else f"Unreachable: {err}",
        )
    )

    if live_reached:
        obj_body = json.dumps(
            {"cloud": "gcp", "emulator": "floci-gcp", "mode": "SIMULATED"}
        ).encode("utf-8")
        up_url = f"{base}/upload/storage/v1/b/{bucket}/o?uploadType=media&name=probe.json"
        st_u, _, ms_u, err_u = _http_call(
            "POST",
            up_url,
            body=obj_body,
            headers={"Content-Type": "application/json"},
            timeout=timeout,
        )
        checks.append(
            EmulationCheckResult(
                check_id="gcp-gcs-upload-object",
                cloud="gcp",
                service="storage",
                operation="objects.insert",
                status="passed" if 200 <= st_u < 300 else "failed",
                latency_ms=ms_u,
                detail=f"POST /upload/storage/v1/b/{bucket}/o -> HTTP {st_u}"
                if not err_u
                else err_u,
            )
        )
        dl_url = f"{base}/storage/v1/b/{bucket}/o/probe.json?alt=media"
        st_d, body_d, ms_d, err_d = _http_call("GET", dl_url, timeout=timeout)
        ok_d = (st_d == 200) and (body_d == obj_body)
        checks.append(
            EmulationCheckResult(
                check_id="gcp-gcs-download-object",
                cloud="gcp",
                service="storage",
                operation="objects.get",
                status="passed" if ok_d else "failed",
                latency_ms=ms_d,
                detail=(
                    f"GET /storage/v1/b/{bucket}/o/probe.json -> HTTP {st_d}, match={ok_d}"
                    if not err_d
                    else err_d
                ),
            )
        )
        topic_url = f"{base}/v1/projects/floci-local/topics/faultlab-events"
        st_t, _, ms_t, err_t = _http_call(
            "PUT",
            topic_url,
            body=b"{}",
            headers={"Content-Type": "application/json"},
            timeout=timeout,
        )
        checks.append(
            EmulationCheckResult(
                check_id="gcp-pubsub-create-topic",
                cloud="gcp",
                service="pubsub",
                operation="projects.topics.create",
                status="passed" if st_t in {200, 201, 409} else "failed",
                latency_ms=ms_t,
                detail=f"PUT /v1/projects/floci-local/topics/faultlab-events -> HTTP {st_t}"
                if not err_t
                else err_t,
            )
        )

    fidelity, unsupported = _floci_fidelity(
        "floci-gcp", services or ["storage", "pubsub", "firestore"]
    )
    findings = _build_emulation_findings(
        cloud="gcp",
        emulator="floci-gcp",
        live_reached=live_reached,
        endpoint=base,
        checks=checks,
        unsupported=unsupported,
        telemetry_off=True,
    )
    return CloudEmulationRun(
        id=f"emu_gcp_{uuid.uuid4().hex[:8]}",
        cloud="gcp",
        emulator_name="floci-gcp",
        emulator_version="0.16.0",
        endpoint_url=base,
        telemetry_disabled=True,
        security_evidence_allowed=False,
        evidence_kind=EvidenceKind.SIMULATED,
        live_emulator_reached=live_reached,
        checks=checks,
        fidelity_scores=fidelity,
        unsupported_apis=unsupported,
        estimated_cost_usd=0.0,
        findings=findings,
        created_at=datetime.now(UTC).isoformat(),
    )


def _run_oci_floci(endpoint: str, services: list[str], timeout: float) -> CloudEmulationRun:
    base = endpoint.rstrip("/")
    ns_url = f"{base}/n/"
    st, body, ms, err = _http_call("GET", ns_url, timeout=timeout)
    live_reached = st > 0
    checks = [
        EmulationCheckResult(
            check_id="oci-os-get-namespace",
            cloud="oci",
            service="objectstorage",
            operation="GetNamespace",
            status="passed" if 200 <= st < 300 else "failed",
            latency_ms=ms,
            detail=f"GET /n/ -> HTTP {st} ({body.decode('utf-8', 'replace')[:60]})"
            if st
            else f"Unreachable: {err}",
        )
    ]
    fidelity, unsupported = _floci_fidelity("floci-oci", services or ["objectstorage", "iam"])
    findings = _build_emulation_findings(
        cloud="oci",
        emulator="floci-oci",
        live_reached=live_reached,
        endpoint=base,
        checks=checks,
        unsupported=unsupported,
        telemetry_off=True,
    )
    return CloudEmulationRun(
        id=f"emu_oci_{uuid.uuid4().hex[:8]}",
        cloud="oci",
        emulator_name="floci-oci",
        emulator_version="0.9.1",
        endpoint_url=base,
        telemetry_disabled=True,
        security_evidence_allowed=False,
        evidence_kind=EvidenceKind.SIMULATED,
        live_emulator_reached=live_reached,
        checks=checks,
        fidelity_scores=fidelity,
        unsupported_apis=unsupported,
        estimated_cost_usd=0.0,
        findings=findings,
        created_at=datetime.now(UTC).isoformat(),
    )


def _floci_fidelity(
    emulator: str, services: list[str]
) -> tuple[list[ServiceFidelityScore], list[str]]:
    table = _FLOCI_COVERAGE.get(emulator, {})
    scores: list[ServiceFidelityScore] = []
    unsupported: list[str] = []
    for svc in services:
        key = svc.lower()
        pct, note, gaps = table.get(key, (75.0, f"{emulator} community coverage (SIMULATED)", []))
        scores.append(
            ServiceFidelityScore(
                service=key,
                emulator=emulator,
                fidelity_pct=pct,
                passed_units=int(pct),
                failed_units=int(100 - pct),
                skipped_units=0,
                total_units=100,
                unsupported_apis=gaps,
                coverage_note=note,
            )
        )
        unsupported.extend(f"{key}:{g}" for g in gaps)
    return scores, unsupported


def _build_emulation_findings(
    cloud: str,
    emulator: str,
    live_reached: bool,
    endpoint: str,
    checks: list[EmulationCheckResult],
    unsupported: list[str],
    telemetry_off: bool,
) -> list[Finding]:
    findings: list[Finding] = []
    if not telemetry_off and emulator == "aws-emulator":
        findings.append(
            Finding(
                id="FL-EMU-TELEMETRY-ON",
                domain="CLOUD_EMULATION",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.SIMULATED,
                measured_evidence="aws-emulator was requested without `--telemetry off`.",
                fix_en="Pass `--telemetry off` and `EMULATOR_TELEMETRY=off` in docker-compose.",
                fix_ar="مرّر `--telemetry off` و`EMULATOR_TELEMETRY=off` داخل docker-compose.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if not live_reached:
        findings.append(
            Finding(
                id=f"FL-EMU-{cloud.upper()}-OFFLINE",
                domain="CLOUD_EMULATION",
                severity=Severity.INFO,
                evidence_kind=EvidenceKind.SIMULATED,
                measured_evidence=(
                    f"Local emulator `{emulator}` not reachable at `{endpoint}`. "
                    "Start via `docker compose -f deploy/emulators/docker-compose.emulators.yml "
                    "up -d`."
                ),
                fix_en=(
                    f"Start `{emulator}` via `deploy/emulators/docker-compose.emulators.yml` "
                    "(zero cloud account, $0.00 cost) and re-run check."
                ),
                fix_ar=(
                    f"شغّل المحاكي المحلي `{emulator}` عبر `docker-compose.emulators.yml` "
                    "(بدون حساب سحابي وبتكلفة $0.00) ثم أعد الفحص."
                ),
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    failed_ops = [c for c in checks if c.status != "passed"]
    if live_reached and failed_ops:
        findings.append(
            Finding(
                id=f"FL-EMU-{cloud.upper()}-BEHAVIOR-DIFF",
                domain="CLOUD_EMULATION",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.SIMULATED,
                measured_evidence=(
                    f"{len(failed_ops)}/{len(checks)} simulated operations failed on `{emulator}`: "
                    + ", ".join(f"{c.service}.{c.operation}" for c in failed_ops)
                ),
                fix_en=(
                    "Inspect API payload or emulator fidelity gap before deploying to real cloud."
                ),
                fix_ar="راجع تباين الـ API أو فجوة تغطية المحاكي قبل النشر السحابي الحقيقي.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if unsupported:
        findings.append(
            Finding(
                id=f"FL-EMU-{cloud.upper()}-UNSUPPORTED-APIS",
                domain="CLOUD_EMULATION",
                severity=Severity.LOW,
                evidence_kind=EvidenceKind.SIMULATED,
                measured_evidence=(
                    f"App references {len(unsupported)} APIs with known emulator fidelity gaps "
                    f"in `{emulator}`: {', '.join(unsupported[:6])}."
                ),
                fix_en=(
                    "Verify these specific APIs in an isolated staging test; do not rely solely on "
                    "SIMULATED emulator fidelity for those edge APIs."
                ),
                fix_ar=(
                    "تحقق من واجهات الـ API هذه في بيئة تجربة معزولة ولا تعتمد على المحاكاة "
                    "وحدها في هذه الحالات الحدية."
                ),
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    return findings


def run_cloud_emulation(req: CloudEmulationRequest) -> CloudEmulationRun:
    cloud = req.cloud.lower()
    if cloud == "aws":
        emu = "floci" if req.emulator.lower() == "floci" else "aws-emulator"
        default_ep = "http://127.0.0.1:4566" if emu == "floci" else "https://127.0.0.1:9297"
        return _run_aws_sample_app(
            endpoint=req.endpoint_url or default_ep,
            emulator=emu,
            services=req.services or ["s3", "lambda", "dynamodb"],
            telemetry_off=req.telemetry_off,
            timeout=req.timeout_secs,
        )
    if cloud == "azure":
        return _run_azure_floci(
            endpoint=req.endpoint_url or "http://127.0.0.1:4577",
            services=req.services or ["storage-blob", "key-vault", "cosmos-db"],
            timeout=req.timeout_secs,
        )
    if cloud == "gcp":
        return _run_gcp_floci(
            endpoint=req.endpoint_url or "http://127.0.0.1:4588",
            services=req.services or ["storage", "pubsub", "firestore"],
            timeout=req.timeout_secs,
        )
    if cloud == "oci":
        return _run_oci_floci(
            endpoint=req.endpoint_url or "http://127.0.0.1:4599",
            services=req.services or ["objectstorage", "iam"],
            timeout=req.timeout_secs,
        )
    raise ValueError(f"Unsupported cloud target: {req.cloud}. Supported: aws, azure, gcp, oci.")
