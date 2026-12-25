use faultlab_contracts::{EngineJobRequest, EngineKind, RunnerCapabilities};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SandboxCommand {
    pub program: String,
    pub args: Vec<String>,
}

pub fn detect_capabilities() -> RunnerCapabilities {
    RunnerCapabilities {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        isolation_tier: "rootless_container".to_string(),
        allow_emulation: false,
        max_memory_mb: 256,
    }
}

/// Builds a hardened, minimal-resource container command for untrusted workloads.
pub fn build_isolated_container_command(image: &str, cmd: &[&str]) -> SandboxCommand {
    let mut args = vec![
        "run".to_string(),
        "--rm".to_string(),
        "--read-only".to_string(),
        "--cap-drop=ALL".to_string(),
        "--security-opt=no-new-privileges:true".to_string(),
        "--network=none".to_string(),
        "--memory=256m".to_string(),
        "--cpus=0.5".to_string(),
        "--pids-limit=128".to_string(),
        image.to_string(),
    ];
    args.extend(cmd.iter().map(|s| (*s).to_string()));
    SandboxCommand {
        program: "docker".to_string(),
        args,
    }
}

/// Constructs a decoupled HTTP job payload for the separate Python `engines/` service.
pub fn build_engine_dispatch_payload(
    job_id: &str,
    engine: EngineKind,
    target_ref: &str,
    locale: &str,
) -> EngineJobRequest {
    EngineJobRequest {
        job_id: job_id.to_string(),
        engine,
        target_ref: target_ref.to_string(),
        locale: locale.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn isolated_container_enforces_hardening_and_minimal_limits() {
        let cmd = build_isolated_container_command("alpine:3.21", &["echo", "ok"]);
        assert_eq!(cmd.program, "docker");
        assert!(cmd.args.contains(&"--read-only".to_string()));
        assert!(cmd.args.contains(&"--cap-drop=ALL".to_string()));
        assert!(cmd.args.contains(&"--network=none".to_string()));
        assert!(cmd.args.contains(&"--memory=256m".to_string()));
        assert!(cmd.args.contains(&"--pids-limit=128".to_string()));
    }

    #[test]
    fn engine_dispatch_payload_serializes_cleanly() {
        let payload = build_engine_dispatch_payload("job_01", EngineKind::Security, "HEAD", "ar");
        let json = serde_json::to_string(&payload).expect("serialize job");
        assert!(json.contains("\"engine\":\"security\""));
        assert!(json.contains("\"locale\":\"ar\""));
    }

    #[test]
    fn capabilities_default_to_rootless_container() {
        let caps = detect_capabilities();
        assert_eq!(caps.isolation_tier, "rootless_container");
        assert!(!caps.allow_emulation);
        assert_eq!(caps.max_memory_mb, 256);
    }
}
