use faultlab_contracts::{EngineJobRequest, EngineKind, RunnerCapabilities};
use serde::{Deserialize, Serialize};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SandboxCommand {
    pub program: String,
    pub args: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SandboxLimits {
    pub memory_mb: u32,
    pub cpus: f64,
    pub pids_limit: u32,
    pub timeout_secs: u64,
    pub read_only_fs: bool,
    pub disable_network: bool,
}

impl Default for SandboxLimits {
    fn default() -> Self {
        Self {
            memory_mb: 256,
            cpus: 0.5,
            pids_limit: 128,
            timeout_secs: 60,
            read_only_fs: true,
            disable_network: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecutionReport {
    pub program: String,
    pub exit_code: Option<i32>,
    pub timed_out: bool,
    pub duration_ms: u64,
    pub stdout: String,
    pub stderr: String,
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
    build_isolated_container_command_with_limits(image, cmd, &SandboxLimits::default(), None)
}

pub fn build_isolated_container_command_with_limits(
    image: &str,
    cmd: &[&str],
    limits: &SandboxLimits,
    workdir_mount: Option<(&str, &str)>,
) -> SandboxCommand {
    let mut args = vec![
        "run".to_string(),
        "--rm".to_string(),
        "--cap-drop=ALL".to_string(),
        "--security-opt=no-new-privileges:true".to_string(),
        format!("--memory={}m", limits.memory_mb),
        format!("--cpus={}", limits.cpus),
        format!("--pids-limit={}", limits.pids_limit),
    ];
    if limits.read_only_fs {
        args.push("--read-only".to_string());
    }
    if limits.disable_network {
        args.push("--network=none".to_string());
    }
    if let Some((host_dir, container_dir)) = workdir_mount {
        args.push("-v".to_string());
        args.push(format!("{host_dir}:{container_dir}:ro"));
        args.push("-w".to_string());
        args.push(container_dir.to_string());
    }
    args.push(image.to_string());
    args.extend(cmd.iter().map(|s| (*s).to_string()));
    SandboxCommand {
        program: "docker".to_string(),
        args,
    }
}

/// Executes a bounded command with wall-clock timeout enforcement (kills child on timeout).
pub fn execute_bounded_command(
    cmd: &SandboxCommand,
    timeout_secs: u64,
) -> Result<ExecutionReport, String> {
    let started = Instant::now();
    let mut child = Command::new(&cmd.program)
        .args(&cmd.args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("failed to spawn {}: {e}", cmd.program))?;

    let deadline = Duration::from_secs(timeout_secs.max(1));
    let mut timed_out = false;

    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) => {
                if started.elapsed() >= deadline {
                    timed_out = true;
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
                std::thread::sleep(Duration::from_millis(15));
            }
            Err(e) => return Err(format!("wait error: {e}")),
        }
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("failed collecting output: {e}"))?;

    Ok(ExecutionReport {
        program: cmd.program.clone(),
        exit_code: if timed_out {
            None
        } else {
            output.status.code()
        },
        timed_out,
        duration_ms: started.elapsed().as_millis() as u64,
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
    })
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
    fn custom_limits_and_mount_are_applied() {
        let limits = SandboxLimits {
            memory_mb: 128,
            cpus: 0.25,
            pids_limit: 64,
            timeout_secs: 15,
            read_only_fs: true,
            disable_network: true,
        };
        let cmd = build_isolated_container_command_with_limits(
            "python:3.12-slim",
            &["pytest", "-q"],
            &limits,
            Some(("/tmp/repo", "/work")),
        );
        assert!(cmd.args.contains(&"--memory=128m".to_string()));
        assert!(cmd.args.contains(&"--cpus=0.25".to_string()));
        assert!(cmd.args.contains(&"--pids-limit=64".to_string()));
        assert!(cmd.args.contains(&"/tmp/repo:/work:ro".to_string()));
    }

    #[test]
    fn bounded_command_runs_and_captures_output() {
        let cmd = if cfg!(windows) {
            SandboxCommand {
                program: "cmd".into(),
                args: vec!["/C".into(), "echo".into(), "faultlab-ok".into()],
            }
        } else {
            SandboxCommand {
                program: "sh".into(),
                args: vec!["-c".into(), "echo faultlab-ok".into()],
            }
        };
        let report = execute_bounded_command(&cmd, 5).expect("execute bounded command");
        assert!(!report.timed_out);
        assert_eq!(report.exit_code, Some(0));
        assert!(report.stdout.contains("faultlab-ok"));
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
