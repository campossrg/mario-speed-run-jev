# Gap Run — Project Context

## Goal

Learn Rust by building an original browser platformer playable manually or with TypeSafe Jev. Rust owns the game rules; Jev chooses inputs like a player. The game uses original artwork and audio.

## Technical references

- [wasm-bindgen guide](https://rustwasm.github.io/docs/wasm-bindgen/) for the Rust/JavaScript boundary.
- [Rust/Wasm Game of Life](https://github.com/rustwasm/wasm_game_of_life) for a small archived example of a JavaScript Canvas driving a Rust simulation.
- [Godot 2D platformer demo](https://github.com/godotengine/godot-demo-projects/tree/master/2d/platformer) for reference on level design and movement, not as our implementation.

## MVP requirements

- One small level: player, solid platforms, one jumpable gap, a finish marker, and visible win/loss states.
- Centered game viewport and controls for Start, Pause/Resume, Restart, and speed (`0.25×`, `0.5×`, `1×`). Restart resets game state and clears pending decisions.
- Keyboard, scripted, and eventually Jev controllers use the same action interface. Start with `idle`, `run_right`, and `jump_right` for automation; define explicitly how long each action is held and when jumping is legal.
- A decision panel shows chosen action, round-trip latency, and whether it was applied, timed out, or discarded. Show run outcome and simulated elapsed time; keep wall-clock time separate for fair speed comparisons.
- Manual and scripted play work without an API account. Multiplayer, enemies, advanced mechanics, and a leaderboard were out of scope for the initial prototype.

## Architecture

```text
Keyboard / scripted controller / validated Jev action
                        |
                        v
React UI + Canvas <--> Rust game core (WebAssembly)
                        
Jev mode only: browser --> application server --> TypeSafe Jev
```

- **Rust core:** a library independent of browser and network APIs. Owns position, velocity, gravity, collision, level rules, and win/loss. Tick from a fixed timestep (e.g. 60 ticks per simulated second). Test it natively with Cargo.
- **Wasm bridge:** compile to `wasm32-unknown-unknown` and use `wasm-bindgen` (optionally with `wasm-pack`) to generate JS bindings. The frontend imports and initializes the generated module, passes actions to `step`, reads game state through `snapshot`, and calls `reset` for a new run. Start with a small snapshot and simple bindings; optimize the boundary only if measuring shows a problem.
- **Frontend:** React + TypeScript with Vite is a reasonable choice for controls and telemetry. Plain TypeScript is enough for the first prototype if reducing setup helps. Draw the Canvas in `requestAnimationFrame` rather than rerendering React every tick. Use a time accumulator to step physics at fixed increments, scaling how quickly simulated time advances with the speed control. Cap catch-up work and pause on tab suspension rather than racing through missed ticks.
- **Server:** add a small backend endpoint only when integrating Jev. It validates the observation, calls the provider, validates the answer, and keeps API credentials out of the browser and repository. No database needed for the MVP.

## Jev integration

1. Start with the [TypeSafe quickstart](https://docs.typesafe.ai/introduction/quickstart.md) and [Choice documentation](https://docs.typesafe.ai/primitives/choice.md). A direct TypeSafe call is the initial option. If using OpenRouter, verify the [Decisions API](https://openrouter.ai/docs/api/api-reference/alphadecisions/submit-a-decisions-questions-and-answers-request), current model identifiers, access, and pricing before writing the adapter; don't assume chat completions will work.
2. Define a compact, versioned observation: run ID, tick, grounded state, velocity, distance to gap, and landing platform position. Keep the geometry calculations in Rust. Ask a `Choice` question over legal actions; Jev decides what to do, not how physics works.
3. Run the first tests in **step mode**: freeze simulated time at decision points while awaiting a response, then apply the action and advance. This distinguishes bad actions from late ones. Add live mode once the scripted and step-mode runs are reliable.
4. In live mode, request decisions at meaningful events or a bounded cadence, not every physics tick. Start with one request in flight. Tag requests with a run ID and tick, discard replies after their decision window or after pause/restart/controller changes, and use a defined fallback (initially `idle`) on failures. Slowing the simulation gives a reply more wall-clock time to arrive; it doesn't improve decision accuracy on its own.
5. Keep the provider key in server environment variables. Set timeouts, validate observation size and allowed actions, and cap requests/cost per run. Protect or rate-limit the endpoint before exposing it publicly. Measure completion rate, median and tail latency, stale replies, fallbacks, and requests per run. Record observations and actions for debugging and compare Jev with the scripted baseline.

## Roadmap and validation

| Phase | Deliverable | Validation |
| --- | --- | --- |
| 1 — Native Rust | Fixed-step core and one level with a scripted winning run | `cargo test`: jumping, collision, falling, finish detection, reset, and same inputs producing the same outcome. |
| 2 — Browser | Wasm bindings, Canvas drawing, manual controls, and speed settings | Build Wasm and frontend; smoke-test playing, pausing, restarting, and changing speed. With the same inputs by tick, speed should not change the simulated outcome. |
| 3 — Controller integration | Shared controller API, mock decisions, and telemetry | Simulate slow, malformed, and out-of-order replies; verify stale replies cannot affect a restarted run. |
| 4 — Jev | Server adapter, step mode, and bounded live mode | Run a capped provider smoke test, then compare live speeds against scripted and step-mode results. |

## Current handoff

This file records the state of both folders. The scope and references above describe the original MVP; the shipped game has since expanded into a campaign. The aim is still to learn Rust with a playable project. Prefer substantial playable milestones, a short technical walkthrough, and explicit approval before committing reviewed changes.

### Gap Run — main project

- Folder: `C:\Users\somp\Documents\projects\mario-speed-run-jev`. Run `node web/server.mjs` and open `http://127.0.0.1:5173`. Native Rust was configured on Windows without admin rights using Rustup’s `x86_64-pc-windows-gnullvm` toolchain and the user-scoped `CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER=rust-lld` setting. Wasm builds use `wasm32-unknown-unknown` and matching `wasm-bindgen` bindings; see [README.md](README.md).
- The first crate added fixed-tick movement, gravity, jumping, platforms, and win/loss. Browser play uses the same Rust engine via Wasm. Manual, scripted Auto, and Mock AI work offline. The Node adapter calls Jev only in live modes, reads `TYPESAFE_API_KEY` from its environment, and validates replies. The user confirmed the early live and one-request gap modes worked; development tests use stubs rather than spend credits.
- `eaf1799` added the TypeSafe adapter; `189175a` added a one-request jump plan; `6de9ff1` added courses, timed races, personal bests, and deterministic replays. `2e3062f` is the committed six-stage campaign baseline: three practice courses, six campaign stages, enemies, platform hazards, switches/keys, a two-phase boss, checkpoints, and unlocks. The Decision Overlay draws velocity, gravity, and a preview computed from a cloned Rust state. Jev can request one plan per gap or encounter, with a run cap and labeled fallback. The committed campaign passed 16 Rust tests, 14 JavaScript tests, and an Edge smoke test in which Auto cleared all six stages.
- **Modern visual pass:** a responsive UI, an original vector atlas with a visor-wearing courier, distinct enemy poses, and shielded/vulnerable boss states, plus three illustrated environments. The local screenshot/sprite picker was removed. The main project’s original work is under MIT (Sergio Campos). There is no reference artwork in the main project.

### Mario Test — separate local copy

- Folder: `C:\Users\somp\Documents\projects\mario-test-speed-run-jev`. Created from the committed `2e3062f` campaign so it does not depend on the main project’s uncommitted visual work. Run `node web/server.mjs` from this folder and open `http://127.0.0.1:5174`; it can run alongside Gap Run. Wasm is already built locally.
- The runner automatically uses one still pose cropped from the provided All-Stars screenshot. The game reuses that pose in motion because the screenshot is not an animation sheet. The PNG is in Git-ignored `.private/runner.png` and is served only by the loopback test server. Without it, the renderer falls back to the original runner. The rest of the artwork, sounds, mechanics, and campaign come from the committed baseline.
- No standalone `LICENSE`, Git repository, or remote was created for the test copy. Existing dependency terms still apply. Keep `.private/` and credentials out of Git. Verified the pose at rest and in motion, an Auto campaign clear in Edge, and the copied Rust and JavaScript tests. No live Jev calls were made.

**Resume here:** try the modern art in Auto or Time Trial, then decide on the next gameplay milestone. Keep the two folders independent.
