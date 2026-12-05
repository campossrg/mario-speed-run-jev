import init, { BrowserGame, Course, Horizontal, RunStatus } from "./pkg/game.js";
import { requestJevDecision, requestMockDecision } from "./decisions.mjs";
import { bestKey, loadHistory, recordRun, saveHistory, tickMs } from "./runs.mjs";

const element = (id) => document.getElementById(id);
const canvas = element("level");
const ctx = canvas.getContext("2d");
const play = element("play");
const restart = element("restart");
const speed = element("speed");
const controller = element("controller");
const course = element("course");
const status = element("status");
const timer = element("timer");
const result = element("result");
const decisionOutput = element("decision");
const decisionLog = element("decision-log");
const courseIds = { tutorial: Course.Tutorial, precision: Course.Precision, summit: Course.Summit };
const directions = [Horizontal.Idle, Horizontal.MoveRight, Horizontal.MoveLeft];
const actionDirections = { idle: Horizontal.Idle, run_right: Horizontal.MoveRight, jump_right: Horizontal.MoveRight };
const seconds = (ms) => `${(ms / 1000).toFixed(3)} s`;

try {
  await init();
  startPage();
} catch (error) {
  status.textContent = "Could not load the game. Check the Wasm build and reload.";
  console.error(error);
}

function startPage() {
  let storage;
  try { storage = window.localStorage; } catch { /* Storage is optional. */ }
  let history = loadHistory(storage);
  let game;
  let bounds;
  let finish;
  let activeCourse;
  let mode;
  let countdownStarted;
  let startedAt;
  let elapsed;
  let lastFrame;
  let pending;
  let runId;
  let requests;
  let fallbacks;
  let plan;
  let replay;
  let tape;
  let jumpQueued;
  const pressed = new Set();
  const plannedGaps = new Set();

  function updateControls() {
    play.textContent = { ready: "Start race", countdown: "Cancel", running: "Pause", paused: "Resume", finished: "Race again" }[mode];
    const live = controller.value === "jev" || controller.value === "jev-timing";
    element("jev-metrics").hidden = !live || Boolean(replay);
    element("timeout-control").hidden = controller.value !== "mock" || Boolean(replay);
    element("decision-panel").hidden = Boolean(replay) || (!live && controller.value !== "mock");
    decisionLog.hidden = controller.value !== "jev-timing";
  }

  function setMode(next, message) {
    mode = next;
    pressed.clear();
    jumpQueued = false;
    elapsed = 0;
    lastFrame = undefined;
    status.textContent = message;
    updateControls();
  }

  function cancelPending(useFallback = false) {
    if (!pending) return;
    const request = pending;
    pending = undefined;
    request.abort.abort();
    if (useFallback && request.gap !== undefined) applyFallback(request.gap, "Request canceled.");
    else decisionOutput.textContent = "Decision canceled.";
  }

  function reset(nextReplay) {
    cancelPending();
    replay = nextReplay;
    if (activeCourse !== course.value) {
      game?.free();
      activeCourse = course.value;
      game = new BrowserGame(courseIds[activeCourse]);
      bounds = game.platform_bounds();
      finish = game.finish_x();
    } else {
      game.reset();
    }
    tape = [];
    plannedGaps.clear();
    plan = undefined;
    runId = undefined;
    requests = 0;
    fallbacks = 0;
    element("request-count").textContent = "0";
    element("fallback-count").textContent = "0";
    decisionOutput.textContent = "—";
    decisionLog.replaceChildren();
    timer.textContent = seconds(0);
    result.textContent = nextReplay ? "Replaying stored inputs. No API requests." : "Finish a race to see your result.";
    setMode("ready", "Ready");
    renderBest();
  }

  function start(nextReplay) {
    reset(nextReplay);
    countdownStarted = undefined;
    setMode("countdown", "3");
    canvas.focus();
  }

  function pause() {
    if (mode === "countdown") reset();
    if (mode !== "running") return;
    cancelPending(true);
    setMode("paused", "Paused");
  }

  play.addEventListener("click", () => {
    if (mode === "running" || mode === "countdown") pause();
    else if (mode === "paused") {
      setMode("running", replay ? "Replaying" : "Racing");
      canvas.focus();
    } else start();
  });
  restart.addEventListener("click", () => start(replay));
  for (const select of [course, controller]) select.addEventListener("change", () => reset());
  window.addEventListener("keydown", (event) => {
    if (mode !== "running" || replay || controller.value !== "manual") return;
    if (!["ArrowLeft", "ArrowRight", "Space"].includes(event.code)) return;
    if (event.target instanceof HTMLSelectElement) return;
    if (event.code === "Space" && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    pressed.add(event.code);
    if (event.code === "Space" && !event.repeat) jumpQueued = true;
  });
  window.addEventListener("keyup", (event) => pressed.delete(event.code));
  window.addEventListener("blur", pause);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

  function name(select, value) {
    return Array.from(select.options).find(option => option.value === value)?.textContent ?? value;
  }

  function description(run) {
    return `${name(course, run.course)} · ${name(controller, run.controller)} · ${run.outcome === "won" ? "Win" : "Loss"} · ${seconds(run.actions.length * tickMs)} simulated · ${seconds(run.wallMs)} wall · ${run.requests} request(s) · ${run.fallbacks} fallback(s)`;
  }

  function playReplay(run) {
    course.value = run.course;
    start(run);
  }

  function renderBest() {
    const best = history.best[bestKey({ course: course.value, controller: controller.value })];
    const button = element("replay-best");
    button.disabled = !best;
    button.onclick = best ? () => playReplay(best) : null;
    element("personal-best").textContent = best ? `Personal best: ${seconds(best.actions.length * tickMs)}` : "No personal best for this course and controller yet.";
  }

  function renderHistory() {
    const recent = element("recent");
    recent.replaceChildren();
    for (const run of history.recent) {
      const row = document.createElement("li");
      row.className = "record";
      const details = document.createElement("span");
      details.textContent = description(run);
      const button = document.createElement("button");
      button.textContent = "Replay";
      button.addEventListener("click", () => playReplay(run));
      row.append(details, button);
      recent.append(row);
    }
  }

  function finishRun(outcome) {
    if (replay) {
      const matches = outcome === replay.outcome && game.ticks() === replay.actions.length;
      setMode("finished", matches ? `Replay complete — ${outcome === "won" ? "win" : "loss"}` : "Replay did not match the stored result");
      result.textContent = matches ? `Reproduced: ${description(replay)}. No new API requests.` : "This replay did not reproduce the original run.";
      return;
    }
    const run = { course: activeCourse, controller: controller.value, outcome, wallMs: Math.round(performance.now() - startedAt), requests, fallbacks, actions: tape };
    setMode("finished", outcome === "won" ? "You won!" : "Run lost. Try again!");
    result.textContent = description(run);
    history = recordRun(history, run);
    if (!saveHistory(storage, history)) element("storage-note").hidden = false;
    renderBest();
    renderHistory();
  }

  function applyTick(direction, jump) {
    if (!replay) tape.push(directions.indexOf(direction) * 2 + Number(jump));
    game.step(direction, jump);
    timer.textContent = seconds(game.ticks() * tickMs);
    if (game.status() === RunStatus.Won) finishRun("won");
    else if (game.status() === RunStatus.Lost) finishRun("lost");
  }

  function localTick() {
    if (replay) {
      const action = replay.actions[game.ticks()];
      if (action === undefined) {
        setMode("finished", "Replay did not match the stored result");
        return;
      }
      applyTick(directions[Math.floor(action / 2)], (action % 2) === 1);
    } else if (controller.value === "auto") {
      applyTick(Horizontal.MoveRight, game.scripted_jump());
    } else if (controller.value === "jev-timing") {
      const jump = plan === 0;
      if (plan !== undefined) plan = jump ? undefined : plan - 1;
      applyTick(Horizontal.MoveRight, jump);
    } else {
      const left = pressed.has("ArrowLeft");
      const right = pressed.has("ArrowRight");
      const direction = left === right ? Horizontal.Idle : left ? Horizontal.MoveLeft : Horizontal.MoveRight;
      applyTick(direction, jumpQueued);
      jumpQueued = false;
    }
  }

  function gapToPlan() {
    const distance = game.distance_to_gap();
    if (controller.value !== "jev-timing" || !game.is_grounded() || distance === undefined || distance < 2 || distance > 4) return;
    const [index, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach] = game.gap_geometry();
    if (index === undefined || plannedGaps.has(index)) return;
    return { gapIndex: index, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach };
  }

  function logGap(index, message) {
    decisionOutput.textContent = message;
    const item = document.createElement("li");
    item.textContent = `Gap ${index + 1}: ${message}`;
    decisionLog.append(item);
  }

  function applyFallback(index, reason) {
    fallbacks++;
    element("fallback-count").textContent = String(fallbacks);
    logGap(index, `${reason} Using the scripted jump.`);
  }

  async function askForDecision(geometry) {
    const request = { abort: new AbortController(), gap: geometry?.gapIndex };
    pending = request;
    elapsed = 0;
    lastFrame = undefined;
    const observation = {
      x: game.player_x(), y: game.player_y(), grounded: game.is_grounded(), distanceToGap: game.distance_to_gap() ?? null,
      ...geometry,
    };
    if (geometry) {
      plannedGaps.add(request.gap);
      plan = observation.distanceToGap - 1; // Last solid tile; used only when there is no valid plan.
    }
    const requestedAt = performance.now();
    decisionOutput.textContent = geometry ? `Waiting for a plan for gap ${request.gap + 1}…` : "Waiting for a decision…";
    const signal = request.abort.signal;
    try {
      let reply;
      if (controller.value === "mock") {
        reply = await requestMockDecision(observation, { signal, latencyMs: element("simulate-timeout").checked ? 1000 : 90 });
      } else {
        runId ??= crypto.randomUUID();
        element("request-count").textContent = String(++requests);
        reply = await requestJevDecision(observation, {
          signal, runId, course: activeCourse, strategy: geometry ? "jump_timing" : undefined,
        });
      }
      if (pending !== request) return;
      pending = undefined;
      const latency = Math.round(performance.now() - requestedAt);
      if (reply.kind !== "answer") {
        const reason = reply.kind === "timeout" ? `Timed out after ${latency} ms.` : reply.message;
        if (geometry) applyFallback(request.gap, reason);
        else {
          setMode("paused", "Paused");
          decisionOutput.textContent = `${reason} No action applied.`;
        }
        return;
      }
      if (geometry) {
        const match = /^run_(\d)_then_jump$/.exec(reply.action);
        const tiles = match ? Number(match[1]) : -1;
        if (tiles < 0 || tiles >= observation.distanceToGap) applyFallback(request.gap, "Invalid jump plan.");
        else {
          plan = tiles;
          logGap(request.gap, `Run ${tiles} more tile(s), then jump (${latency} ms).`);
        }
      } else {
        if (!Object.hasOwn(actionDirections, reply.action)) throw new Error("Unrecognized decision action");
        decisionOutput.textContent = `${reply.action} (${latency} ms)`;
        applyTick(actionDirections[reply.action], reply.action === "jump_right");
      }
    } catch (error) {
      if (signal.aborted) return;
      pending = undefined;
      if (geometry) applyFallback(request.gap, "Decision failed.");
      else {
        setMode("paused", "Paused");
        decisionOutput.textContent = "Decision failed. No action applied.";
      }
      console.error(error);
    }
  }

  function draw() {
    const unit = 28;
    const floor = 194;
    const leftEdge = (bounds[0] - 2) * unit;
    const rightEdge = (bounds[bounds.length - 2] + 3) * unit;
    const camera = Math.max(leftEdge, Math.min(game.player_x() * unit - canvas.width * 0.34, rightEdge - canvas.width));
    const screenX = (x) => x * unit - camera;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < bounds.length; i += 3) {
      const [left, right, y] = bounds.slice(i, i + 3);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(screenX(left - 0.5), floor - y * unit, (right - left + 1) * unit, 18);
    }
    const flagBase = floor - bounds[bounds.length - 1] * unit;
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(screenX(finish), flagBase - 64, 3, 64);
    ctx.fillStyle = "#4ade80";
    ctx.fillRect(screenX(finish) + 3, flagBase - 64, 28, 17);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(screenX(game.player_x()) - 9, floor - game.player_y() * unit - 22, 18, 22);
  }

  function frame(now) {
    if (mode === "countdown") {
      countdownStarted ??= now;
      const count = 3 - Math.floor((now - countdownStarted) / 1000);
      if (count > 0) {
        const text = String(count);
        if (status.textContent !== text) status.textContent = text;
      } else {
        startedAt = performance.now();
        setMode("running", replay ? "Replaying" : "Racing");
      }
    }
    if (mode === "running" && !pending) {
      elapsed += Math.min(now - (lastFrame ?? now), 100) * Number(speed.value);
      lastFrame = now;
      while (mode === "running" && elapsed >= tickMs) {
        elapsed -= tickMs;
        const geometry = replay ? undefined : gapToPlan();
        if (!replay && (geometry || controller.value === "mock" || controller.value === "jev")) {
          void askForDecision(geometry);
          break;
        }
        localTick();
      }
    }
    draw();
    requestAnimationFrame(frame);
  }

  reset();
  renderHistory();
  for (const control of [play, restart, controller, course]) control.disabled = false;
  requestAnimationFrame(frame);
}
