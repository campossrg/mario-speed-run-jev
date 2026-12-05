import init, {
  BrowserGame, Horizontal, RunStatus, finish_x, jump_reach, platform_bounds,
} from "./pkg/game.js";
import { requestJevDecision, requestMockDecision } from "./decisions.mjs";

const canvas = document.querySelector("#level");
const ctx = canvas.getContext("2d");
const play = document.querySelector("#play");
const restart = document.querySelector("#restart");
const speed = document.querySelector("#speed");
const controller = document.querySelector("#controller");
const status = document.querySelector("#status");
const decisionPanel = document.querySelector("#decision-panel");
const decisionOutput = document.querySelector("#decision");
const simulateTimeout = document.querySelector("#simulate-timeout");
const timeoutControl = document.querySelector("#timeout-control");
const jevMetrics = document.querySelector("#jev-metrics");
const requestCount = document.querySelector("#request-count");
const fallbackUsed = document.querySelector("#fallback-used");

try {
  await init();
  startPage();
} catch (error) {
  status.textContent = "Could not load the game. Check the Wasm build and reload.";
  console.error(error);
}

function startPage() {
  const game = new BrowserGame();
  const bounds = platform_bounds();
  const finish = finish_x();
  const pressed = new Set();
  const gameKeys = new Set(["ArrowLeft", "ArrowRight", "Space"]);
  const tickMs = 125;
  let mode = "ready";
  let jumpQueued = false;
  let elapsed = 0;
  let lastFrame;
  let pendingDecision;
  let jevRunId;
  let requestsAttempted = 0;
  let jumpInTicks;

  function shouldAskForDecision() {
    if (controller.value === "jev-timing") {
      return requestsAttempted === 0 && game.is_grounded() && game.distance_to_gap() === 4;
    }
    return controller.value === "mock" || controller.value === "jev";
  }

  function useJumpFallback(message) {
    fallbackUsed.textContent = "Yes";
    decisionOutput.textContent = `${message} Using the scripted jump.`;
  }

  function clearInput() {
    pressed.clear();
    jumpQueued = false;
  }

  function setMode(next) {
    if (pendingDecision) {
      pendingDecision.abort();
      pendingDecision = undefined;
      if (next === "paused" && controller.value === "jev-timing") {
        useJumpFallback("Decision canceled.");
      } else {
        decisionOutput.textContent = "Decision canceled.";
      }
    }
    mode = next;
    clearInput();
    elapsed = 0;
    lastFrame = undefined;
    play.disabled = mode === "won" || mode === "lost";
    play.textContent = { ready: "Start", running: "Pause", paused: "Resume" }[mode] ?? "Start";
    status.textContent = {
      ready: "Ready",
      running: "Playing",
      paused: "Paused",
      won: "You won!",
      lost: "You fell. Try again!",
    }[mode];
  }

  play.addEventListener("click", () => {
    setMode(mode === "running" ? "paused" : "running");
    if (mode === "running") canvas.focus();
  });
  function resetRun() {
    game.reset();
    setMode("ready");
    jevRunId = undefined;
    requestsAttempted = 0;
    jumpInTicks = undefined;
    jevMetrics.hidden = controller.value !== "jev" && controller.value !== "jev-timing";
    decisionPanel.hidden = jevMetrics.hidden && controller.value !== "mock";
    timeoutControl.hidden = controller.value !== "mock";
    requestCount.textContent = "0";
    fallbackUsed.textContent = "No";
    decisionOutput.textContent = "—";
  }
  restart.addEventListener("click", resetRun);
  controller.addEventListener("change", resetRun);
  window.addEventListener("keydown", (event) => {
    if (mode !== "running" || controller.value !== "manual" || !gameKeys.has(event.code)) return;
    if (event.target instanceof HTMLSelectElement) return;
    // Keep Space available to activate controls when using keyboard navigation.
    if (event.code === "Space" && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    pressed.add(event.code);
    if (event.code === "Space" && !event.repeat) jumpQueued = true;
  });
  window.addEventListener("keyup", (event) => pressed.delete(event.code));
  window.addEventListener("blur", pauseIfRunning);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseIfRunning();
  });

  function pauseIfRunning() {
    if (mode === "running") setMode("paused");
  }

  function step() {
    if (controller.value === "auto") {
      game.step_scripted();
    } else if (controller.value === "jev-timing") {
      const jumpNow = jumpInTicks === 0;
      game.step(Horizontal.MoveRight, jumpNow);
      if (jumpInTicks !== undefined) jumpInTicks = jumpNow ? undefined : jumpInTicks - 1;
    } else {
      const left = pressed.has("ArrowLeft");
      const right = pressed.has("ArrowRight");
      const direction = left === right ? Horizontal.Idle
        : left ? Horizontal.MoveLeft : Horizontal.MoveRight;
      game.step(direction, jumpQueued);
      jumpQueued = false;
    }
    updateOutcome();
  }

  function updateOutcome() {
    const outcome = game.status();
    if (outcome === RunStatus.Won) setMode("won");
    if (outcome === RunStatus.Lost) setMode("lost");
  }

  async function stepWithDecision() {
    const request = new AbortController();
    pendingDecision = request;
    elapsed = 0;
    lastFrame = undefined;
    const observation = {
      x: game.player_x(),
      y: game.player_y(),
      grounded: game.is_grounded(),
      distanceToGap: game.distance_to_gap() ?? null,
    };
    const jumpTiming = controller.value === "jev-timing";
    const started = performance.now();
    decisionOutput.textContent = "Waiting for a decision…";

    try {
      let result;
      if (controller.value === "jev" || jumpTiming) {
        jevRunId ??= crypto.randomUUID();
        requestCount.textContent = String(++requestsAttempted);
        if (jumpTiming) {
          // If the request fails, run to the last solid tile and jump there.
          jumpInTicks = observation.distanceToGap - 1;
          observation.landingStartsAt = bounds[2];
          observation.jumpReach = jump_reach();
        }
        result = await requestJevDecision(observation, {
          signal: request.signal,
          runId: jevRunId,
          strategy: jumpTiming ? "jump_timing" : undefined,
        });
      } else {
        result = await requestMockDecision(observation, {
          signal: request.signal,
          latencyMs: simulateTimeout.checked ? 1000 : 90,
        });
      }
      // A reset or pause invalidates work started for the previous state.
      if (pendingDecision !== request) return;
      pendingDecision = undefined;
      const latency = Math.round(performance.now() - started);
      if (result.kind === "timeout" || result.kind === "error") {
        const message = result.kind === "timeout" ? `Timed out after ${latency} ms.` : result.message;
        if (jumpTiming) {
          useJumpFallback(message);
        } else {
          setMode("paused");
          decisionOutput.textContent = `${message} No action applied.`;
        }
        return;
      }
      if (jumpTiming) {
        const match = /^run_(\d)_then_jump$/.exec(result.action);
        const tiles = match ? Number(match[1]) : -1;
        if (tiles < 0 || tiles >= observation.distanceToGap) {
          useJumpFallback("Invalid jump plan.");
        } else {
          jumpInTicks = tiles;
          decisionOutput.textContent = `Run ${tiles} more tile(s), then jump (${latency} ms).`;
        }
        return;
      }
      switch (result.action) {
        case "idle": game.step(Horizontal.Idle, false); break;
        case "run_right": game.step(Horizontal.MoveRight, false); break;
        case "jump_right": game.step(Horizontal.MoveRight, true); break;
        default: throw new Error("Unrecognized decision action");
      }
      decisionOutput.textContent = `${result.action} (${latency} ms)`;
      updateOutcome();
    } catch (error) {
      if (request.signal.aborted) return;
      pendingDecision = undefined;
      if (jumpTiming) {
        useJumpFallback("Decision failed.");
      } else {
        setMode("paused");
        decisionOutput.textContent = "Decision failed. No action applied.";
      }
      console.error(error);
    }
  }

  function draw() {
    const unit = 28;
    const floor = 205;
    const screenX = (x) => 215 + x * unit;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#64748b";
    for (let i = 0; i < bounds.length; i += 2) {
      const [left, right] = [bounds[i], bounds[i + 1]];
      ctx.fillRect(screenX(left - 0.5), floor, (right - left + 1) * unit, 18);
    }

    const flag = screenX(finish);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(flag, floor - 64, 3, 64);
    ctx.fillStyle = "#4ade80";
    ctx.fillRect(flag + 3, floor - 64, 28, 17);

    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(screenX(game.player_x()) - 9, floor - game.player_y() * unit - 22, 18, 22);
  }

  function frame(now) {
    if (mode === "running" && !pendingDecision) {
      elapsed += Math.min(now - (lastFrame ?? now), 100) * Number(speed.value);
      lastFrame = now;
      while (mode === "running" && elapsed >= tickMs) {
        elapsed -= tickMs;
        if (shouldAskForDecision()) {
          void stepWithDecision();
          break;
        }
        step();
      }
    }
    draw();
    requestAnimationFrame(frame);
  }

  resetRun();
  restart.disabled = false;
  controller.disabled = false;
  requestAnimationFrame(frame);
}
