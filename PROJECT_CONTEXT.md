# Mario Speed Run Jev — Project Context

## Goal

Learn Rust by building a one-level, browser-based, Mario-inspired platformer that can be played manually or by TypeSafe Jev. Rust owns the game rules; Jev chooses inputs like a player. Start with original geometry and placeholder shapes. Don't use Nintendo ROMs, sprites, music, or branding in a published build.

## Research and references

GitHub repository searches for Mario, Super Mario, and Jev under `midudev` did not surface a workshop repo. This is not proof that none exists: it could be under another account or name, or linked from the workshop itself. [Super Midu Bros](https://github.com/SoliderAlejandroESP/super-midu-bros) describes itself as a project following Midudev's Twitch classes; it isn't a verified match for the Jev workshop. If the recording or event link becomes available, check its description and linked materials.

| Reference | What to learn from it | Reuse note |
| --- | --- | --- |
| [Mario / Jev Lab](https://github.com/hejuntt1014/mario-jev-lab) | Closest prototype: Phaser rendering, human/AI control, text-based observations, and decision telemetry. | The README identifies noncommercial and share-alike restrictions from upstream. Study the design rather than copying the code/assets. |
| [TypeSafe Mario AI](https://github.com/GunaTeja777/typesafe-mario-ai) | TypeScript/Canvas simulation, offline decision path, and provider/latency dashboard. | Its README says there is no license file. Don't assume reuse permission. Do not copy its browser API-key pattern. |
| [Jev plays Super Mario Bros](https://github.com/VBS2004/jev-plays-super-mario-bros) | Structured state and code-calculated geometry instead of screenshots. | Uses an emulator; not the starting point for our Rust physics or level assets. |
| [Rust/Wasm Game of Life](https://github.com/rustwasm/wasm_game_of_life) | A small example of JavaScript driving a Rust simulation and drawing it on Canvas. | Archived. Use the current [wasm-bindgen guide](https://rustwasm.github.io/docs/wasm-bindgen/) for tooling. |

## MVP requirements

- One small level: player, solid platforms, one jumpable gap, a finish marker, and visible win/loss states.
- Centered game viewport and controls for Start, Pause/Resume, Restart, and speed (`0.25×`, `0.5×`, `1×`). Restart resets game state and clears pending decisions.
- Keyboard, scripted, and eventually Jev controllers use the same action interface. Start with `idle`, `run_right`, and `jump_right` for automation; define explicitly how long each action is held and when jumping is legal.
- A decision panel shows chosen action, round-trip latency, and whether it was applied, timed out, or discarded. Show run outcome and simulated elapsed time; keep wall-clock time separate for fair speed comparisons.
- Manual and scripted play work without an API account. Multiplayer, enemies, full Mario mechanics, and a leaderboard are out of scope initially.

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

**Current milestone:** the Canvas/Wasm level supports Manual, scripted Auto, offline Mock AI, and an optional TypeSafe Jev adapter in step mode. The server validates choices and enforces request caps. The per-tick mode is a baseline. Jump-timing mode runs locally except for one Jev plan per run on this one-gap level, with a labeled scripted fallback. The contracts are tested with stubbed responses; live latency and completion rate remain to be measured. See [README.md](README.md) for setup.
