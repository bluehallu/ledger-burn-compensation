# PanelTest

PanelTest 0.5.0 is a Rust application for Ledger Nano S Plus, API 27. The device buttons control five screens built around a saved 128 × 64 compensation mask. The app has no signing or key commands.

## Navigation and storage

The app starts on Help. Left and Right move through the [screen sequence](../README.md#device-controls). Both buttons together clear the display and exit. The selected screen remains active until the user changes it, an upload opens the save prompt, the app exits, or Ledger OS interrupts it. The app never changes PIN lock or screen saver settings.

A mask update is staged in RAM. After the final chunk, the user must press both buttons to approve. Either button alone or 200 nominal 100 ms ticks cancels the request. Saving or cancelling returns to Help. A partial or rejected update leaves the previous mask available. There is no automatic exposure on startup or after approval.

The app uses the Ledger SDK's `AtomicStorage` for the approved 1024-byte mask and skips writing identical data. The inverse is computed while drawing. Speculos 0.27.8 does not support loading or saving a Rust app's nonvolatile storage between emulator launches. Re-upload the browser copy after restarting Speculos. Persistence across physical power cycles remains untested.

## Development

Open the **repository root** in VS Code. Ledger Dev Tools reads [ledger_app.toml](../ledger_app.toml). Select **Nano S Plus** and **Build App**. The extension and Docker Compose both produce `app/build/nanos2/bin/app.elf`. The extension's **Run with Emulator** starts standalone Speculos. Use the [project launcher](../README.md) for browser access.

From the repository root, `docker compose run --rm app build` builds with Cargo Ledger, and `docker compose run --rm app test` builds and exercises the result in headless Speculos. The pinned Ledger image provides Rust, the [API 27 SDK](https://github.com/LedgerHQ/ledger-secure-sdk/tree/6748542c2e1e611f8cf49d5305a945209dc50b3f) and Speculos 0.27.8. The test suite uses screenshots in memory to verify orientation, bit order, inversion, navigation and approval handling.

Ledger's image selects the Rust nightly and includes `rust-src`. Cargo builds `core` and `alloc` for the device with the unstable `build-std` option. The image digest in [compose.yaml](../compose.yaml) pins the compiler for local and CI builds.

- [main.rs](src/main.rs) dispatches button, ticker and command events.
- [commands.rs](src/commands.rs) handles identity checks, chunk ordering, approval and storage.
- [display.rs](src/display.rs) draws four 16-row strips per screen. Each strip fits in a single Speculos BAGL packet.

## PanelTest protocol

Short APDUs contain class `E1`, instruction, parameter, zero, payload length and payload. Only the following instructions are supported. Navigation and approval require device input.

| Instruction | Parameter | Behaviour |
| --- | --- | --- |
| `01` | 0 | Return ASCII PNL, protocol 3, width, height, version bytes and API level. |
| `04` | 0–7 | Send exactly 128 bytes in sequence. Chunk zero starts a new transfer. The final chunk requests approval. |
| `07` | 0 | Read one byte of transfer status. 0 means idle or receiving, 1 awaiting approval, 2 saved, 3 cancelled. |

Pixels are packed by row from top left. Bit 0 is the leftmost pixel of each byte. A set bit lights the pixel on the compensation screen. An empty bitmap is rejected. A successful final chunk indicates that the upload reached the prompt. Only status 2 confirms the save.

Status `9000` means success. Bad payload length, parameter, class, instruction and pending-update conflicts return `6700`, `6B00`, `6E00`, `6D00` and `6985` respectively. The Rust SDK rejects malformed APDU framing with `6E03` before dispatch.
