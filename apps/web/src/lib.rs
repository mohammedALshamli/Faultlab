pub mod screens;

use faultlab_contracts::{ReadinessResponse, StreamTick};
use leptos::prelude::*;
use screens::intake::IntakeScreen;
use wasm_bindgen::closure::Closure;
use wasm_bindgen::JsCast;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Locale {
    En,
    Ar,
}

impl Locale {
    pub fn dir(self) -> &'static str {
        match self {
            Self::En => "ltr",
            Self::Ar => "rtl",
        }
    }

    pub fn lang(self) -> &'static str {
        match self {
            Self::En => "en",
            Self::Ar => "ar",
        }
    }

    pub fn toggle(self) -> Self {
        match self {
            Self::En => Self::Ar,
            Self::Ar => Self::En,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ScreenDef {
    pub id: &'static str,
    pub number: u8,
    pub title_en: &'static str,
    pub title_ar: &'static str,
    pub scope_en: &'static str,
    pub scope_ar: &'static str,
}

pub const SCREENS: [ScreenDef; 7] = [
    ScreenDef {
        id: "intake",
        number: 1,
        title_en: "GitHub Intake & Assurance",
        title_ar: "استلام المستودع والفحص",
        scope_en: "Repository intake, stack discovery, Docker/CI validation, and isolated runner dispatch.",
        scope_ar: "استلام المستودع، اكتشاف التقنيات، التحقق من Docker و CI، وإرسال المهام للـ Runner المعزول.",
    },
    ScreenDef {
        id: "scale_lab",
        number: 2,
        title_en: "Scale Lab",
        title_ar: "مختبر التوسّع",
        scope_en: "Load and failure testing with resource consumption accounting (CPU, RAM, latency, cost).",
        scope_ar: "اختبارات الحمل والأعطال مع قياس استهلاك الموارد (المعالج، الذاكرة، التأخير، التكلفة).",
    },
    ScreenDef {
        id: "run_replay",
        number: 3,
        title_en: "Run Replay",
        title_ar: "إعادة تشغيل المسار",
        scope_en: "Step-by-step synchronized timeline replay across pipeline stages, logs, and metrics.",
        scope_ar: "إعادة عرض زمني متزامن عبر مراحل خط الفحص والسجلات والمقاييس.",
    },
    ScreenDef {
        id: "observability",
        number: 4,
        title_en: "Observability & SVG Charts",
        title_ar: "المراقبة والرسوم البيانية",
        scope_en: "Live SSE telemetry stream, SVG resource sparklines, and Prometheus/log correlation.",
        scope_ar: "بث قياسات SSE اللحظي، رسوم SVG للموارد، وربط Prometheus والسجلات.",
    },
    ScreenDef {
        id: "vps_sizing",
        number: 5,
        title_en: "Minimal-Cost VPS Sizing",
        title_ar: "تحجيم الخوادم بأقل تكلفة",
        scope_en: "Lowest-cost hosting and VPS/cloud sizing backed by measured QA resource metrics.",
        scope_ar: "اختيار أقل تكلفة استضافة وخوادم VPS/سحابة بناءً على قياسات اختبارات الجودة الفعلية.",
    },
    ScreenDef {
        id: "security_migration",
        number: 6,
        title_en: "Security & Migration",
        title_ar: "الأمن والترحيل",
        scope_en: "Checkov, Ansible, FortiGate config analysis, AI/MCP security, and migration readiness.",
        scope_ar: "فحص Checkov و Ansible، تحليل FortiGate، أمن AI/MCP، وجاهزية الترحيل.",
    },
    ScreenDef {
        id: "assurance_report",
        number: 7,
        title_en: "Assurance Report (EN/AR)",
        title_ar: "تقرير الضمان (عربي/إنجليزي)",
        scope_en: "Evidence-based bilingual PDF/Web report: severity, measured evidence, fix, cost, and retest state.",
        scope_ar: "تقرير ثنائي اللغة مبني على الأدلة: الخطورة، الدليل المقاس، الحل، التكلفة، وحالة إعادة الاختبار.",
    },
];

fn apply_document_direction(locale: Locale) {
    if let Some(window) = web_sys::window() {
        if let Some(document) = window.document() {
            if let Some(root) = document.document_element() {
                let _ = root.set_attribute("dir", locale.dir());
                let _ = root.set_attribute("lang", locale.lang());
            }
        }
    }
}

#[component]
pub fn App() -> impl IntoView {
    let (locale, set_locale) = signal(Locale::En);
    let (active_screen, set_active_screen) = signal(0usize);
    let (api_status, set_api_status) = signal(String::from("connecting"));
    let (last_tick, set_last_tick) = signal(Option::<StreamTick>::None);
    let (cpu_history, set_cpu_history) = signal(vec![12.0_f64, 13.5, 15.0, 13.5, 16.5]);

    Effect::new(move |_| {
        apply_document_direction(locale.get());
    });

    // Fetch /health/ready from Rust Axum Control Plane API
    Effect::new(move |_| {
        wasm_bindgen_futures::spawn_local(async move {
            match gloo_net::http::Request::get("/health/ready").send().await {
                Ok(resp) if resp.ok() => match resp.json::<ReadinessResponse>().await {
                    Ok(ready) => set_api_status.set(ready.status),
                    Err(_) => set_api_status.set("decode_error".into()),
                },
                _ => set_api_status.set("offline".into()),
            }
        });
    });

    // Connect to /api/v1/stream SSE live telemetry
    Effect::new(move |_| {
        if let Ok(es) = web_sys::EventSource::new("/api/v1/stream") {
            let on_msg = Closure::<dyn FnMut(web_sys::MessageEvent)>::new(
                move |evt: web_sys::MessageEvent| {
                    if let Some(raw) = evt.data().as_string() {
                        if let Ok(tick) = serde_json::from_str::<StreamTick>(&raw) {
                            let cpu = tick.cpu_pct;
                            set_last_tick.set(Some(tick));
                            set_cpu_history.update(|vals| {
                                vals.push(cpu);
                                if vals.len() > 12 {
                                    vals.remove(0);
                                }
                            });
                        }
                    }
                },
            );
            let _ =
                es.add_event_listener_with_callback("telemetry", on_msg.as_ref().unchecked_ref());
            on_msg.forget();
            // Keep EventSource alive for the lifetime of the SPA root
            std::mem::forget(es);
        }
    });

    let current_screen = move || SCREENS[active_screen.get()];
    let sparkline_points = move || {
        let vals = cpu_history.get();
        let len = vals.len().max(2) as f64;
        vals.iter()
            .enumerate()
            .map(|(idx, v)| {
                let x = (idx as f64 / (len - 1.0)) * 220.0;
                let y = 44.0 - ((*v / 40.0).clamp(0.0, 1.0) * 38.0);
                format!("{x:.1},{y:.1}")
            })
            .collect::<Vec<_>>()
            .join(" ")
    };

    view! {
        <div
            class="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col"
            dir=move || locale.get().dir()
            data-testid="faultlab-shell"
        >
            // Header
            <header class="border-b border-zinc-800 bg-zinc-950/90 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                    <span class="px-2 py-0.5 rounded border border-zinc-700 bg-zinc-900 font-mono text-xs font-semibold tracking-wider text-zinc-100">
                        "FAULTLAB"
                    </span>
                    <span class="text-xs text-zinc-400">
                        {move || match locale.get() {
                            Locale::En => "Software & Infrastructure Assurance · Minimal-Cost Scaffold",
                            Locale::Ar => "منصة ضمان البرمجيات والبنية التحتية · الهيكل الأساسي بأقل تكلفة",
                        }}
                    </span>
                </div>

                <div class="flex flex-wrap items-center gap-2 text-xs">
                    <span
                        data-testid="api-status-badge"
                        class="px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 font-mono text-zinc-300"
                    >
                        {move || format!("API: {}", api_status.get())}
                    </span>
                    <span
                        data-testid="sse-status-badge"
                        class="px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 font-mono text-zinc-300"
                    >
                        {move || match last_tick.get() {
                            Some(t) => format!("SSE #{} · {:.1}% CPU · {} MB", t.seq, t.cpu_pct, t.ram_mb),
                            None => "SSE: waiting".into(),
                        }}
                    </span>
                    <button
                        type="button"
                        data-testid="locale-toggle"
                        class="px-3 py-1 rounded border border-zinc-700 bg-zinc-100 text-zinc-950 font-semibold hover:bg-zinc-200 cursor-pointer"
                        on:click=move |_| set_locale.update(|l| *l = l.toggle())
                    >
                        {move || match locale.get() {
                            Locale::En => "العربية (RTL)",
                            Locale::Ar => "English (LTR)",
                        }}
                    </button>
                </div>
            </header>

            // Main Shell: Sidebar (7 screens) + Content Area
            <div class="flex-1 flex flex-col md:flex-row">
                <aside class="w-full md:w-72 border-b md:border-b-0 md:border-e border-zinc-800 bg-zinc-950 p-4 space-y-1.5">
                    <div class="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        {move || match locale.get() {
                            Locale::En => "7 Assurance Screens",
                            Locale::Ar => "الشاشات السبع للمنصة",
                        }}
                    </div>
                    {SCREENS
                        .iter()
                        .enumerate()
                        .map(|(idx, screen)| {
                            let num = screen.number;
                            let title_en = screen.title_en;
                            let title_ar = screen.title_ar;
                            let test_id = format!("nav-screen-{}", screen.id);
                            view! {
                                <button
                                    type="button"
                                    data-testid=test_id
                                    class=move || {
                                        if active_screen.get() == idx {
                                            "w-full text-start px-3 py-2 rounded-lg border border-zinc-600 bg-zinc-900 text-zinc-100 text-xs font-medium flex items-center gap-2.5 cursor-pointer"
                                        } else {
                                            "w-full text-start px-3 py-2 rounded-lg border border-transparent hover:border-zinc-800 hover:bg-zinc-900/50 text-zinc-400 text-xs flex items-center gap-2.5 cursor-pointer"
                                        }
                                    }
                                    on:click=move |_| set_active_screen.set(idx)
                                >
                                    <span class="font-mono text-zinc-500">{format!("0{num}")}</span>
                                    <span>
                                        {move || match locale.get() {
                                            Locale::En => title_en,
                                            Locale::Ar => title_ar,
                                        }}
                                    </span>
                                </button>
                            }
                        })
                        .collect_view()}
                </aside>

                <main class="flex-1 p-5 sm:p-8 space-y-6 max-w-4xl">
                    {move || if active_screen.get() == 0 {
                        view! { <IntakeScreen locale=locale /> }.into_any()
                    } else {
                        view! {
                            <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <span class="font-mono text-xs text-zinc-400">
                                        {move || format!("SCREEN 0{} / 07 · SCAFFOLD VERIFIED", current_screen().number)}
                                    </span>
                                    <span class="px-2 py-0.5 rounded border border-zinc-700 bg-zinc-950 font-mono text-xs text-zinc-300">
                                        "COST: $0.00 (NO PAID STEPS)"
                                    </span>
                                </div>
                                <h1 data-testid="active-screen-title" class="text-xl font-bold text-zinc-100">
                                    {move || match locale.get() {
                                        Locale::En => current_screen().title_en,
                                        Locale::Ar => current_screen().title_ar,
                                    }}
                                </h1>
                                <p class="text-sm text-zinc-400 leading-relaxed">
                                    {move || match locale.get() {
                                        Locale::En => current_screen().scope_en,
                                        Locale::Ar => current_screen().scope_ar,
                                    }}
                                </p>
                            </div>
                        }.into_any()
                    }}

                    // Live SVG Telemetry Sparkline + Evidence Contract Summary
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2">
                            <div class="text-xs font-semibold text-zinc-300">
                                {move || match locale.get() {
                                    Locale::En => "Live SSE Telemetry (SVG)",
                                    Locale::Ar => "القياسات اللحظية عبر SSE (SVG)",
                                }}
                            </div>
                            <svg
                                data-testid="telemetry-svg"
                                viewBox="0 0 220 48"
                                class="w-full h-14 rounded bg-zinc-950 border border-zinc-800 p-1"
                            >
                                <polyline
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2"
                                    class="text-zinc-200"
                                    points=sparkline_points
                                />
                            </svg>
                            <p class="text-xs text-zinc-500">
                                {move || match locale.get() {
                                    Locale::En => "Rendered natively in Rust/WASM (Leptos) with zero React or TypeScript.",
                                    Locale::Ar => "مبني بالكامل بلغة Rust/WASM (Leptos) بدون React أو TypeScript.",
                                }}
                            </p>
                        </div>

                        <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2">
                            <div class="text-xs font-semibold text-zinc-300">
                                {move || match locale.get() {
                                    Locale::En => "Evidence-Based Contract Fields",
                                    Locale::Ar => "حقول عقد التقارير المبني على الأدلة",
                                }}
                            </div>
                            <div class="flex flex-wrap gap-1.5 text-xs font-mono">
                                <span class="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800"><bdi dir="ltr">"severity"</bdi></span>
                                <span class="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800"><bdi dir="ltr">"measured_evidence"</bdi></span>
                                <span class="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800"><bdi dir="ltr">"fix"</bdi></span>
                                <span class="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800"><bdi dir="ltr">"estimated_cost_usd"</bdi></span>
                                <span class="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800"><bdi dir="ltr">"retest_state"</bdi></span>
                            </div>
                            <p class="text-xs text-zinc-500">
                                {move || match locale.get() {
                                    Locale::En => "Shared directly from crates/faultlab-contracts.",
                                    Locale::Ar => "مشترك مباشرة من crates/faultlab-contracts.",
                                }}
                            </p>
                        </div>
                    </div>
                </main>
            </div>
        </div>
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locale_direction_mapping_is_symmetric() {
        assert_eq!(Locale::En.dir(), "ltr");
        assert_eq!(Locale::En.lang(), "en");
        assert_eq!(Locale::Ar.dir(), "rtl");
        assert_eq!(Locale::Ar.lang(), "ar");
        assert_eq!(Locale::En.toggle(), Locale::Ar);
        assert_eq!(Locale::Ar.toggle(), Locale::En);
    }

    #[test]
    fn seven_screen_slots_have_bilingual_labels() {
        assert_eq!(SCREENS.len(), 7);
        for (i, screen) in SCREENS.iter().enumerate() {
            assert_eq!(screen.number as usize, i + 1);
            assert!(!screen.title_en.is_empty());
            assert!(!screen.title_ar.is_empty());
        }
    }
}
