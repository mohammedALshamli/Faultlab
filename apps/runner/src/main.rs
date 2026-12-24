use chrono::{SecondsFormat, Utc};
use faultlab_contracts::*;
use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
pub struct StaticFinding {
    pub rule_id: String,
    pub severity: String,
    pub file: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RunnerInspectionReport {
    pub target_dir: String,
    pub zero_code_rewrite: bool,
    pub runner_capabilities: RunnerRequirements,
    pub detected_stack: Vec<String>,
    pub static_findings: Vec<StaticFinding>,
    pub scanned_at: String,
}

pub fn get_runner_capabilities() -> RunnerRequirements {
    let os = if cfg!(target_os = "windows") {
        RunnerOs::Windows
    } else {
        RunnerOs::Linux
    };
    let arch = if cfg!(target_arch = "aarch64") {
        RunnerArch::Arm64
    } else {
        RunnerArch::Amd64
    };
    RunnerRequirements {
        os,
        arch,
        hardware_class: HardwareClass::Virtualized,
        isolation_tier: IsolationTier::RootlessContainer,
        allow_emulation: false,
        required_tools: vec![
            "rust".into(),
            "docker".into(),
            "trivy".into(),
            "semgrep".into(),
            "gitleaks".into(),
            "checkov".into(),
            "k6".into(),
        ],
    }
}

fn has_non_root_user(dockerfile_content: &str) -> bool {
    for line in dockerfile_content.lines() {
        let trimmed = line.trim();
        if trimmed.len() >= 5 && trimmed[..4].eq_ignore_ascii_case("USER") {
            let rest = trimmed[4..].trim();
            if let Some(user) = rest.split_whitespace().next() {
                if !user.eq_ignore_ascii_case("root") && user != "0" {
                    return true;
                }
            }
        }
    }
    false
}

pub fn inspect_local_repository(target_dir: &Path) -> RunnerInspectionReport {
    let mut detected_stack = Vec::new();
    let mut findings = Vec::new();
    let exists = |rel: &str| target_dir.join(rel).exists();

    if exists("Cargo.toml") {
        detected_stack.push("Rust / Cargo".into());
    }
    if exists("package.json") {
        detected_stack.push("Node.js / npm".into());
    }
    if exists("tsconfig.json") || exists("tsconfig.base.json") {
        detected_stack.push("TypeScript".into());
    }
    if exists("requirements.txt") || exists("pyproject.toml") {
        detected_stack.push("Python".into());
    }
    if exists("Dockerfile") {
        detected_stack.push("Docker".into());
    }
    if exists("docker-compose.yml") || exists("compose.yml") {
        detected_stack.push("Docker Compose".into());
    }
    if exists("infra/terraform") || exists("main.tf") {
        detected_stack.push("Terraform IaC".into());
    }

    let dockerfile_path = target_dir.join("Dockerfile");
    if dockerfile_path.exists() {
        if let Ok(content) = fs::read_to_string(&dockerfile_path) {
            if !has_non_root_user(&content) {
                findings.push(StaticFinding {
                    rule_id: "FL-DOCKER-NONROOT".into(),
                    severity: "HIGH".into(),
                    file: "Dockerfile".into(),
                    message: "Dockerfile does not switch to a non-root USER in runtime stage."
                        .into(),
                });
            }
        }
    }

    RunnerInspectionReport {
        target_dir: target_dir.display().to_string(),
        zero_code_rewrite: true,
        runner_capabilities: get_runner_capabilities(),
        detected_stack,
        static_findings: findings,
        scanned_at: Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
    }
}

fn main() {
    let target = std::env::args()
        .nth(1)
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| ".".into()));
    let report = inspect_local_repository(&target);
    println!(
        "{}",
        serde_json::to_string_pretty(&report).expect("Failed to serialize report")
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_non_root_user_correctly() {
        assert!(has_non_root_user("FROM alpine\nUSER faultlab\nCMD [\"app\"]"));
        assert!(!has_non_root_user("FROM alpine\nUSER root\nCMD [\"app\"]"));
        assert!(!has_non_root_user("FROM alpine\nCMD [\"app\"]"));
    }

    #[test]
    fn runner_capabilities_valid() {
        let caps = get_runner_capabilities();
        assert!(!caps.allow_emulation);
        assert_eq!(caps.isolation_tier, IsolationTier::RootlessContainer);
    }
}
