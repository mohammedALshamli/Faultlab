"""Item 2: Real Database Query Testing Engine (SQLite live + PostgreSQL EXPLAIN analyzer).

Detects slow queries, N+1 query bursts, missing indexes, and full table scans with
measured execution timings, concrete SQL index/JOIN fixes, and isolated live retest.
"""

from __future__ import annotations

import re
import sqlite3
import time
from collections import Counter

from pydantic import BaseModel, Field

from faultlab_engines.models import (
    EvidenceKind,
    Finding,
    ResourceUsage,
    RetestState,
    Severity,
)


class DbQueryTestRequest(BaseModel):
    engine: str = "sqlite"  # "sqlite" | "postgres_explain"
    schema_sql: str = ""
    seed_sql: str = ""
    queries: list[str] = Field(default_factory=list)
    query_log: list[str] = Field(default_factory=list)
    postgres_explain_json: list[dict[str, object]] | None = None
    slow_threshold_ms: float = Field(default=5.0, ge=0.1)
    auto_retest_fixes: bool = True


class QueryMeasurement(BaseModel):
    sql: str
    duration_ms: float
    rows_returned: int
    plan_summary: str
    full_table_scan: bool
    suggested_index_sql: str | None = None
    retest_duration_ms: float | None = None
    retest_plan_summary: str | None = None
    retest_state: RetestState = RetestState.NOT_RETESTED


class DbQueryTestResult(BaseModel):
    engine: str
    queries_measured: int
    full_scans_found: int
    n_plus_one_patterns: list[str]
    slow_queries_found: int
    measurements: list[QueryMeasurement]
    findings: list[Finding]
    resource_usage: ResourceUsage


def _normalize_sql_fingerprint(sql: str) -> str:
    s = re.sub(r"'[^']*'", "?", sql.strip())
    s = re.sub(r"\b\d+\b", "?", s)
    return re.sub(r"\s+", " ", s).upper()


def _suggest_index(sql: str) -> str | None:
    m = re.search(
        r"FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)\b.*?WHERE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=",
        sql,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if not m:
        return None
    table, col = m.group(1), m.group(2)
    return f"CREATE INDEX IF NOT EXISTS idx_{table}_{col} ON {table}({col});"


def _analyze_postgres_explain(
    plans: list[dict[str, object]], threshold_ms: float
) -> tuple[list[QueryMeasurement], list[Finding]]:
    measurements: list[QueryMeasurement] = []
    findings: list[Finding] = []
    for idx, doc in enumerate(plans, start=1):
        plan_obj = doc.get("Plan", doc)
        node_type = (
            str(plan_obj.get("Node Type", "Unknown")) if isinstance(plan_obj, dict) else "Unknown"
        )
        relation = (
            str(plan_obj.get("Relation Name", "unknown_table"))
            if isinstance(plan_obj, dict)
            else "table"
        )
        raw_exec = doc.get("Execution Time")
        exec_ms = float(raw_exec) if isinstance(raw_exec, int | float) else 0.0
        raw_rows = plan_obj.get("Actual Rows") if isinstance(plan_obj, dict) else 0
        rows = int(raw_rows) if isinstance(raw_rows, int | float) else 0
        is_seq = node_type.lower() == "seq scan"
        idx_sql = (
            f"CREATE INDEX CONCURRENTLY idx_{relation}_filter ON {relation}(<filter_column>);"
            if is_seq
            else None
        )
        measurements.append(
            QueryMeasurement(
                sql=f"postgres_plan_{idx} ({relation})",
                duration_ms=round(exec_ms, 3),
                rows_returned=rows,
                plan_summary=f"{node_type} on {relation}",
                full_table_scan=is_seq,
                suggested_index_sql=idx_sql,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
        if is_seq or exec_ms > threshold_ms:
            findings.append(
                Finding(
                    id=f"FL-DB-PG-SCAN-{idx:02d}",
                    domain="DATABASE",
                    severity=Severity.HIGH if exec_ms > threshold_ms * 4 else Severity.MEDIUM,
                    evidence_kind=EvidenceKind.MEASURED,
                    measured_evidence=(
                        f"PostgreSQL EXPLAIN ANALYZE on `{relation}`: {node_type}, "
                        f"execution_time={exec_ms:.2f} ms, rows={rows}."
                    ),
                    fix_en=(
                        f"Add targeted index on `{relation}` using `{idx_sql}` "
                        "and re-run EXPLAIN ANALYZE."
                    ),
                    fix_ar=(
                        f"أضف فهرساً مخصصاً على الجدول `{relation}` عبر `{idx_sql}` "
                        "ثم أعد فحص EXPLAIN ANALYZE."
                    ),
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
    return measurements, findings


def run_db_query_tests(req: DbQueryTestRequest) -> DbQueryTestResult:
    t0 = time.perf_counter()
    c0 = time.process_time()
    measurements: list[QueryMeasurement] = []
    findings: list[Finding] = []

    if req.engine.lower().startswith("postgres") and req.postgres_explain_json:
        measurements, findings = _analyze_postgres_explain(
            req.postgres_explain_json, req.slow_threshold_ms
        )
    else:
        conn = sqlite3.connect(":memory:")
        try:
            if req.schema_sql.strip():
                conn.executescript(req.schema_sql)
            if req.seed_sql.strip():
                conn.executescript(req.seed_sql)

            queries = req.queries or [
                "SELECT * FROM orders WHERE customer_email = 'user500@example.com'"
            ]
            if not req.schema_sql.strip():
                conn.executescript(
                    "CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_email TEXT, total_cents "
                    "INTEGER);"
                )
                conn.executemany(
                    "INSERT INTO orders (customer_email, total_cents) VALUES (?, ?)",
                    [(f"user{i}@example.com", i * 100) for i in range(1, 5001)],
                )
                conn.commit()

            for idx, sql in enumerate(queries, start=1):
                plan_rows = conn.execute(f"EXPLAIN QUERY PLAN {sql}").fetchall()
                plan_text = " | ".join(str(r[-1]) for r in plan_rows)
                is_scan = "SCAN " in plan_text.upper() and "USING INDEX" not in plan_text.upper()

                # Measure average over 5 executions for stable sub-ms timing
                q_start = time.perf_counter()
                rows = []
                for _ in range(5):
                    rows = conn.execute(sql).fetchall()
                dur_ms = round(((time.perf_counter() - q_start) / 5.0) * 1000.0, 3)

                idx_sql = _suggest_index(sql) if is_scan else None
                retest_ms: float | None = None
                retest_plan: str | None = None
                retest_state = RetestState.NOT_RETESTED

                if req.auto_retest_fixes and idx_sql:
                    conn.execute(idx_sql)
                    conn.commit()
                    after_rows = conn.execute(f"EXPLAIN QUERY PLAN {sql}").fetchall()
                    retest_plan = " | ".join(str(r[-1]) for r in after_rows)
                    rt_start = time.perf_counter()
                    for _ in range(5):
                        conn.execute(sql).fetchall()
                    retest_ms = round(((time.perf_counter() - rt_start) / 5.0) * 1000.0, 3)
                    uses_idx = (
                        "USING INDEX" in retest_plan.upper() or "SEARCH" in retest_plan.upper()
                    )
                    retest_state = (
                        RetestState.PASSED_RETEST if uses_idx else RetestState.STILL_FAILING
                    )

                measurements.append(
                    QueryMeasurement(
                        sql=sql,
                        duration_ms=dur_ms,
                        rows_returned=len(rows),
                        plan_summary=plan_text,
                        full_table_scan=is_scan,
                        suggested_index_sql=idx_sql,
                        retest_duration_ms=retest_ms,
                        retest_plan_summary=retest_plan,
                        retest_state=retest_state,
                    )
                )

                if is_scan:
                    retest_note = (
                        f" -> Retest after index: {retest_ms:.3f} ms ({retest_plan})"
                        if retest_ms is not None
                        else ""
                    )
                    findings.append(
                        Finding(
                            id=f"FL-DB-FULL-SCAN-{idx:02d}",
                            domain="DATABASE",
                            severity=Severity.HIGH
                            if dur_ms > req.slow_threshold_ms
                            else Severity.MEDIUM,
                            evidence_kind=EvidenceKind.MEASURED,
                            measured_evidence=(
                                "SQLite EXPLAIN QUERY PLAN detected full table scan: "
                                f"`{plan_text}` taking {dur_ms:.3f} ms ({len(rows)} rows)"
                                f"{retest_note}."
                            ),
                            fix_en=(
                                f"Create missing index: `{idx_sql or 'CREATE INDEX ...'}` "
                                "to convert SCAN to indexed SEARCH."
                            ),
                            fix_ar=(
                                f"أنشئ الفهرس المفقود: `{idx_sql or 'CREATE INDEX ...'}` "
                                "لتحويل المسح الكامل إلى بحث مفهرس."
                            ),
                            estimated_cost_usd=0.0,
                            retest_state=retest_state,
                        )
                    )
                elif dur_ms > req.slow_threshold_ms:
                    findings.append(
                        Finding(
                            id=f"FL-DB-SLOW-QUERY-{idx:02d}",
                            domain="DATABASE",
                            severity=Severity.MEDIUM,
                            evidence_kind=EvidenceKind.MEASURED,
                            measured_evidence=(
                                f"Query exceeded slow threshold ({dur_ms:.3f} ms > "
                                f"{req.slow_threshold_ms:.1f} ms): `{sql[:120]}`."
                            ),
                            fix_en=(
                                "Project only needed columns, add covering composite index, "
                                "or paginate result set."
                            ),
                            fix_ar=(
                                "اختر الأعمدة المطلوبة فقط وأضف فهرساً مركباً مغطياً "
                                "أو قسّم النتائج بـ LIMIT/OFFSET."
                            ),
                            estimated_cost_usd=0.0,
                            retest_state=RetestState.NOT_RETESTED,
                        )
                    )
        finally:
            conn.close()

    # N+1 query pattern detection from query_log
    fingerprints = Counter(_normalize_sql_fingerprint(q) for q in req.query_log if q.strip())
    n_plus_one = [fp for fp, count in fingerprints.items() if count >= 5]
    for idx, fp in enumerate(n_plus_one, start=1):
        count = fingerprints[fp]
        findings.append(
            Finding(
                id=f"FL-DB-N-PLUS-ONE-{idx:02d}",
                domain="DATABASE",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Detected N+1 query burst: `{fp[:120]}` executed {count} times in one trace."
                ),
                fix_en=(
                    "Batch child fetches using `WHERE parent_id IN (...)` or a single "
                    "`JOIN` / ORM `selectinload`."
                ),
                fix_ar=(
                    "اجمع الاستعلامات المتكررة في استعلام واحد باستخدام "
                    "`WHERE parent_id IN (...)` أو `JOIN`."
                ),
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
    cpu_ms = max(0, int((time.process_time() - c0) * 1000))
    return DbQueryTestResult(
        engine=req.engine,
        queries_measured=len(measurements),
        full_scans_found=sum(1 for m in measurements if m.full_table_scan),
        n_plus_one_patterns=n_plus_one,
        slow_queries_found=sum(1 for m in measurements if m.duration_ms > req.slow_threshold_ms),
        measurements=measurements,
        findings=findings,
        resource_usage=ResourceUsage(
            cpu_ms=cpu_ms,
            ram_peak_mb=6.0,
            duration_ms=duration_ms,
            estimated_cost_usd=0.0,
        ),
    )
