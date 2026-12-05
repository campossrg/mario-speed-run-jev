# Mario Speed Run Jev

A personal project to learn Rust by building an original, Mario-inspired platformer. The goal is to play a small level with the keyboard first, then let an autoplayer take over. Rust will own the simulation; both controllers will supply inputs to the same game rules.

**Status:** the native Rust core handles one horizontal movement tick. It can be tested, but there is no playable interface yet.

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

## Learning roadmap

| Milestone | What we'll build | Rust concept |
| --- | --- | --- |
| Manual play | Model a player and one movement tick | `struct`, `enum`, `impl`, mutable borrowing, and unit tests |
| Manual play | Add gravity, jumping, platforms, a gap, and a finish | Fixed-step simulation and testing game rules independently of the UI |
| Manual play | Draw the level in the browser and connect the keyboard | Exposing a small Rust API through WebAssembly |
| Scripted auto | Add a scripted controller and a Manual/Auto switch | Sharing an action interface without coupling controllers to physics |
| Later: Jev | Let TypeSafe Jev choose from the same actions | Separating external decisions from deterministic game rules |

We'll build the level with original placeholder shapes rather than reuse Nintendo assets or ROMs. See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for prototype references, architecture, and scope. See [AGENTS.md](AGENTS.md) for how we work with coding assistants.
