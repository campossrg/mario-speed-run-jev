import assert from "node:assert/strict";
import { test } from "node:test";
import { requestMockDecision } from "./decisions.mjs";

test("the mock jumps only when grounded at the edge", async () => {
  for (const [grounded, distanceToGap, action] of [
    [true, 5, "run_right"],
    [true, 1, "jump_right"],
    [false, 1, "run_right"],
    [false, null, "run_right"],
  ]) {
    const reply = await requestMockDecision({ grounded, distanceToGap }, { latencyMs: 0 });
    assert.deepEqual(reply, { kind: "answer", action });
  }
});

test("a reply that misses the deadline becomes a timeout", async () => {
  const reply = await requestMockDecision({}, { latencyMs: 1000, timeoutMs: 0 });
  assert.deepEqual(reply, { kind: "timeout" });
});

test("cancelling a pending decision rejects it with the abort reason", async () => {
  const controller = new AbortController();
  const reply = requestMockDecision({}, { signal: controller.signal, latencyMs: 1000 });
  controller.abort();
  await assert.rejects(reply, { name: "AbortError" });
});
