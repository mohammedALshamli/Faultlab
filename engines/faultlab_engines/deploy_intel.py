"""Module 12: Deployment Intelligence — Free Hosting, Dokploy Gate, Backups & FCM Lab."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import tempfile
import time
from pathlib import Path

from pydantic import BaseModel, Field

from faultlab_engines.models import EvidenceKind, Finding, RetestState, Severity


class FreeHostingRequest(BaseModel):
    project_type: str = "static_spa"
    has_database: bool = False
    monthly_bandwidth_gb: float = Field(default=15.0, ge=0.0)
    requires_websockets: bool = False


class HostingOption(BaseModel):
    provider: str
    tier_name: str
    monthly_usd: float
    fit_score: int
    free_limits: str
    caveat_en: str
    caveat_ar: str
    recommended: bool


class FreeHostingResult(BaseModel):
    project_type: str
    best_zero_cost_provider: str
    options: list[HostingOption]


class DokployPlanRequest(BaseModel):
    app_name: str
    image: str = "faultlab-app:latest"
    port: int = Field(default=8080, ge=1, le=65535)
    include_postgres: bool = False
    memory_limit_mb: int = Field(default=256, ge=64, le=4096)
    vps_monthly_usd: float = Field(default=4.0, ge=0.0)
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class DokployPlanResult(BaseModel):
    app_name: str
    compose_yaml: str
    env_example: str
    estimated_monthly_usd: float
    estimated_monthly_lyd: float
    paid_step_requires_approval: bool
    approval_warning_en: str
    approval_warning_ar: str


class BackupAdvisorRequest(BaseModel):
    db_size_gb: float = Field(default=2.0, ge=0.1)
    media_size_gb: float = Field(default=5.0, ge=0.0)
    monthly_restore_egress_gb: float = Field(default=5.0, ge=0.0)
    retention_copies: int = Field(default=7, ge=1, le=90)
    run_tested_restore: bool = True
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class BackupProviderCost(BaseModel):
    provider: str
    storage_gb_billed: float
    storage_usd: float
    egress_usd: float
    total_monthly_usd: float
    total_monthly_lyd: float
    free_tier_note: str


class RestoreDrillProof(BaseModel):
    executed: bool
    evidence_kind: EvidenceKind = EvidenceKind.MEASURED
    source_sha256: str
    restored_sha256: str
    rows_verified: int
    restore_verified: bool
    duration_ms: int
    detail: str


class BackupAdvisorResult(BaseModel):
    cheapest_provider: str
    providers: list[BackupProviderCost]
    backup_script: str
    restore_drill: RestoreDrillProof


class FirebaseNotificationRequest(BaseModel):
    target_type: str = "topic"
    target_value: str = "faultlab-alerts"
    title: str
    body: str
    locale: str = "en"
    ttl_seconds: int = Field(default=3600, ge=0, le=2_419_200)
    collapse_key: str | None = "assurance-update"
    data: dict[str, str] = Field(default_factory=dict)


class FirebaseNotificationResult(BaseModel):
    valid: bool
    payload_bytes: int
    max_bytes: int = 4096
    fcm_v1_payload: dict[str, object]
    findings: list[Finding]
    cost_usd: float = 0.0


def advise_free_hosting(req: FreeHostingRequest) -> FreeHostingResult:
    pt = req.project_type.lower()
    cf_score = 95 if pt in {"static_spa", "react_vite", "nextjs_ssr"} else 65
    if req.requires_websockets:
        cf_score = 80
    vercel_score = 92 if pt in {"nextjs_ssr", "static_spa"} else 50
    if req.monthly_bandwidth_gb > 100:
        vercel_score -= 30
    fb_score = 88 if pt in {"static_spa", "mobile_backend"} else 58
    if req.monthly_bandwidth_gb > 10:
        fb_score -= 25

    options = [
        HostingOption(
            provider="Cloudflare Pages / Workers",
            tier_name="Free Tier ($0/mo)",
            monthly_usd=0.0,
            fit_score=cf_score,
            free_limits="Unlimited static bandwidth, 500 builds/mo, 100k Worker req/day",
            caveat_en=(
                "No native long-running Docker/Postgres; pair with low-cost VPS or D1/R2."
                if req.has_database
                else "Zero egress fees make it best for static SPAs & edge APIs."
            ),
            caveat_ar=(
                "لا يدعم حاويات Docker الدائمة أو Postgres؛ اربطه بخادم VPS صغير أو D1/R2."
                if req.has_database
                else "باندويث غير محدود بدون رسوم نقل يجعله الأفضل لواجهات الويب."
            ),
            recommended=False,
        ),
        HostingOption(
            provider="Vercel",
            tier_name="Hobby Free ($0/mo, non-commercial)",
            monthly_usd=0.0,
            fit_score=vercel_score,
            free_limits="100 GB bandwidth/mo, 100k serverless invocations, preview URLs",
            caveat_en="Hobby plan is non-commercial; commercial use requires $20/mo Pro.",
            caveat_ar="خطة Hobby المجانية غير تجارية؛ الاستخدام التجاري يتطلب 20$ شهرياً.",
            recommended=False,
        ),
        HostingOption(
            provider="Firebase Hosting / Functions",
            tier_name="Spark Free ($0/mo)",
            monthly_usd=0.0,
            fit_score=fb_score,
            free_limits="10 GB storage, 360 MB/day (~10 GB/mo) transfer, free FCM & Auth",
            caveat_en=(
                "Cloud Functions require Blaze billing card; best for FCM + Auth + small SPA."
            ),
            caveat_ar=(
                "دوال Cloud Functions تتطلب تفعيل بطاقة Blaze؛ ممتاز لإشعارات FCM والمصادقة."
            ),
            recommended=False,
        ),
    ]

    if pt in {"python_api", "rust_binary", "fullstack_with_postgres"} or req.has_database:
        options.append(
            HostingOption(
                provider="Self-Hosted Dokploy on $4/mo VPS or Repurposed Laptop",
                tier_name="Minimal-Cost Container Host",
                monthly_usd=0.0 if pt == "repurposed" else 4.0,
                fit_score=96,
                free_limits=(
                    "Full Docker, Postgres, Rust/Python binaries, SSE/WebSockets, zero lock-in"
                ),
                caveat_en="Requires basic SSH/firewall hardening (automated by FaultLab).",
                caveat_ar="يتطلب تحصين SSH وجدار الحماية (مؤتمت بالكامل عبر FaultLab).",
                recommended=False,
            )
        )

    options.sort(key=lambda o: o.fit_score, reverse=True)
    options[0].recommended = True
    return FreeHostingResult(
        project_type=req.project_type,
        best_zero_cost_provider=options[0].provider,
        options=options,
    )


def plan_dokploy_deploy(req: DokployPlanRequest) -> DokployPlanResult:
    safe_name = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in req.app_name.lower())
    safe_name = safe_name or "faultlab-app"

    db_service = ""
    db_env = ""
    if req.include_postgres:
        db_service = (
            "\n  postgres:\n"
            "    image: postgres:16-alpine\n"
            "    restart: unless-stopped\n"
            "    environment:\n"
            "      POSTGRES_DB: ${POSTGRES_DB}\n"
            "      POSTGRES_USER: ${POSTGRES_USER}\n"
            "      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}\n"
            "    volumes:\n"
            "      - pg_data:/var/lib/postgresql/data\n"
            "    mem_limit: 256m\n"
            "    networks: [internal]\n"
            "\nvolumes:\n"
            "  pg_data:\n"
        )
        db_env = (
            "POSTGRES_DB=app\n"
            "POSTGRES_USER=appuser\n"
            "POSTGRES_PASSWORD=CHANGE_ME_STRONG_SECRET\n"
            "DATABASE_URL=postgres://appuser:CHANGE_ME_STRONG_SECRET@postgres:5432/app\n"
        )

    compose_yaml = (
        f"# Generated by FaultLab Dokploy Adapter (Minimal-Cost Hardened Compose)\n"
        f"services:\n"
        f"  {safe_name}:\n"
        f"    image: {req.image}\n"
        f"    restart: unless-stopped\n"
        f"    read_only: true\n"
        f"    security_opt:\n"
        f"      - no-new-privileges:true\n"
        f"    env_file: [.env]\n"
        f"    ports:\n"
        f'      - "127.0.0.1:{req.port}:{req.port}"\n'
        f"    mem_limit: {req.memory_limit_mb}m\n"
        f'    cpus: "0.5"\n'
        f"    networks: [internal]\n"
        f"{db_service}\n"
        f"networks:\n"
        f"  internal:\n"
        f"    driver: bridge\n"
    )
    env_example = f"APP_NAME={safe_name}\nPORT={req.port}\nLOG_LEVEL=info\n{db_env}"

    lyd = round(req.vps_monthly_usd * req.exchange_rate_lyd_per_usd, 2)
    paid = req.vps_monthly_usd > 0.0
    return DokployPlanResult(
        app_name=safe_name,
        compose_yaml=compose_yaml,
        env_example=env_example,
        estimated_monthly_usd=req.vps_monthly_usd,
        estimated_monthly_lyd=lyd,
        paid_step_requires_approval=paid,
        approval_warning_en=(
            f"STOP BEFORE PAID STEP: Estimated hosting cost is ${req.vps_monthly_usd:.2f}/mo "
            f"({lyd:.2f} LYD/mo). Execution is blocked until one explicit approval is submitted."
            if paid
            else "Self-hosted $0.00/mo deployment plan ready; explicit approval still required."
        ),
        approval_warning_ar=(
            f"توقف قبل أي خطوة مدفوعة: التكلفة الشهرية المتوقعة ${req.vps_monthly_usd:.2f} "
            f"({lyd:.2f} د.ل). النشر موقوف حتى تأكيد موافقة صريحة واحدة."
            if paid
            else "خطة النشر المجاني ($0.00) جاهزة وتتطلب موافقة صريحة واحدة قبل التطبيق."
        ),
    )


def run_tested_restore_drill() -> RestoreDrillProof:
    """Real measured SQLite backup -> checksum -> delete -> restore -> verify drill."""
    started = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="faultlab_restore_drill_") as tmp:
        root = Path(tmp)
        live_db = root / "live.db"
        backup_db = root / "backup.db"
        restored_db = root / "restored.db"

        src = sqlite3.connect(str(live_db))
        src.execute("CREATE TABLE assurance_ledger (id INTEGER PRIMARY KEY, item TEXT NOT NULL)")
        rows = [(i, f"verified-evidence-{i}") for i in range(1, 26)]
        src.executemany("INSERT INTO assurance_ledger VALUES (?, ?)", rows)
        src.commit()

        # Perform consistent online SQLite backup
        dst = sqlite3.connect(str(backup_db))
        src.backup(dst)
        dst.close()
        src.close()

        source_sha = hashlib.sha256(backup_db.read_bytes()).hexdigest()

        # Simulate primary loss & restore from backup artifact
        live_db.unlink()
        restored_db.write_bytes(backup_db.read_bytes())
        restored_sha = hashlib.sha256(restored_db.read_bytes()).hexdigest()

        check_conn = sqlite3.connect(str(restored_db))
        count = int(check_conn.execute("SELECT COUNT(*) FROM assurance_ledger").fetchone()[0])
        check_conn.close()

        verified = (source_sha == restored_sha) and (count == 25)
        duration_ms = max(1, int((time.perf_counter() - started) * 1000))
        return RestoreDrillProof(
            executed=True,
            source_sha256=source_sha,
            restored_sha256=restored_sha,
            rows_verified=count,
            restore_verified=verified,
            duration_ms=duration_ms,
            detail=(
                f"Backed up 25 rows, destroyed primary DB, restored & verified SHA-256 "
                f"({restored_sha[:12]}...) in {duration_ms}ms."
            ),
        )


def advise_backups(req: BackupAdvisorRequest) -> BackupAdvisorResult:
    rate = req.exchange_rate_lyd_per_usd
    # Incremental compression assumes 55% retention expansion across copies
    stored_gb = round(
        req.db_size_gb * (1.0 + (req.retention_copies - 1) * 0.35) + req.media_size_gb, 2
    )

    r2_billable = max(0.0, stored_gb - 10.0)
    r2_storage = round(r2_billable * 0.015, 3)
    r2_total = round(r2_storage, 2)

    b2_billable = max(0.0, stored_gb - 10.0)
    b2_storage = round(b2_billable * 0.006, 3)
    b2_free_egress = stored_gb * 3.0
    b2_egress = round(max(0.0, req.monthly_restore_egress_gb - b2_free_egress) * 0.01, 3)
    b2_total = round(b2_storage + b2_egress, 2)

    s3_storage = round(stored_gb * 0.023, 3)
    s3_egress = round(req.monthly_restore_egress_gb * 0.09, 3)
    s3_total = round(s3_storage + s3_egress, 2)

    providers = [
        BackupProviderCost(
            provider="Cloudflare R2",
            storage_gb_billed=round(r2_billable, 2),
            storage_usd=r2_storage,
            egress_usd=0.0,
            total_monthly_usd=r2_total,
            total_monthly_lyd=round(r2_total * rate, 2),
            free_tier_note="10 GB/mo free storage + $0.00 egress fees",
        ),
        BackupProviderCost(
            provider="Backblaze B2",
            storage_gb_billed=round(b2_billable, 2),
            storage_usd=b2_storage,
            egress_usd=b2_egress,
            total_monthly_usd=b2_total,
            total_monthly_lyd=round(b2_total * rate, 2),
            free_tier_note="10 GB/mo free + 3x monthly stored egress free",
        ),
        BackupProviderCost(
            provider="AWS S3 Standard",
            storage_gb_billed=stored_gb,
            storage_usd=s3_storage,
            egress_usd=s3_egress,
            total_monthly_usd=s3_total,
            total_monthly_lyd=round(s3_total * rate, 2),
            free_tier_note="No permanent free tier; $0.09/GB restore egress fee",
        ),
    ]
    providers.sort(key=lambda p: p.total_monthly_usd)

    script = (
        "#!/usr/bin/env bash\n"
        "set -euo pipefail\n"
        "STAMP=$(date -u +%Y%m%dT%H%M%SZ)\n"
        'sqlite3 data/faultlab.db ".backup /tmp/faultlab-${STAMP}.db"\n'
        "sha256sum /tmp/faultlab-${STAMP}.db > /tmp/faultlab-${STAMP}.sha256\n"
        "rclone copy /tmp/faultlab-${STAMP}.db r2:faultlab-backups/daily/\n"
        "rclone copy /tmp/faultlab-${STAMP}.sha256 r2:faultlab-backups/daily/\n"
        "rm -f /tmp/faultlab-${STAMP}.db /tmp/faultlab-${STAMP}.sha256\n"
    )

    drill = (
        run_tested_restore_drill()
        if req.run_tested_restore
        else RestoreDrillProof(
            executed=False,
            source_sha256="",
            restored_sha256="",
            rows_verified=0,
            restore_verified=False,
            duration_ms=0,
            detail="Restore drill not requested.",
        )
    )

    return BackupAdvisorResult(
        cheapest_provider=providers[0].provider,
        providers=providers,
        backup_script=script,
        restore_drill=drill,
    )


def validate_firebase_notification(req: FirebaseNotificationRequest) -> FirebaseNotificationResult:
    target_key = "topic" if req.target_type == "topic" else "token"
    payload: dict[str, object] = {
        "message": {
            target_key: req.target_value,
            "notification": {
                "title": req.title,
                "body": req.body,
            },
            "data": {**req.data, "locale": req.locale},
            "android": {
                "ttl": f"{req.ttl_seconds}s",
                "collapse_key": req.collapse_key or "default",
                "priority": "high",
            },
            "webpush": {
                "headers": {"TTL": str(req.ttl_seconds)},
                "notification": {
                    "dir": "rtl" if req.locale.lower().startswith("ar") else "ltr",
                    "lang": "ar" if req.locale.lower().startswith("ar") else "en",
                },
            },
        }
    }
    encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    size = len(encoded)
    findings: list[Finding] = []

    if not req.title.strip() or not req.body.strip():
        findings.append(
            Finding(
                id="FL-FCM-EMPTY-CONTENT",
                domain="NOTIFICATIONS",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence="FCM notification title or body is empty.",
                fix_en="Provide non-empty localized title and body text.",
                fix_ar="أدخل عنواناً ونصاً غير فارغين للإشعار.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if size > 4096:
        findings.append(
            Finding(
                id="FL-FCM-PAYLOAD-LIMIT",
                domain="NOTIFICATIONS",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Encoded FCM v1 payload is {size} bytes (>4096 byte hard limit)."
                ),
                fix_en="Trim `data` fields or fetch large payloads lazily via app API.",
                fix_ar="اختصر حقول `data` ليبقى حجم الرسالة تحت الحد الأقصى 4096 بايت.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if req.target_type == "token" and len(req.target_value.strip()) < 20:
        findings.append(
            Finding(
                id="FL-FCM-INVALID-TOKEN",
                domain="NOTIFICATIONS",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    f"FCM registration token length is {len(req.target_value.strip())} (<20 chars)."
                ),
                fix_en="Use a full FCM device registration token or switch target_type to `topic`.",
                fix_ar="استخدم رمز تسجيل FCM كاملاً أو حوّل الهدف إلى `topic`.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    return FirebaseNotificationResult(
        valid=len(findings) == 0,
        payload_bytes=size,
        fcm_v1_payload=payload,
        findings=findings,
    )
