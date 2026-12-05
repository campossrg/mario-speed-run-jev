const endpoint = "https://api.typesafe.ai/v1/systemone";
const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxBodyBytes = 1024;
const runLifetime = 30 * 60_000;
const gapsByCourse = { tutorial: 1, precision: 1, summit: 3 };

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

function buildDecision(observation, jumpTiming) {
  const { x, y, grounded, distanceToGap, landingStartsAt, landingEndsAt, takeoffY, landingY, jumpReach } = observation;
  const state = { x, y, grounded, distanceToGap };

  if (jumpTiming) {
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
    const jumpTiming = body?.strategy === "jump_timing";
    const course = body?.course ?? "tutorial";
    if (typeof body?.runId !== "string" || !runIdPattern.test(body.runId)
      || typeof course !== "string" || !Object.hasOwn(gapsByCourse, course)
      || (body.strategy !== undefined && !jumpTiming)
      || !validObservation(body.observation)
      || (jumpTiming && !validJumpGeometry(body.observation, gapsByCourse[course]))) {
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
    const run = runs.get(runId) ?? { calls: 0, inFlight: false, jumpTiming, course, gaps: new Set() };
    if (run.jumpTiming !== jumpTiming || run.course !== course) return sendJson(res, 400, { error: "invalid_request" });
    if (callsThisWindow >= 60 || (!jumpTiming && run.calls >= callsPerRun)
      || (jumpTiming && run.gaps.has(observation.gapIndex))) {
      return sendJson(res, 429, { error: "request_limit" });
    }
    if (run.inFlight) return sendJson(res, 409, { error: "decision_pending" });
    run.calls++;
    if (jumpTiming) run.gaps.add(observation.gapIndex);
    run.lastUse = now;
    run.inFlight = true;
    runs.set(runId, run);
    callsThisWindow++;

    const { state, instructions, criteria } = buildDecision(observation, jumpTiming);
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
