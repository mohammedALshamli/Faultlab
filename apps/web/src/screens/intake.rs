use faultlab_contracts::{
    EvidenceKind, IntakeRequest, IntakeRunRecord, RetestFindingRequest, RetestState, Severity,
};
use leptos::prelude::*;

use crate::Locale;

pub const VULNERABLE_DOCKERFILE_SAMPLE: &str =
    "FROM node:latest\nWORKDIR /app\nCOPY . .\nCMD [\"node\", \"server.js\"]\n";

pub const HARDENED_DOCKERFILE_SAMPLE: &str = "FROM rust:1-alpine AS builder\nWORKDIR /app\nCOPY . .\nRUN cargo build --release\n\nFROM debian:bookworm-slim\nRUN useradd -r appuser\nUSER appuser\nHEALTHCHECK CMD curl -fsS http://127.0.0.1:4000/health/live || exit 1\nCMD [\"/usr/local/bin/app\"]\n";

pub const SAMPLE_CI_WORKFLOW: &str = "name: CI\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: cargo test --workspace\n";

fn severity_badge_class(sev: Severity) -> &'static str {
    match sev {
        Severity::Critical | Severity::High => "border-red-800/80 bg-red-950/60 text-red-200",
        Severity::Medium => "border-amber-800/80 bg-amber-950/60 text-amber-200",
        Severity::Low | Severity::Info => "border-zinc-700 bg-zinc-900 text-zinc-300",
    }
}

fn severity_label(sev: Severity) -> &'static str {
    match sev {
        Severity::Critical => "CRITICAL",
        Severity::High => "HIGH",
        Severity::Medium => "MEDIUM",
        Severity::Low => "LOW",
        Severity::Info => "INFO",
    }
}

fn evidence_kind_label(kind: EvidenceKind) -> &'static str {
    match kind {
        EvidenceKind::Measured => "MEASURED",
        EvidenceKind::StaticAnalysis => "STATIC_ANALYSIS",
        EvidenceKind::Predicted => "PREDICTED",
    }
}

fn retest_label(state: RetestState) -> &'static str {
    match state {
        RetestState::NotRetested => "NOT_RETESTED",
        RetestState::PassedRetest => "PASSED_RETEST",
        RetestState::StillFailing => "STILL_FAILING",
    }
}

fn retest_badge_class(state: RetestState) -> &'static str {
    match state {
        RetestState::PassedRetest => "border-emerald-800/80 bg-emerald-950/60 text-emerald-200",
        RetestState::StillFailing => "border-red-800/80 bg-red-950/60 text-red-200",
        RetestState::NotRetested => "border-zinc-700 bg-zinc-950 text-zinc-400",
    }
}

#[component]
pub fn IntakeScreen(locale: ReadSignal<Locale>) -> impl IntoView {
    let (repo_url, set_repo_url) =
        signal("https://github.com/mohammedALshamli/Faultlab".to_string());
    let (branch, set_branch) = signal("main".to_string());
    let (dockerfile, set_dockerfile) = signal(VULNERABLE_DOCKERFILE_SAMPLE.to_string());
    let (ci_workflow, set_ci_workflow) = signal(String::new());
    let (submitting, set_submitting) = signal(false);
    let (error_msg, set_error_msg) = signal(Option::<String>::None);
    let (active_run, set_active_run) = signal(Option::<IntakeRunRecord>::None);

    let on_run_intake = move |_| {
        if submitting.get() {
            return;
        }
        set_submitting.set(true);
        set_error_msg.set(None);

        let payload = IntakeRequest {
            repo_url: repo_url.get(),
            branch: branch.get(),
            dockerfile_content: Some(dockerfile.get()),
            ci_workflow_content: Some(ci_workflow.get()),
            locale: locale.get().lang().to_string(),
        };

        wasm_bindgen_futures::spawn_local(async move {
            let req = gloo_net::http::Request::post("/api/v1/intake/runs").json(&payload);
            match req {
                Ok(builder) => match builder.send().await {
                    Ok(resp) if resp.ok() => match resp.json::<IntakeRunRecord>().await {
                        Ok(record) => set_active_run.set(Some(record)),
                        Err(e) => set_error_msg.set(Some(format!("Decode error: {e}"))),
                    },
                    Ok(resp) => {
                        let txt = resp.text().await.unwrap_or_default();
                        set_error_msg.set(Some(format!("HTTP {}: {txt}", resp.status())));
                    }
                    Err(e) => set_error_msg.set(Some(format!("Network error: {e}"))),
                },
                Err(e) => set_error_msg.set(Some(format!("Request error: {e}"))),
            }
            set_submitting.set(false);
        });
    };

    let trigger_retest = move |run_id: String, finding_id: String| {
        let payload = RetestFindingRequest {
            finding_id: finding_id.clone(),
            dockerfile_content: Some(dockerfile.get()),
            ci_workflow_content: Some(ci_workflow.get()),
        };
        wasm_bindgen_futures::spawn_local(async move {
            let url = format!("/api/v1/intake/runs/{run_id}/retest/{finding_id}");
            if let Ok(builder) = gloo_net::http::Request::post(&url).json(&payload) {
                if let Ok(resp) = builder.send().await {
                    if resp.ok() {
                        if let Ok(updated) = resp.json::<IntakeRunRecord>().await {
                            set_active_run.set(Some(updated));
                        }
                    }
                }
            }
        });
    };

    view! {
        <div class="space-y-5" data-testid="intake-screen">
            // Form Card
            <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <span class="font-mono text-xs text-zinc-400">
                            "SCREEN 01 / 07 · LIVE PYTHON ANALYSIS ENGINE"
                        </span>
                        <h1 data-testid="active-screen-title" class="text-xl font-bold text-zinc-100 mt-0.5">
                            {move || match locale.get() {
                                Locale::En => "GitHub Intake & Assurance",
                                Locale::Ar => "استلام المستودع والفحص",
                            }}
                        </h1>
                    </div>
                    <div class="flex flex-wrap gap-2 text-xs">
                        <button
                            type="button"
                            data-testid="preset-vulnerable"
                            class="px-2.5 py-1 rounded border border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500 cursor-pointer"
                            on:click=move |_| {
                                set_dockerfile.set(VULNERABLE_DOCKERFILE_SAMPLE.to_string());
                                set_ci_workflow.set(String::new());
                            }
                        >
                            {move || match locale.get() {
                                Locale::En => "Load Vulnerable Sample",
                                Locale::Ar => "تحميل عينة بها عيوب",
                            }}
                        </button>
                        <button
                            type="button"
                            data-testid="preset-hardened"
                            class="px-2.5 py-1 rounded border border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500 cursor-pointer"
                            on:click=move |_| {
                                set_dockerfile.set(HARDENED_DOCKERFILE_SAMPLE.to_string());
                                set_ci_workflow.set(SAMPLE_CI_WORKFLOW.to_string());
                            }
                        >
                            {move || match locale.get() {
                                Locale::En => "Load Hardened Sample",
                                Locale::Ar => "تحميل عينة محصّنة",
                            }}
                        </button>
                    </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <label class="md:col-span-2 space-y-1">
                        <span class="text-zinc-400">
                            {move || match locale.get() {
                                Locale::En => "GitHub Repository URL",
                                Locale::Ar => "رابط مستودع GitHub",
                            }}
                        </span>
                        <input
                            type="url"
                            dir="ltr"
                            data-testid="intake-repo-url"
                            class="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-100 font-mono text-xs"
                            prop:value=move || repo_url.get()
                            on:input=move |ev| set_repo_url.set(event_target_value(&ev))
                        />
                    </label>
                    <label class="space-y-1">
                        <span class="text-zinc-400">
                            {move || match locale.get() {
                                Locale::En => "Branch",
                                Locale::Ar => "الفرع",
                            }}
                        </span>
                        <input
                            type="text"
                            dir="ltr"
                            data-testid="intake-branch"
                            class="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-100 font-mono text-xs"
                            prop:value=move || branch.get()
                            on:input=move |ev| set_branch.set(event_target_value(&ev))
                        />
                    </label>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <label class="space-y-1">
                        <span class="text-zinc-400">
                            {move || match locale.get() {
                                Locale::En => "Dockerfile (for real validation & cost check)",
                                Locale::Ar => "ملف Dockerfile (للتحقق الفعلي وفحص التكلفة)",
                            }}
                        </span>
                        <textarea
                            rows="5"
                            dir="ltr"
                            data-testid="intake-dockerfile"
                            class="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-100 font-mono text-xs"
                            prop:value=move || dockerfile.get()
                            on:input=move |ev| set_dockerfile.set(event_target_value(&ev))
                        />
                    </label>
                    <label class="space-y-1">
                        <span class="text-zinc-400">
                            {move || match locale.get() {
                                Locale::En => "CI Workflow YAML (.github/workflows/ci.yml)",
                                Locale::Ar => "ملف CI (.github/workflows/ci.yml)",
                            }}
                        </span>
                        <textarea
                            rows="5"
                            dir="ltr"
                            data-testid="intake-ci"
                            class="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-100 font-mono text-xs"
                            prop:value=move || ci_workflow.get()
                            on:input=move |ev| set_ci_workflow.set(event_target_value(&ev))
                        />
                    </label>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-3">
                    <span class="font-mono text-xs text-zinc-500">
                        "COST: $0.00 · LOCAL ISOLATED ANALYSIS"
                    </span>
                    <button
                        type="button"
                        data-testid="intake-submit"
                        disabled=move || submitting.get()
                        class="px-4 py-2 rounded-lg bg-zinc-100 text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
                        on:click=on_run_intake
                    >
                        {move || match (submitting.get(), locale.get()) {
                            (true, Locale::En) => "Analyzing...",
                            (true, Locale::Ar) => "جاري الفحص...",
                            (false, Locale::En) => "Run Intake Assurance",
                            (false, Locale::Ar) => "تشغيل فحص الاستلام",
                        }}
                    </button>
                </div>

                {move || error_msg.get().map(|err| view! {
                    <div data-testid="intake-error" class="p-3 rounded-lg border border-red-800 bg-red-950/50 text-xs text-red-200 font-mono">
                        {err}
                    </div>
                })}
            </div>

            // Live Evidence Results
            {move || active_run.get().map(|run| {
                let run_id_for_retest = run.id.clone();
                let stack = run.stack.clone();
                let usage = run.resource_usage.clone();
                let findings = run.findings.clone();
                let findings_count = findings.len();

                view! {
                    <div data-testid="intake-results" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                            <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-1">
                                <div class="text-zinc-500 uppercase font-mono">
                                    {move || match locale.get() {
                                        Locale::En => "Minimal-Cost VPS Tier",
                                        Locale::Ar => "أقل خادم VPS مناسب",
                                    }}
                                </div>
                                <div class="font-semibold text-zinc-100"><bdi dir="ltr">{stack.lowest_cost_tier.clone()}</bdi></div>
                                <div class="font-mono text-zinc-400">
                                    {format!("${:.2}/mo · {}", stack.estimated_monthly_usd, stack.languages.join(", "))}
                                </div>
                            </div>
                            <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-1">
                                <div class="text-zinc-500 uppercase font-mono">
                                    {move || match locale.get() {
                                        Locale::En => "Measured QA Resource Usage",
                                        Locale::Ar => "استهلاك موارد الفحص المقاس",
                                    }}
                                </div>
                                <div class="font-mono text-zinc-100">
                                    {format!("{} ms wall · {} ms CPU", usage.duration_ms, usage.cpu_ms)}
                                </div>
                                <div class="font-mono text-zinc-400">
                                    {format!("{:.2} MB peak RAM · ${:.2}", usage.ram_peak_mb, usage.estimated_cost_usd)}
                                </div>
                            </div>
                            <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-1">
                                <div class="text-zinc-500 uppercase font-mono">
                                    {move || match locale.get() {
                                        Locale::En => "Evidence Findings",
                                        Locale::Ar => "نتائج الأدلة المرصودة",
                                    }}
                                </div>
                                <div data-testid="findings-count" class="text-lg font-bold font-mono text-zinc-100">
                                    {findings_count}
                                </div>
                                <div class="font-mono text-zinc-400">
                                    <bdi dir="ltr">{run.id.clone()}</bdi>
                                </div>
                            </div>
                        </div>

                        <div class="space-y-3">
                            {findings.into_iter().map(|finding| {
                                let fid = finding.id.clone();
                                let fid_retest = finding.id.clone();
                                let rid_retest = run_id_for_retest.clone();
                                let card_tid = format!("finding-card-{fid}");
                                let state_tid = format!("retest-state-{fid}");
                                let btn_tid = format!("retest-btn-{fid}");
                                let sev = finding.severity;
                                let ev_kind = finding.evidence_kind;
                                let rstate = finding.retest_state;
                                let fix_en = finding.fix_en.clone();
                                let fix_ar = finding.fix_ar.clone();
                                let evidence = finding.measured_evidence.clone();
                                let cost = finding.estimated_cost_usd;

                                view! {
                                    <div data-testid=card_tid class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2.5 text-xs">
                                        <div class="flex flex-wrap items-center justify-between gap-2">
                                            <div class="flex flex-wrap items-center gap-2">
                                                <span class=format!("px-2 py-0.5 rounded border font-mono font-semibold {}", severity_badge_class(sev))>
                                                    {severity_label(sev)}
                                                </span>
                                                <span class="font-mono font-semibold text-zinc-100">
                                                    <bdi dir="ltr">{fid.clone()}</bdi>
                                                </span>
                                                <span class="px-2 py-0.5 rounded border border-zinc-800 bg-zinc-950 font-mono text-zinc-400">
                                                    {evidence_kind_label(ev_kind)}
                                                </span>
                                            </div>
                                            <div class="flex items-center gap-2">
                                                <span class="font-mono text-zinc-400">
                                                    {format!("+${cost:.2}/mo")}
                                                </span>
                                                <span data-testid=state_tid class=format!("px-2 py-0.5 rounded border font-mono {}", retest_badge_class(rstate))>
                                                    {retest_label(rstate)}
                                                </span>
                                                <button
                                                    type="button"
                                                    data-testid=btn_tid
                                                    class="px-2.5 py-1 rounded border border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-zinc-500 cursor-pointer"
                                                    on:click=move |_| trigger_retest(rid_retest.clone(), fid_retest.clone())
                                                >
                                                    {move || match locale.get() {
                                                        Locale::En => "Retest",
                                                        Locale::Ar => "إعادة الفحص",
                                                    }}
                                                </button>
                                            </div>
                                        </div>
                                        <div class="p-2.5 rounded bg-zinc-950 border border-zinc-800/80 font-mono text-zinc-300">
                                            <bdi dir="ltr">{evidence}</bdi>
                                        </div>
                                        <div class="text-zinc-300">
                                            <span class="font-semibold text-zinc-100 me-1.5">
                                                {move || match locale.get() {
                                                    Locale::En => "Fix:",
                                                    Locale::Ar => "الحل:",
                                                }}
                                            </span>
                                            {move || match locale.get() {
                                                Locale::En => fix_en.clone(),
                                                Locale::Ar => fix_ar.clone(),
                                            }}
                                        </div>
                                    </div>
                                }
                            }).collect_view()}
                        </div>
                    </div>
                }
            })}
        </div>
    }
}
