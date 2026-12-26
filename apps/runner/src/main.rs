use faultlab_runner::{
    build_isolated_container_command, detect_capabilities, evaluate_target_capability,
    execute_bounded_command, SandboxCommand,
};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("--check-target") && args.len() >= 3 {
        let caps = detect_capabilities();
        match evaluate_target_capability(&caps, &args[2]) {
            Ok(cap) => {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&cap).expect("serialize target capability")
                );
            }
            Err(report) => {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&report).expect("serialize unsupported report")
                );
                std::process::exit(2);
            }
        }
        return;
    }

    if args.get(1).map(String::as_str) == Some("--dry-run") && args.len() >= 4 {
        let image = &args[2];
        let cmd_refs: Vec<&str> = args[3..].iter().map(String::as_str).collect();
        let cmd = build_isolated_container_command(image, &cmd_refs);
        let json = serde_json::to_string_pretty(&cmd).expect("serialize sandbox command");
        println!("{json}");
        return;
    }

    if args.get(1).map(String::as_str) == Some("--exec") && args.len() >= 4 {
        let timeout_secs: u64 = args[2].parse().unwrap_or(30);
        let cmd = SandboxCommand {
            program: args[3].clone(),
            args: args[4..].to_vec(),
        };
        match execute_bounded_command(&cmd, timeout_secs) {
            Ok(report) => {
                let json = serde_json::to_string_pretty(&report).expect("serialize report");
                println!("{json}");
                if report.timed_out || report.exit_code != Some(0) {
                    std::process::exit(1);
                }
            }
            Err(err) => {
                eprintln!("{err}");
                std::process::exit(1);
            }
        }
        return;
    }

    let caps = detect_capabilities();
    let json = serde_json::to_string_pretty(&caps).expect("serialize capabilities");
    println!("{json}");
}
