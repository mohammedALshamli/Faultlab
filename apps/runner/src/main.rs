use faultlab_runner::detect_capabilities;

fn main() {
    let caps = detect_capabilities();
    let json = serde_json::to_string_pretty(&caps).expect("serialize capabilities");
    println!("{json}");
}
