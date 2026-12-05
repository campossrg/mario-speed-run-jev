# Gap Run

An original browser platformer for learning Rust and WebAssembly. Race with the keyboard or watch an automated controller tackle the same courses. Rust owns the game rules; every controller supplies inputs to the same simulation.

**Status:** six campaign stages and three practice courses with original vector artwork, a decision overlay, and deterministic time-trial replays.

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

Open **http://127.0.0.1:5173**, choose **Tutorial**, **Precision**, or **Summit**, then click **Start race**. After the countdown, use the arrows to move and tap **Space** to jump. Land at the flag to win. Precision punishes an early jump; Summit has three gaps and elevated platforms. Try **0.5×** for more time to line up a jump, or pick **Auto** to watch the offline script.

Results show simulated time (ticks × 125 ms) and wall time (from the end of the countdown, including pauses and AI waits). **Quick retry** restarts the selected course. The browser stores recent runs and the fastest unassisted win for each course/controller pair. Click **Replay** to run the stored inputs through Rust again, without any API requests. A fastest run that used a scripted fallback appears in history but doesn't count as a personal best.

### Campaign and decision overlay

Choose **Campaign** → **Slime Meadow** to start. Clear stages to unlock the next one or choose **Time Trial** to try any stage directly. In Campaign, reaching a checkpoint unlocks **Retry checkpoint** after a loss. Checkpoint runs don't compete with full time trials.

- **Greenwood:** patrolling slimes, a moving trestle, and a switch that opens a shortcut.
- **Crystal Caverns:** flying bats, spikes, a key, and a timed gate.
- **Clockwork Castle:** a collapsing platform and a two-phase boss. Stomp the boss from above when the armor is bright.

Auto, Mock AI, and Jev turn on the **Decision overlay** by default. Blue is the runner's actual velocity, gray is gravity, the outline marks the target, and the dashed trajectory is a preview from a cloned Rust state. The label distinguishes local Auto, a Jev plan, and a fallback. Uncheck **Mute music and effects** for sound. See [asset sources](web/assets/README.md).

### Try the mock AI

Select **Mock AI** and click **Start race**. The simulation waits for a decision before advancing each tick, and the panel shows the applied action and its latency. Enable **Simulate timeout** to see a delayed reply hit the deadline; the run pauses without applying the action. Uncheck it and click **Resume** to continue. Try **Quick retry** while a decision is pending to cancel it and restart the race.

Run the mock request tests with `node --test web/decisions.test.mjs`.

### Play with Jev

Jev makes billable API requests. If `TYPESAFE_API_KEY` is already set in your current PowerShell session, start (or restart) the server from that same terminal. Otherwise, set it without putting the value in your command history:

```powershell
$env:TYPESAFE_API_KEY = Read-Host "TypeSafe API key" -MaskInput
node web/server.mjs
```

Select **Jev (critical decisions)** to move locally and ask Jev only for a plan near a gap or encounter. The Node server sends landing geometry or a short forecast of the obstacle's movement and vulnerability. Jev can choose to run, jump, or wait; Rust applies the inputs. The server allows one request per gap or encounter and at most eight in a run. A complete run attempts one request on Tutorial or Precision and three on Summit. If a request fails or is canceled by pausing, a labeled local fallback takes over. A valid but poorly timed plan can still lose.

**Jev (per tick)** is the higher-cost baseline. A straightforward Tutorial win uses 14 requests. The server limits this mode to 64 attempts per run and limits both modes to 60 provider requests per minute across runs. Pause or Quick retry cancels waiting in the browser, but already-started provider calls may still count.

Run the offline JavaScript tests with `node --test web/*.test.mjs`. They don't need a real key. When done playing, stop the server with Ctrl+C and run `Remove-Item Env:TYPESAFE_API_KEY` if you want to clear the key from that shell.

## Learning roadmap

| Milestone | What we'll build | Rust concept |
| --- | --- | --- |
| Manual play | Model a player and one movement tick | `struct`, `enum`, `impl`, mutable borrowing, and unit tests |
| Manual play | Add gravity, jumping, platforms, a gap, and a finish | Fixed-step simulation and testing game rules independently of the UI |
| Manual play | Draw the level in the browser and connect the keyboard | Exposing a small Rust API through WebAssembly |
| Scripted auto | Add a scripted controller and a Manual/Auto switch | Sharing an action interface without coupling controllers to physics |
| Later: Jev | Let TypeSafe Jev choose from the same actions | Separating external decisions from deterministic game rules |

See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for prototype references, architecture, and scope, and [AGENTS.md](AGENTS.md) for the development workflow.

## License and learning-purpose notice

This is an independent project for learning Rust, WebAssembly, and game development. Its original code and artwork are released under the [MIT License](LICENSE); third-party material, including dependencies, remains under its own terms.

See [asset sources](web/assets/README.md) for how the original sprites, environments, and audio were made.
