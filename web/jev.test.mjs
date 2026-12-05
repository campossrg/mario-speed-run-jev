import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { createJevHandler } from "./jev.mjs";

const runId = "9c99e3c1-5b13-46a1-8594-6030f260c243";
const edge = { x: 4, y: 0, grounded: true, distanceToGap: 1 };

function answer(choice) {
  return Response.json({ answers: { next_action: { type: "choice", choice } } });
}

async function start(t, options) {
  const server = createServer(createJevHandler(options));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return (body = { runId, observation: edge }, requestOrigin = origin) => fetch(
    `${origin}/api/jev/decision`, {
      method: "POST",
      headers: { Origin: requestOrigin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

test("sends a TypeSafe Choice request and returns only the validated action", async t => {
  let request;
  const post = await start(t, {
    apiKey: "stub-only",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return answer("jump_right");
    },
  });
  const result = await post({ runId, observation: { ...edge, extra: "not sent" } });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { kind: "answer", action: "jump_right" });
  assert.equal(request.url, "https://api.typesafe.ai/v1/systemone");
  assert.equal(request.options.headers.Authorization, "Bearer stub-only");
  const payload = JSON.parse(request.options.body);
  assert.equal(payload.model, "jev-latest");
  assert.deepEqual(JSON.parse(payload.state), edge);
  assert.ok(payload.questions.next_action.criteria.jump_right);
});

test("rejects a jump Jev was not offered", async t => {
  const post = await start(t, {
    apiKey: "stub-only",
    fetchImpl: async () => answer("jump_right"),
  });
  const result = await post({ runId, observation: { ...edge, y: 3, grounded: false } });
  assert.equal(result.status, 502);
  assert.deepEqual(await result.json(), { error: "invalid_answer" });
});

test("blocks bad origins and observations, and caps paid requests per run", async t => {
  let calls = 0;
  const post = await start(t, {
    apiKey: "stub-only",
    callsPerRun: 1,
    fetchImpl: async () => {
      calls++;
      return answer("run_right");
    },
  });
  const wrongOrigin = await post(undefined, "https://example.com");
  assert.equal(wrongOrigin.status, 403);
  const invalid = await post({ runId, observation: { ...edge, x: "not a number" } });
  assert.equal(invalid.status, 400);
  const first = await post();
  assert.equal(first.status, 200);
  const capped = await post();
  assert.equal(capped.status, 429);
  assert.equal(calls, 1);
});

test("returns a timeout when the provider misses its deadline", async t => {
  const post = await start(t, {
    apiKey: "stub-only",
    timeoutMs: 20,
    fetchImpl: async (url, { signal }) => {
      if (!signal.aborted) await once(signal, "abort");
      throw signal.reason;
    },
  });
  const result = await post();
  assert.equal(result.status, 504);
  assert.deepEqual(await result.json(), { error: "timeout" });
});

const approach = {
  x: 1, y: 0, grounded: true, distanceToGap: 4, gapIndex: 0,
  landingStartsAt: 8, landingEndsAt: 16, takeoffY: 0, landingY: 0, jumpReach: 7,
};

test("offers jump plans and allows one paid decision per jump-timing run", async t => {
  let calls = 0;
  const post = await start(t, {
    apiKey: "stub-only",
    fetchImpl: async (url, { body }) => {
      calls++;
      const payload = JSON.parse(body);
      const { gapIndex, ...state } = approach;
      assert.deepEqual(JSON.parse(payload.state), { ...state, gapWidth: 3 });
      assert.deepEqual(Object.keys(payload.questions.next_action.criteria), [
        "run_0_then_jump", "run_1_then_jump", "run_2_then_jump", "run_3_then_jump",
      ]);
      return answer("run_2_then_jump");
    },
  });
  const request = { runId, strategy: "jump_timing", observation: approach };
  const skipped = await post({ ...request, observation: { ...approach, grounded: false } });
  assert.equal(skipped.status, 400);
  const result = await post(request);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { kind: "answer", action: "run_2_then_jump" });
  assert.equal((await post(request)).status, 429);
  assert.equal(calls, 1);
});

test("allows a new one-shot decision for each gap on Summit", async t => {
  let calls = 0;
  const post = await start(t, {
    apiKey: "stub-only",
    fetchImpl: async () => { calls++; return answer("run_3_then_jump"); },
  });
  const forGap = (gapIndex) => post({ runId, course: "summit", strategy: "jump_timing",
    observation: { ...approach, gapIndex } });
  assert.equal((await forGap(0)).status, 200);
  assert.equal((await forGap(0)).status, 429);
  assert.equal((await forGap(1)).status, 200);
  assert.equal((await forGap(2)).status, 200);
  assert.equal((await forGap(3)).status, 400);
  assert.equal(calls, 3);
});

test("rejects a plan that would run past the gap before jumping", async t => {
  const post = await start(t, {
    apiKey: "stub-only",
    fetchImpl: async () => answer("run_4_then_jump"),
  });
  const result = await post({ runId, strategy: "jump_timing", observation: approach });
  assert.equal(result.status, 502);
  assert.deepEqual(await result.json(), { error: "invalid_answer" });
});

test("one live run can mix gaps and encounters with no duplicate calls", async t => {
  let calls = 0;
  const post = await start(t, {
    apiKey: "stub-only",
    fetchImpl: async (url, { body }) => {
      calls++;
      const { state, questions } = JSON.parse(body);
      if (JSON.parse(state).obstacle) {
        assert.ok(questions.next_action.criteria.wait_2_then_jump);
        return answer("wait_2_then_jump");
      }
      return answer("run_3_then_jump");
    },
  });
  const encounter = { runId, course: "meadow", strategy: "encounter", observation: {
    x: 7, y: 0, grounded: true, distanceToGap: 16, encounterId: 0, kind: 1,
    targetX: 13, targetY: 0, active: true, forecast: [13, 0, 1, 14, 0, 1],
  } };
  assert.equal((await post(encounter)).status, 200);
  assert.equal((await post(encounter)).status, 429);
  assert.equal((await post({ ...encounter, strategy: "jump_timing", observation: approach })).status, 200);
  assert.equal(calls, 2);
});

test("reports a missing key without contacting the provider", async t => {
  const post = await start(t, {
    fetchImpl: async () => assert.fail("provider must not be called"),
  });
  const result = await post();
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), { error: "missing_key" });
});
