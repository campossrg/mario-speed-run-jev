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
    if (typeof body?.runId !== "string" || !runIdPattern.test(body.runId)
      || !validObservation(body.observation)) {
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
    const { runId, observation: { x, y, grounded, distanceToGap } } = body;
    const run = runs.get(runId) ?? { calls: 0, inFlight: false };
    if (run.calls >= callsPerRun || callsThisWindow >= 60) {
      return sendJson(res, 429, { error: "request_limit" });
    }
    if (run.inFlight) return sendJson(res, 409, { error: "decision_pending" });
    run.calls++;
    run.lastUse = now;
    run.inFlight = true;
    runs.set(runId, run);
    callsThisWindow++;

    const criteria = {
      run_right: "Move one tile right without starting a jump.",
      idle: "Wait one tick without moving horizontally; gravity still applies.",
    };
    if (grounded && distanceToGap !== null) {
      criteria.jump_right = "Start a jump now while moving right. Use this at the last solid tile before the gap.";
    }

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
          state: JSON.stringify({ x, y, grounded, distanceToGap }),
          questions: {
            next_action: {
              type: "choice",
              instructions: "Move toward the finish on the right. distanceToGap is the number of tiles until the first missing tile, or null once no gap is ahead. Run right until grounded one tile from the gap, then jump right. If jump_right is unavailable, choose run_right.",
              criteria,
            },
          },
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
