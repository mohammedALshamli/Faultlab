use faultlab_contracts::{
    EngineJobRequest, EngineKind, RunnerCapabilities, RunnerTargetCapability,
    UnsupportedTargetReport,
};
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
    let host_os = std::env::consts::OS.to_string();
    let host_arch = std::env::consts::ARCH.to_string();
    let is_linux = host_os == "linux";
    let is_arm64 = host_arch == "aarch64";

    let labels = vec![
        format!("os:{host_os}"),
        format!("arch:{host_arch}"),
        "execution:linux-first".to_string(),
        "isolation:rootless_container".to_string(),
        "targets:linux/amd64,linux/arm64,windows/amd64,bare_metal".to_string(),
    ];

    let supported_targets = vec![
        RunnerTargetCapability {
            target_label: "linux/amd64".to_string(),
            os: "linux".to_string(),
            arch: "x86_64".to_string(),
            environment: "container".to_string(),
            execution_mode: if is_linux && !is_arm64 {
                "native_rootless_container".to_string()
            } else {
                "linux_docker_engine_required".to_string()
            },
            supported: true,
            isolation_tier: "rootless_container".to_string(),
            notes: "Primary FaultLab execution target (cgroups v2, --read-only, --cap-drop=ALL)."
                .to_string(),
        },
        RunnerTargetCapability {
            target_label: "linux/arm64".to_string(),
            os: "linux".to_string(),
            arch: "aarch64".to_string(),
            environment: "container".to_string(),
            execution_mode: if is_linux && is_arm64 {
                "native_rootless_container".to_string()
            } else {
                "contract_only_requires_arm64_runner".to_string()
            },
            supported: is_linux && is_arm64,
            isolation_tier: "rootless_container".to_string(),
            notes: "Requires native ARM64 Linux runner or explicit binfmt/QEMU opt-in; never silently emulated."
                .to_string(),
        },
        RunnerTargetCapability {
            target_label: "windows/amd64".to_string(),
            os: "windows".to_string(),
            arch: "x86_64".to_string(),
            environment: "windows_container".to_string(),
            execution_mode: "unsupported_linux_first_policy".to_string(),
            supported: false,
            isolation_tier: "hyperv_or_wsl2_required".to_string(),
            notes: "FaultLab untrusted container execution is Linux-first; Windows targets report unsupported cleanly instead of weakening isolation."
                .to_string(),
        },
        RunnerTargetCapability {
            target_label: "bare_metal".to_string(),
            os: host_os.clone(),
            arch: host_arch.clone(),
            environment: "bare_metal".to_string(),
            execution_mode: "capability_contract_requires_explicit_opt_in".to_string(),
            supported: false,
            isolation_tier: "hardware_node_no_container_sandbox".to_string(),
            notes: "Bare-metal execution requires dedicated hardware label (`bare-metal-verified`) and explicit isolation waiver."
                .to_string(),
        },
    ];

    let mut unsupported_targets = vec![
        UnsupportedTargetReport {
            target_label: "windows/amd64".to_string(),
            reason_code: "UNSUPPORTED_OS_LINUX_FIRST".to_string(),
            detail: "Untrusted container isolation (--cap-drop=ALL, --read-only, cgroups) is enforced on Linux runners first; native Windows container sandboxing is not enabled."
                .to_string(),
            recommended_fallback: "Execute target checks inside a Linux container (WSL2/Docker Linux) or dispatch to a labeled `linux/amd64` runner."
                .to_string(),
        },
        UnsupportedTargetReport {
            target_label: "bare_metal".to_string(),
            reason_code: "BARE_METAL_ISOLATION_GUARD".to_string(),
            detail: "Running untrusted target code directly on bare metal violates FaultLab's zero-trust sandbox contract unless paired via Repurposed Device Server with explicit opt-in."
                .to_string(),
            recommended_fallback: "Run inside hardened rootless container (`linux/amd64`) or provision a dedicated isolated bare-metal runner labeled `bare-metal-verified`."
                .to_string(),
        },
    ];

    if !(is_linux && is_arm64) {
        unsupported_targets.push(UnsupportedTargetReport {
            target_label: "linux/arm64".to_string(),
            reason_code: "UNSUPPORTED_ARCH_NO_EMULATION".to_string(),
            detail: format!(
                "Host is {host_os}/{host_arch} with allow_emulation=false; ARM64 workloads are not silently emulated under QEMU because CPU/RAM measurements would be distorted."
            ),
            recommended_fallback:
                "Route job to a native `linux/arm64` runner (e.g., Ampere/Graviton/Raspberry Pi 5) for accurate resource metering."
                    .to_string(),
        });
    }

    RunnerCapabilities {
        os: host_os,
        arch: host_arch,
        isolation_tier: "rootless_container".to_string(),
        allow_emulation: false,
        max_memory_mb: 256,
        labels,
        supported_targets,
        unsupported_targets,
    }
}

/// Evaluates whether a requested target capability label (`linux/amd64`, `linux/arm64`,
/// `windows/amd64`, `bare_metal`) is supported by this runner, returning an explicit
/// `UnsupportedTargetReport` when unsupported instead of failing opaquely.
pub fn evaluate_target_capability(
    caps: &RunnerCapabilities,
    target_label: &str,
) -> Result<RunnerTargetCapability, UnsupportedTargetReport> {
    let normalized = target_label.trim().to_lowercase();
    if let Some(found) = caps
        .supported_targets
        .iter()
        .find(|t| t.target_label == normalized && t.supported)
    {
        return Ok(found.clone());
    }
    if let Some(report) = caps
        .unsupported_targets
        .iter()
        .find(|u| u.target_label == normalized)
    {
        return Err(report.clone());
    }
    Err(UnsupportedTargetReport {
        target_label: normalized,
        reason_code: "UNKNOWN_TARGET_LABEL".to_string(),
        detail: "Requested runner target label is not declared in FaultLab's capability contract."
            .to_string(),
        recommended_fallback: "Use one of: linux/amd64, linux/arm64, windows/amd64, bare_metal."
            .to_string(),
    })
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
        assert!(caps.labels.iter().any(|l| l == "execution:linux-first"));
        let target_names: Vec<&str> = caps
            .supported_targets
            .iter()
            .map(|t| t.target_label.as_str())
            .collect();
        assert!(target_names.contains(&"linux/amd64"));
        assert!(target_names.contains(&"linux/arm64"));
        assert!(target_names.contains(&"windows/amd64"));
        assert!(target_names.contains(&"bare_metal"));
    }

    #[test]
    fn evaluate_target_capability_reports_windows_arm64_and_bare_metal_explicitly() {
        let caps = detect_capabilities();
        assert!(evaluate_target_capability(&caps, "linux/amd64").is_ok());

        let win_err = evaluate_target_capability(&caps, "windows/amd64")
            .expect_err("windows/amd64 should report unsupported under linux-first policy");
        assert_eq!(win_err.reason_code, "UNSUPPORTED_OS_LINUX_FIRST");

        let bm_err = evaluate_target_capability(&caps, "bare_metal")
            .expect_err("bare_metal should report isolation guard");
        assert_eq!(bm_err.reason_code, "BARE_METAL_ISOLATION_GUARD");

        let unknown_err = evaluate_target_capability(&caps, "mips/be")
            .expect_err("unknown label must return structured report");
        assert_eq!(unknown_err.reason_code, "UNKNOWN_TARGET_LABEL");
    }
}
