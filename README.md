# Mario Speed Run Jev

A personal project to learn Rust by building an original, Mario-inspired platformer. The goal is to play a small level with the keyboard first, then let an autoplayer take over. Rust will own the simulation; both controllers will supply inputs to the same game rules.

**Status:** the first level supports keyboard play, scripted autoplay, and a delayed offline Mock AI. Jev is not connected yet.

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

## Learning roadmap

| Milestone | What we'll build | Rust concept |
| --- | --- | --- |
| Manual play | Model a player and one movement tick | `struct`, `enum`, `impl`, mutable borrowing, and unit tests |
| Manual play | Add gravity, jumping, platforms, a gap, and a finish | Fixed-step simulation and testing game rules independently of the UI |
| Manual play | Draw the level in the browser and connect the keyboard | Exposing a small Rust API through WebAssembly |
| Scripted auto | Add a scripted controller and a Manual/Auto switch | Sharing an action interface without coupling controllers to physics |
| Later: Jev | Let TypeSafe Jev choose from the same actions | Separating external decisions from deterministic game rules |

We'll build the level with original placeholder shapes rather than reuse Nintendo assets or ROMs. See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for prototype references, architecture, and scope. See [AGENTS.md](AGENTS.md) for how we work with coding assistants.
