# Mario Speed Run Jev

A personal project to learn Rust by building an original, Mario-inspired platformer. The goal is to play a small level with the keyboard first, then let an autoplayer take over. Rust will own the simulation; both controllers will supply inputs to the same game rules.

**Status:** the browser supports Manual, Auto, and Mock AI offline, plus an optional live TypeSafe Jev controller.

## Development setup

Install stable Rust with [rustup](https://rustup.rs/). Cargo builds the project and runs tests; rustfmt formats the code; Clippy checks for common mistakes.

### Windows without admin rights

This machine uses the `stable-x86_64-pc-windows-gnullvm` toolchain with the `rust-mingw`, `rustfmt`, and `clippy` components. This setup uses Rust's bundled LLVM linker (`rust-lld`) and does not require Visual Studio Build Tools for the initial pure-Rust core. If Rust is already installed with a working native toolchain, there is no need to switch.

For a new no-admin setup, use the official rustup installer. The following PowerShell commands install the toolchain and save the linker setting for the current Windows user:

```powershell
.\rustup-init.exe -y --profile minimal --default-host x86_64-pc-windows-gnullvm --default-toolchain stable --component rustfmt --component clippy --component rust-mingw
[Environment]::SetEnvironmentVariable("CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER", "rust-lld", "User")
```

Open a new terminal after setup. These checks do not require a game crate:

```powershell
rustc --version
cargo --version
cargo fmt --version
cargo clippy --version
```

Run these checks from the repository root:

```text
cargo fmt --check
cargo test
cargo clippy -- -D warnings
```

## Play locally

Use Node.js to serve the game files (no npm packages needed). From the repository root:

```powershell
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
cargo build --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir web/pkg --out-name game target/wasm32-unknown-unknown/debug/mario_speed_run_jev.wasm
node web/server.mjs
```

The first two commands are one-time setup. The CLI version must match the Rust dependency in `Cargo.toml`. On Windows without an external compiler, the [official prebuilt wasm-bindgen 0.2.130 release](https://github.com/wasm-bindgen/wasm-bindgen/releases/tag/0.2.130) is an alternative to building the CLI with Cargo; put `wasm-bindgen.exe` on your user PATH. The generated `web/pkg/` directory is not tracked. After editing Rust, rerun the build and binding commands, then reload the browser.

Open **http://127.0.0.1:5173**, click **Start**, use the arrow keys to move, and tap **Space** to jump. Land at the flag to win. Try **0.5×** if you want more time to line up the jump. To watch the script take over, select **Auto** and click **Start**. Switching controllers resets the run but preserves the speed.

### Try the mock AI

Select **Mock AI** and click **Start**. The simulation waits for a decision before advancing each tick, and the panel shows the applied action and its latency. Enable **Simulate timeout** to see a delayed reply hit the deadline; the run pauses without applying the action. Uncheck it and click **Resume** to continue. Try **Restart** while a decision is pending to cancel it.

Run the mock request tests with `node --test web/decisions.test.mjs`.

### Play with Jev

Jev makes billable API requests. If `TYPESAFE_API_KEY` is already set in your current PowerShell session, start (or restart) the server from that same terminal. Otherwise, set it without putting the value in your command history:

```powershell
$env:TYPESAFE_API_KEY = Read-Host "TypeSafe API key" -MaskInput
node web/server.mjs
```

Open **http://127.0.0.1:5173**, select **Jev (live API, per tick)**, then click **Start** when you're ready to make requests. The browser sends the observation to the local Node server, which keeps the key on the server and calls TypeSafe's Decisions API. Jev chooses an action; Rust still applies it. A straightforward run uses 14 decisions if Jev takes the same route as Auto. The server caps requests at 24 per run and 60 per minute across runs. Pause or Restart cancels waiting in the browser, but already-started provider calls may still count.

For fewer calls, select **Jev (jump timing)** instead. The player runs locally, then asks Jev for one plan near the gap: run a chosen number of tiles and jump. Rust applies the plan. If the request fails or is canceled by pausing, the game uses the scripted jump and marks it as a fallback. Compare **Requests attempted**, the fallback indicator, and the win/loss status with the per-tick mode. The jump-timing mode has a server cap of one request per run for this one-gap level.

Run the offline JavaScript tests with `node --test web/*.test.mjs`. They don't need a real key. When done playing, stop the server with Ctrl+C and run `Remove-Item Env:TYPESAFE_API_KEY` if you want to clear the key from that shell.

## Learning roadmap

| Milestone | What we'll build | Rust concept |
| --- | --- | --- |
| Manual play | Model a player and one movement tick | `struct`, `enum`, `impl`, mutable borrowing, and unit tests |
| Manual play | Add gravity, jumping, platforms, a gap, and a finish | Fixed-step simulation and testing game rules independently of the UI |
| Manual play | Draw the level in the browser and connect the keyboard | Exposing a small Rust API through WebAssembly |
| Scripted auto | Add a scripted controller and a Manual/Auto switch | Sharing an action interface without coupling controllers to physics |
| Later: Jev | Let TypeSafe Jev choose from the same actions | Separating external decisions from deterministic game rules |

We'll build the level with original placeholder shapes rather than reuse Nintendo assets or ROMs. See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for prototype references, architecture, and scope. See [AGENTS.md](AGENTS.md) for how we work with coding assistants.
