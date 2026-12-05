import init, { BrowserGame, Course, Horizontal, RunStatus } from "./pkg/game.js";
import { requestJevDecision, requestMockDecision } from "./decisions.mjs";
import { bestKey, campaignProgress, campaignStages, loadHistory, recordRun, saveCampaignProgress, saveHistory, tickMs } from "./runs.mjs";
import { raceAudio, raceView } from "./race-view.mjs";

const element = (id) => document.getElementById(id);
const canvas = element("level");
const render = raceView(canvas);
const audio = raceAudio();
const raceMode = element("race-mode");
const overlay = element("overlay");
const play = element("play");
const arcadeStart = element("arcade-start");
const titleScreen = element("title-screen");
const restart = element("restart");
const speed = element("speed");
const controller = element("controller");
const course = element("course");
const status = element("status");
const timer = element("timer");
const result = element("result");
const decisionOutput = element("decision");
const decisionLog = element("decision-log");
const courseIds = {
  tutorial: Course.Tutorial, precision: Course.Precision, summit: Course.Summit,
  meadow: Course.Meadow, canopy: Course.Canopy, grotto: Course.Grotto, vault: Course.Vault,
  foundry: Course.Foundry, throne: Course.Throne,
};
const themes = { precision: "caverns", summit: "castle", grotto: "caverns", vault: "caverns", foundry: "castle", throne: "castle" };
const stageInfo = {
  meadow: "Stomp the patrolling slime from above, or jump over it. Coins are optional.",
  canopy: "The switch opens the shortcut. Otherwise, wait for the shutter. The middle platform moves.",
  grotto: "Avoid the spikes and watch the bat change height.",
  vault: "Take the key to open the gate, or time the shutter. Watch for spikes on the way out.",
  foundry: "Keep moving: the middle platform collapses after you land on it.",
  throne: "Stomp both boss phases when the armor is bright. Each phase uses a different timing window.",
};
const obstacleNames = { 1: "Slime", 2: "Bat", 3: "Spikes", 4: "Boss", 8: "Gate" };
const encounterPlans = {
  run_through: { label: "Run through", inputs: [2, 2, 2, 2, 2, 2] },
  jump_now: { label: "Jump now", inputs: [3, 2, 2, 2, 2, 2, 2, 2] },
  run_2_then_jump: { label: "Run two, then jump", inputs: [2, 2, 3, 2, 2, 2, 2, 2, 2] },
  wait_2_then_jump: { label: "Wait two, then jump", inputs: [0, 0, 3, 2, 2, 2, 2, 2, 2] },
};
const directions = [Horizontal.Idle, Horizontal.MoveRight, Horizontal.MoveLeft];
const actionDirections = { idle: Horizontal.Idle, run_right: Horizontal.MoveRight, jump_right: Horizontal.MoveRight };
const seconds = (ms) => `${(ms / 1000).toFixed(3)} s`;
const scoreDigits = (value, digits) => String(value).padStart(digits, "0");
const worldCode = (course) => {
  const stage = campaignStages.indexOf(course);
  return stage < 0 ? `P-${["tutorial", "precision", "summit"].indexOf(course) + 1}`
    : `${Math.floor(stage / 2) + 1}-${stage % 2 + 1}`;
};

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
  let unlocked = campaignProgress(storage);
  let game;
  let campaignWon = false;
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
  let encounterInputs = [];
  let decisionTarget;
  let overlaySource;
  let overlayLabel;
  let currentAuto;
  let previewState;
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
    const inCampaign = raceMode.value === "campaign" && !replay;
    element("checkpoint").hidden = !inCampaign || mode !== "finished" || campaignWon || !game.checkpoint_reached();
    const index = campaignStages.indexOf(activeCourse);
    element("next-stage").hidden = !inCampaign || !campaignWon || index >= campaignStages.length - 1;
  }

  function updateCourses() {
    const inCampaign = raceMode.value === "campaign";
    for (const option of course.options) {
      const index = campaignStages.indexOf(option.value);
      option.disabled = inCampaign && (index < 0 || index > unlocked);
    }
    if (course.selectedOptions[0]?.disabled) course.value = campaignStages[Math.min(unlocked, campaignStages.length - 1)];
  }

  function setMode(next, message) {
    mode = next;
    titleScreen.hidden = next !== "ready";
    status.dataset.mode = next;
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
    if (useFallback && request.geometry) applyFallback(request.geometry, "Request canceled.");
    else decisionOutput.textContent = "Decision canceled.";
  }

  function reset(nextReplay, fromCheckpoint = false) {
    cancelPending();
    replay = nextReplay;
    if (activeCourse !== course.value) {
      game?.free();
      activeCourse = course.value;
      game = new BrowserGame(courseIds[activeCourse]);
      finish = game.finish_x();
    } else if (!fromCheckpoint || !game.retry_checkpoint()) {
      game.reset();
    }
    campaignWon = false;
    encounterInputs = [];
    decisionTarget = overlaySource = overlayLabel = currentAuto = previewState = undefined;
    element("stage-info").textContent = stageInfo[activeCourse] ?? "Practice course — reach the flag as quickly as you can.";
    element("world-code").textContent = worldCode(activeCourse);
    updateScore();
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

  function start(nextReplay, fromCheckpoint = false) {
    audio.enable();
    reset(nextReplay, fromCheckpoint);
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
  arcadeStart.addEventListener("click", () => play.click());
  restart.addEventListener("click", () => start(replay));
  course.addEventListener("change", () => reset());
  controller.addEventListener("change", () => {
    overlay.checked = controller.value !== "manual";
    reset();
  });
  raceMode.addEventListener("change", () => { updateCourses(); reset(); });
  element("checkpoint").addEventListener("click", () => start(undefined, true));
  element("next-stage").addEventListener("click", () => {
    course.value = campaignStages[campaignStages.indexOf(activeCourse) + 1];
    start();
  });
  element("muted").addEventListener("change", event => {
    audio.mute(event.target.checked);
    if (!event.target.checked) audio.enable();
  });
  window.addEventListener("keydown", (event) => {
    if (mode !== "running" || replay || controller.value !== "manual") return;
    if (!["ArrowLeft", "ArrowRight", "Space"].includes(event.code)) return;
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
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
    return `${name(course, run.course)} · ${name(controller, run.controller)} · ${run.outcome === "won" ? "Win" : "Loss"} · ${seconds(run.actions.length * tickMs)} simulated · ${seconds(run.wallMs)} wall · ${run.requests} request(s) · ${run.fallbacks} fallback(s)${run.coins === undefined ? "" : ` · ${run.coins} coin(s)`}${run.shortcut ? " · Shortcut opened" : ""}`;
  }

  function playReplay(run) {
    raceMode.value = "trial";
    updateCourses();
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
    const run = {
      course: activeCourse, controller: controller.value, outcome,
      wallMs: Math.round(performance.now() - startedAt), requests, fallbacks, actions: tape,
      ...(campaignStages.includes(activeCourse) ? { coins: game.coins(), shortcut: game.shortcut_opened() } : {}),
    };
    if (outcome === "won") audio.finish();
    if (raceMode.value === "campaign") {
      campaignWon = outcome === "won";
      if (campaignWon) {
        unlocked = Math.max(unlocked, campaignStages.indexOf(activeCourse) + 1);
        saveCampaignProgress(storage, unlocked);
        updateCourses();
      }
      setMode("finished", campaignWon ? "Stage cleared!" : "Try again!");
      result.textContent = `${description(run)}. Campaign attempts are not time trials.`;
      return;
    }
    setMode("finished", outcome === "won" ? "You won!" : "Run lost. Try again!");
    result.textContent = description(run);
    history = recordRun(history, run);
    if (!saveHistory(storage, history)) element("storage-note").hidden = false;
    renderBest();
    renderHistory();
  }

  function updateScore() {
    const coins = game.coins();
    element("coin-count").textContent = scoreDigits(coins, 2);
    element("points").textContent = scoreDigits(coins * 100, 6);
  }

  function applyTick(direction, jump) {
    if (!replay) tape.push(directions.indexOf(direction) * 2 + Number(jump));
    if (jump && game.is_grounded()) audio.jump();
    const coins = game.coins();
    game.step(direction, jump);
    if (game.coins() !== coins) {
      audio.coin();
      updateScore();
    }
    audio.tick(game.ticks());
    timer.textContent = seconds(game.ticks() * tickMs);
    if (game.status() === RunStatus.Won) finishRun("won");
    else if (game.status() === RunStatus.Lost) finishRun("lost");
  }

  function applyInput(input) {
    applyTick(directions[Math.floor(input / 2)], (input % 2) === 1);
  }

  function autoInput() {
    if (currentAuto?.tick !== game.ticks()) currentAuto = { tick: game.ticks(), input: game.scripted_input() };
    return currentAuto.input;
  }

  function localTick() {
    if (replay) {
      const action = replay.actions[game.ticks()];
      if (action === undefined) {
        setMode("finished", "Replay did not match the stored result");
        return;
      }
      applyInput(action);
    } else if (controller.value === "auto") {
      applyInput(autoInput());
    } else if (controller.value === "jev-timing") {
      if (encounterInputs.length) applyInput(encounterInputs.shift());
      else if (plan !== undefined) {
        const jump = plan === 0;
        plan = jump ? undefined : plan - 1;
        applyTick(Horizontal.MoveRight, jump);
      } else if (campaignStages.includes(activeCourse)) applyInput(autoInput());
      else applyTick(Horizontal.MoveRight, false);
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
    if (controller.value !== "jev-timing" || !game.is_grounded() || encounterInputs.length || distance === undefined || distance < 2 || distance > 4) return;
    const [index, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach] = game.gap_geometry();
    if (index === undefined || plannedGaps.has(`gap:${index}`)) return;
    return { gapIndex: index, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach };
  }

  function encounterToPlan() {
    if (controller.value !== "jev-timing" || !game.is_grounded() || plan !== undefined || encounterInputs.length) return;
    const [encounterId, kind, targetX, targetY, active, ...forecast] = game.encounter();
    if (encounterId === undefined || plannedGaps.has(`encounter:${encounterId}`)) return;
    return { encounterId, kind, targetX, targetY, active: Boolean(active), forecast };
  }

  function targetName(geometry) {
    return geometry.encounterId === undefined ? `Gap ${geometry.gapIndex + 1}` : obstacleNames[geometry.kind];
  }

  function logDecision(geometry, message) {
    decisionOutput.textContent = message;
    const item = document.createElement("li");
    item.textContent = `${targetName(geometry)}: ${message}`;
    decisionLog.append(item);
  }

  function applyFallback(geometry, reason) {
    fallbacks++;
    overlaySource = "Fallback";
    overlayLabel = "Local scripted movement";
    element("fallback-count").textContent = String(fallbacks);
    logDecision(geometry, `${reason} Using the local controller.`);
  }

  async function askForDecision(geometry) {
    const request = { abort: new AbortController(), geometry };
    pending = request;
    elapsed = 0;
    lastFrame = undefined;
    const observation = {
      x: game.player_x(), y: game.player_y(), grounded: game.is_grounded(), distanceToGap: game.distance_to_gap() ?? null,
      ...geometry,
    };
    if (geometry?.gapIndex !== undefined) {
      plannedGaps.add(`gap:${geometry.gapIndex}`);
      plan = observation.distanceToGap - 1; // The local fallback jumps at the edge.
    } else if (geometry) {
      plannedGaps.add(`encounter:${geometry.encounterId}`);
    }
    decisionTarget = geometry;
    overlaySource = controller.value === "mock" ? "Mock" : "Jev";
    overlayLabel = geometry ? `Waiting for ${targetName(geometry)}…` : "Waiting for a decision…";
    decisionOutput.textContent = overlayLabel;
    const requestedAt = performance.now();
    const signal = request.abort.signal;
    try {
      let reply;
      if (controller.value === "mock") {
        reply = await requestMockDecision(observation, { signal, latencyMs: element("simulate-timeout").checked ? 1000 : 90 });
      } else {
        runId ??= crypto.randomUUID();
        element("request-count").textContent = String(++requests);
        reply = await requestJevDecision(observation, {
          signal, runId, course: activeCourse,
          strategy: geometry?.encounterId !== undefined ? "encounter" : geometry ? "jump_timing" : undefined,
        });
      }
      if (pending !== request) return;
      pending = undefined;
      const latency = Math.round(performance.now() - requestedAt);
      if (reply.kind !== "answer") {
        const reason = reply.kind === "timeout" ? `Timed out after ${latency} ms.` : reply.message;
        if (geometry) applyFallback(geometry, reason);
        else {
          setMode("paused", "Paused");
          decisionOutput.textContent = `${reason} No action applied.`;
        }
        return;
      }
      if (geometry?.encounterId !== undefined) {
        if (!Object.hasOwn(encounterPlans, reply.action)) applyFallback(geometry, "Invalid encounter plan.");
        else {
          const choice = encounterPlans[reply.action];
          encounterInputs = [...choice.inputs];
          overlayLabel = choice.label;
          logDecision(geometry, `${choice.label} (${latency} ms).`);
        }
      } else if (geometry) {
        const match = /^run_(\d)_then_jump$/.exec(reply.action);
        const tiles = match ? Number(match[1]) : -1;
        if (tiles < 0 || tiles >= observation.distanceToGap) applyFallback(geometry, "Invalid jump plan.");
        else {
          plan = tiles;
          overlayLabel = `Run ${tiles} more tile(s), then jump`;
          logDecision(geometry, `${overlayLabel} (${latency} ms).`);
        }
      } else {
        if (!Object.hasOwn(actionDirections, reply.action)) throw new Error("Unrecognized decision action");
        overlayLabel = reply.action;
        decisionOutput.textContent = `${reply.action} (${latency} ms)`;
        applyTick(actionDirections[reply.action], reply.action === "jump_right");
      }
    } catch (error) {
      if (signal.aborted) return;
      pending = undefined;
      if (geometry) applyFallback(geometry, "Decision failed.");
      else {
        setMode("paused", "Paused");
        decisionOutput.textContent = "Decision failed. No action applied.";
      }
      console.error(error);
    }
  }

  function draw() {
    const enabled = overlay.checked && !replay;
    let target;
    let trail;
    let source = overlaySource;
    let label = overlayLabel;
    if (enabled && controller.value === "auto" && mode === "running") {
      const input = autoInput();
      source = "Auto";
      label = ["Wait", "Jump in place", "Run right", "Jump right", "Move left", "Jump left"][input];
      const [, kind, x, y] = game.encounter();
      const [, left, right, , landingY] = game.gap_geometry();
      if (kind) target = { left: x, right: x, y };
      else if (left !== undefined && game.distance_to_gap() <= 6) target = { left, right, y: landingY };
    } else if (enabled && decisionTarget) {
      const g = decisionTarget;
      target = g.encounterId === undefined
        ? { left: g.landingStartsAt, right: g.landingEndsAt, y: g.landingY }
        : { left: g.targetX, right: g.targetX, y: g.targetY };
      if (!pending && plan === undefined && !encounterInputs.length && game.player_x() > target.left + 2) {
        target = source = label = undefined;
      }
    }
    if (enabled && mode === "running" && !pending) {
      const key = `${game.ticks()}:${plan}:${encounterInputs.length}:${source}:${label}`;
      if (previewState?.key !== key) {
        const inputs = encounterInputs.length ? encounterInputs : plan === undefined ? []
          : [...Array(plan).fill(2), 3, ...Array(7).fill(2)];
        const points = inputs.length ? game.preview(Uint8Array.from(inputs))
          : target && (source === "Auto" || source === "Fallback") ? game.preview_auto() : undefined;
        previewState = { key, points };
      }
      trail = previewState.points;
    }
    render({ game, theme: themes[activeCourse], overlay: enabled, target, trail, source, label, finish });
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
        const geometry = replay ? undefined : gapToPlan() ?? encounterToPlan();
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

  updateCourses();
  audio.mute(element("muted").checked);
  reset();
  renderHistory();
  for (const control of [play, arcadeStart, restart, controller, course, raceMode]) control.disabled = false;
  requestAnimationFrame(frame);
}
