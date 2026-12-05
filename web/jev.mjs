const endpoint = "https://api.typesafe.ai/v1/systemone";
const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxBodyBytes = 1024;
const runLifetime = 30 * 60_000;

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
  return o && integerIn(o.x, -32, 32) && integerIn(o.y, -32, 32)
    && typeof o.grounded === "boolean"
    && (o.distanceToGap === null || integerIn(o.distanceToGap, 1, 64));
}

function validJumpGeometry({ x, grounded, distanceToGap, landingStartsAt, jumpReach }) {
  return grounded && distanceToGap >= 2 && distanceToGap <= 4
    && Number.isInteger(landingStartsAt) && landingStartsAt > x + distanceToGap && landingStartsAt <= 32
    && Number.isInteger(jumpReach) && jumpReach >= 1 && jumpReach <= 32;
}

function buildDecision(observation, jumpTiming) {
  const { x, y, grounded, distanceToGap, landingStartsAt, jumpReach } = observation;
  const state = { x, y, grounded, distanceToGap };

  if (jumpTiming) {
    const criteria = {};
    for (let tiles = 0; tiles < distanceToGap; tiles++) {
      criteria[`run_${tiles}_then_jump`] = `Run right ${tiles} more tiles, then jump right.`;
    }
    return {
      state: { ...state, landingStartsAt, jumpReach, gapWidth: landingStartsAt - x - distanceToGap },
      instructions: "Pick a plan that lands on the far platform. Jump reach is how many tiles the player moves to the right by the time the jump returns to platform height. Compare the projected landing position with landingStartsAt and prefer the plan with more clearance beyond the near edge of the far platform.",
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

export function createJevHandler({ apiKey, fetchImpl = fetch, timeoutMs = 3000, callsPerRun = 24 } = {}) {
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
    if (typeof body?.runId !== "string" || !runIdPattern.test(body.runId)
      || (body.strategy !== undefined && !jumpTiming)
      || !validObservation(body.observation)
      || (jumpTiming && !validJumpGeometry(body.observation))) {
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
    const run = runs.get(runId) ?? { calls: 0, inFlight: false, jumpTiming };
    if (run.jumpTiming !== jumpTiming) return sendJson(res, 400, { error: "invalid_request" });
    if (run.calls >= (jumpTiming ? 1 : callsPerRun) || callsThisWindow >= 60) {
      return sendJson(res, 429, { error: "request_limit" });
    }
    if (run.inFlight) return sendJson(res, 409, { error: "decision_pending" });
    run.calls++;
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
