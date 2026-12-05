# Working on this repository with an AI assistant

This is a personal Rust learning project. The maintainer comes from Java. Prioritize code they can read, explain, and modify over shipping the most features in one session.

## Session workflow

1. Read [README.md](README.md) and [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md). Check Git status and recent commits before proposing the next step. Preserve changes you didn't make.
2. Propose **one small, reviewable commit** before editing. Name the files, intended behavior, Rust concept being learned, and validation commands. Wait for approval.
3. Before installing tools or adding dependencies, say what each item does, why it's needed, and whether it needs admin rights. Prefer user-scoped setup on Windows; don't assume elevation is available.
4. Implement only the agreed slice. Run the relevant checks, report the actual results, and leave the changes unstaged and uncommitted for review.
5. Explain the code with one concrete example (for instance, what changes during one game tick). Use Java comparisons where they help, point out where the comparison breaks down, and suggest one small experiment the maintainer can try.
6. Wait for the maintainer to review the changes and explicitly approve the commit. Approval to implement is not approval to commit. Once approved, stage and commit only the reviewed changes. Don't push unless asked.

## Project boundaries

- Build manual keyboard play first, scripted auto play second, and integrate Jev later.
- Rust owns physics, collision, and outcomes. Controllers supply actions; they don't change game state directly. Keep the simulation testable without a browser or network.
- Start with a library crate and small types. Introduce modules, traits, or dependencies only when they solve a problem in the current slice.
- Use original or suitably licensed assets. Don't bring in Nintendo ROMs, sprites, or audio.
- Once the crate exists, check `cargo fmt --check`, `cargo test`, and `cargo clippy -- -D warnings`. Add focused tests for new game behavior.
