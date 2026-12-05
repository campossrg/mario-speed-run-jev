import assert from "node:assert/strict";
import { test } from "node:test";
import { bestKey, loadHistory, recordRun, saveHistory } from "./runs.mjs";

const result = (overrides = {}) => ({
  course: "tutorial", controller: "jev-timing", outcome: "won",
  wallMs: 2000, requests: 1, fallbacks: 0, actions: [2, 3, 2], ...overrides,
});

test("personal bests are per course and controller and exclude assisted runs and losses", () => {
  let history = { best: {}, recent: [] };
  for (const run of [result(), result({ actions: [2, 3], fallbacks: 1 }), result({ outcome: "lost", actions: [3] }),
    result({ course: "summit" }), result({ controller: "manual", requests: 0 }), result({ actions: [2, 2, 3, 2] })]) {
    history = recordRun(history, run);
  }
  assert.equal(history.recent.length, 6);
  assert.equal(Object.keys(history.best).length, 3);
  assert.equal(history.best[bestKey(result())].actions.length, 3);
  history = recordRun(history, result({ actions: [3, 2] }));
  assert.deepEqual(history.best[bestKey(result())].actions, [3, 2]);
});

test("history is bounded, can reload, and ignores corrupt storage", () => {
  let value;
  const storage = { getItem: () => value, setItem: (key, json) => { value = json; } };
  let history = { best: {}, recent: [] };
  for (let i = 0; i < 15; i++) history = recordRun(history, result({ wallMs: i }));
  assert.ok(saveHistory(storage, history));
  assert.deepEqual(loadHistory(storage), history);
  assert.equal(history.recent.length, 12);
  value = JSON.stringify({ best: { invalid: result() }, recent: [result({ actions: [8] })] });
  assert.deepEqual(loadHistory(storage), { best: {}, recent: [] });
  value = "{";
  assert.deepEqual(loadHistory(storage), { best: {}, recent: [] });
});
