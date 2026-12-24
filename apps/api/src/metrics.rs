use std::collections::BTreeMap;
use std::fmt::Write;
use std::sync::Mutex;
use std::time::Instant;

const BUCKETS: [f64; 8] = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0];

#[derive(Debug, Default)]
struct HistogramSeries {
    bucket_counts: [u64; 8],
    count: u64,
    sum: f64,
}

#[derive(Debug)]
pub struct MetricsRegistry {
    started_at: Instant,
    inner: Mutex<MetricsInner>,
}

#[derive(Debug, Default)]
struct MetricsInner {
    requests: BTreeMap<(String, String, String), u64>,
    durations: BTreeMap<(String, String, String), HistogramSeries>,
}

impl Default for MetricsRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl MetricsRegistry {
    pub fn new() -> Self {
        Self {
            started_at: Instant::now(),
            inner: Mutex::new(MetricsInner::default()),
        }
    }

    pub fn observe(&self, method: &str, route: &str, status_code: u16, duration_sec: f64) {
        let key = (
            method.to_string(),
            route.to_string(),
            status_code.to_string(),
        );
        if let Ok(mut guard) = self.inner.lock() {
            *guard.requests.entry(key.clone()).or_insert(0) += 1;
            let hist = guard.durations.entry(key).or_default();
            for (i, b) in BUCKETS.iter().enumerate() {
                if duration_sec <= *b {
                    hist.bucket_counts[i] += 1;
                }
            }
            hist.count += 1;
            hist.sum += duration_sec;
        }
    }

    pub fn render(&self) -> String {
        let mut out = String::new();
        let uptime = self.started_at.elapsed().as_secs_f64();

        let _ = writeln!(
            out,
            "# HELP faultlab_api_process_uptime_seconds Process uptime in seconds."
        );
        let _ = writeln!(out, "# TYPE faultlab_api_process_uptime_seconds gauge");
        let _ = writeln!(out, "faultlab_api_process_uptime_seconds {:.3}", uptime);

        let _ = writeln!(
            out,
            "# HELP faultlab_api_http_requests_total Total HTTP requests received by FaultLab Control Plane API"
        );
        let _ = writeln!(out, "# TYPE faultlab_api_http_requests_total counter");

        if let Ok(guard) = self.inner.lock() {
            for ((method, route, status), count) in &guard.requests {
                let _ = writeln!(
                    out,
                    "faultlab_api_http_requests_total{{method=\"{}\",route=\"{}\",status_code=\"{}\"}} {}",
                    escape_label(method),
                    escape_label(route),
                    escape_label(status),
                    count
                );
            }

            let _ = writeln!(
                out,
                "# HELP faultlab_api_http_request_duration_seconds HTTP request latency in seconds"
            );
            let _ = writeln!(
                out,
                "# TYPE faultlab_api_http_request_duration_seconds histogram"
            );

            for ((method, route, status), hist) in &guard.durations {
                let m = escape_label(method);
                let r = escape_label(route);
                let s = escape_label(status);
                for (i, b) in BUCKETS.iter().enumerate() {
                    let _ = writeln!(
                        out,
                        "faultlab_api_http_request_duration_seconds_bucket{{le=\"{}\",method=\"{}\",route=\"{}\",status_code=\"{}\"}} {}",
                        b, m, r, s, hist.bucket_counts[i]
                    );
                }
                let _ = writeln!(
                    out,
                    "faultlab_api_http_request_duration_seconds_bucket{{le=\"+Inf\",method=\"{}\",route=\"{}\",status_code=\"{}\"}} {}",
                    m, r, s, hist.count
                );
                let _ = writeln!(
                    out,
                    "faultlab_api_http_request_duration_seconds_sum{{method=\"{}\",route=\"{}\",status_code=\"{}\"}} {:.6}",
                    m, r, s, hist.sum
                );
                let _ = writeln!(
                    out,
                    "faultlab_api_http_request_duration_seconds_count{{method=\"{}\",route=\"{}\",status_code=\"{}\"}} {}",
                    m, r, s, hist.count
                );
            }
        }

        out
    }
}

fn escape_label(raw: &str) -> String {
    raw.replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
}
