use std::{env, fs, path::PathBuf};

// Report the API used to build the app. The runtime API query in Speculos
// reports the crypto library's version, which can differ from the app SDK.
fn main() {
    println!("cargo:rerun-if-env-changed=LEDGER_SDK_PATH");
    println!("cargo:rerun-if-env-changed=NANOSP_SDK");
    let sdk = PathBuf::from(
        env::var_os("LEDGER_SDK_PATH")
            .or_else(|| env::var_os("NANOSP_SDK"))
            .expect("set LEDGER_SDK_PATH or NANOSP_SDK to the Ledger SDK"),
    );
    let defines = sdk.join("Makefile.defines");
    println!("cargo:rerun-if-changed={}", defines.display());
    let config = fs::read_to_string(defines).expect("read Ledger SDK configuration");
    let api_level = config
        .lines()
        .find_map(|line| line.trim().strip_prefix("API_LEVEL :="))
        .and_then(|value| value.trim().parse::<u8>().ok())
        .expect("read Ledger SDK API level");
    println!("cargo:rustc-env=PANEL_API_LEVEL={api_level}");
}
