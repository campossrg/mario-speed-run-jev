const endpoint = "https://api.typesafe.ai/v1/systemone";
const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxBodyBytes = 1024;
const runLifetime = 30 * 60_000;
const gapsByCourse = { tutorial: 1, precision: 1, summit: 3, meadow: 1, canopy: 2, grotto: 1, vault: 1, foundry: 2, throne: 0 };
const campaign = new Set(["meadow", "canopy", "grotto", "vault", "foundry", "throne"]);
const encounterNames = { 1: "patrolling slime", 2: "flying bat", 3: "spikes", 4: "guarded boss phase", 8: "timed gate" };

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) return null;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function validObservation(o) {
  const integerIn = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
  return o && integerIn(o.x, -32, 128) && integerIn(o.y, -32, 32)
    && typeof o.grounded === "boolean"
    && (o.distanceToGap === null || integerIn(o.distanceToGap, 1, 64));
}

function validJumpGeometry(o, gapCount) {
  const { x, grounded, distanceToGap, gapIndex, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach } = o;
  return grounded && distanceToGap >= 2 && distanceToGap <= 4
    && Number.isInteger(gapIndex) && gapIndex >= 0 && gapIndex < gapCount
    && Number.isInteger(landingStartsAt) && landingStartsAt > x + distanceToGap && landingStartsAt <= 128
    && Number.isInteger(landingEndsAt) && landingEndsAt >= landingStartsAt && landingEndsAt <= 128
    && takeoffY === o.y && Number.isInteger(landingY) && Math.abs(landingY - takeoffY) <= 6
    && Number.isInteger(jumpReach) && jumpReach >= 1 && jumpReach <= 32;
}

function validEncounter(o) {
  return Number.isInteger(o.encounterId) && o.encounterId >= 0 && o.encounterId < 8
    && Number.isInteger(o.kind) && Object.hasOwn(encounterNames, o.kind)
    && Number.isInteger(o.targetX) && Math.abs(o.targetX - o.x) <= 6
    && Number.isInteger(o.targetY) && Math.abs(o.targetY) <= 8 && typeof o.active === "boolean"
    && Array.isArray(o.forecast) && o.forecast.length <= 27
    && o.forecast.every(value => Number.isInteger(value) && value >= -32 && value <= 128);
}

function buildDecision(observation, strategy) {
  const { x, y, grounded, distanceToGap, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach } = observation;
  const state = { x, y, grounded, distanceToGap };

  if (strategy === "encounter") {
    const { kind, targetX, targetY, active, forecast } = observation;
    return {
      state: { ...state, obstacle: encounterNames[kind], targetX, targetY, active, forecast },
      instructions: "Choose a short movement plan to get past the obstacle without contact. Each tick moves one tile right or waits. A grounded jump rises for three ticks and returns to ground after seven. Monsters can be stomped from above; spikes must be avoided. Boss phases require a stomp when active. The forecast lists x, y, active triples for the following ticks, in order. A timed gate can be run through when open.",
      criteria: {
        run_through: "Run right for six ticks without jumping.",
        jump_now: "Jump right now and keep moving right.",
        run_2_then_jump: "Run right for two ticks, then jump right.",
        wait_2_then_jump: "Wait in place for two ticks, then jump right.",
      },
    };
  }
  if (strategy === "jump_timing") {
    const criteria = {};
    for (let tiles = 0; tiles < distanceToGap; tiles++) {
      criteria[`run_${tiles}_then_jump`] = `Run right ${tiles} more tiles, then jump right.`;
    }
    return {
      state: { ...state, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach, gapWidth: landingStartsAt - x - distanceToGap },
      instructions: "Choose a plan that lands on the far platform. The projected landing position is the current x plus the tiles run before jumping plus jumpReach. jumpReach already accounts for the landing platform's height. Prefer a landing inside the inclusive landing bounds with room on both sides.",
      criteria,
    };
  }

  const criteria = {
    run_right: "Move one tile right without starting a jump.",
    idle: "Wait one tick without moving horizontally; gravity still applies.",
  };
  if (grounded && distanceToGap !== null) {
    criteria.jump_right = "Start a jump now while moving right. Use this at the last solid tile before the gap.";
  }
  return {
    state,
    instructions: "Move toward the finish on the right. distanceToGap is the number of tiles until the first missing tile, or null once no gap is ahead. Run right until grounded one tile from the gap, then jump right. If jump_right is unavailable, choose run_right.",
    criteria,
  };
}

export function createJevHandler({ apiKey, fetchImpl = fetch, timeoutMs = 3000, callsPerRun = 64 } = {}) {
  const runs = new Map();
  let windowStart = 0;
  let callsThisWindow = 0;

  return async function handleJev(req, res) {
    const port = req.socket.localPort;
    const localHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!localHosts.includes(req.headers.host) || req.headers.origin !== `http://${req.headers.host}`) {
      return sendJson(res, 403, { error: "local_only" });
    }
    if (req.method !== "POST" || req.headers["content-type"]?.split(";")[0] !== "application/json") {
      return sendJson(res, 400, { error: "invalid_request" });
    }
    if (!apiKey) return sendJson(res, 503, { error: "missing_key" });

    let body;
    try {
      body = await readJson(req);
    } catch {
      return sendJson(res, 400, { error: "invalid_request" });
    }
    const strategy = body?.strategy;
    const critical = strategy === "jump_timing" || strategy === "encounter";
    const course = body?.course ?? "tutorial";
    if (typeof body?.runId !== "string" || !runIdPattern.test(body.runId)
      || typeof course !== "string" || !Object.hasOwn(gapsByCourse, course)
      || (strategy !== undefined && !critical)
      || !validObservation(body.observation)
      || (strategy === "jump_timing" && !validJumpGeometry(body.observation, gapsByCourse[course]))
      || (strategy === "encounter" && (!campaign.has(course) || !validEncounter(body.observation)))) {
      return sendJson(res, 400, { error: "invalid_request" });
    }

    const now = Date.now();
    if (now - windowStart >= 60_000) {
      windowStart = now;
      callsThisWindow = 0;
    }
    for (const [id, run] of runs) {
      if (!run.inFlight && now - run.lastUse >= runLifetime) runs.delete(id);
    }
    const { runId, observation } = body;
    const key = strategy === "encounter" ? `encounter:${observation.encounterId}` : `gap:${observation.gapIndex}`;
    const run = runs.get(runId) ?? { calls: 0, inFlight: false, critical, course, decisions: new Set() };
    if (run.critical !== critical || run.course !== course) return sendJson(res, 400, { error: "invalid_request" });
    if (callsThisWindow >= 60 || (!critical && run.calls >= callsPerRun)
      || (critical && (run.calls >= 8 || run.decisions.has(key)))) {
      return sendJson(res, 429, { error: "request_limit" });
    }
    if (run.inFlight) return sendJson(res, 409, { error: "decision_pending" });
    run.calls++;
    if (critical) run.decisions.add(key);
    run.lastUse = now;
    run.inFlight = true;
    runs.set(runId, run);
    callsThisWindow++;

    const { state, instructions, criteria } = buildDecision(observation, strategy);
    const client = new AbortController();
    const deadline = AbortSignal.timeout(timeoutMs);
    const cancel = () => client.abort();
    res.once("close", cancel);
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.any([client.signal, deadline]),
        body: JSON.stringify({
          model: "jev-latest",
          state: JSON.stringify(state),
          questions: { next_action: { type: "choice", instructions, criteria } },
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return sendJson(res, 502, { error: "provider_error" });
      }
      const { answers } = await response.json();
      const answer = answers?.next_action;
      if (answer?.type !== "choice" || !Object.hasOwn(criteria, answer.choice)) {
        return sendJson(res, 502, { error: "invalid_answer" });
      }
      if (!res.destroyed) sendJson(res, 200, { kind: "answer", action: answer.choice });
    } catch {
      if (!res.destroyed) {
        sendJson(res, deadline.aborted ? 504 : 502, { error: deadline.aborted ? "timeout" : "provider_error" });
      }
    } finally {
      res.off("close", cancel);
      run.inFlight = false;
    }
  };
}
