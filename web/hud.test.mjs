import assert from "node:assert/strict";
import test from "node:test";
import { glyphs, hudLayout, hudValues } from "./hud.mjs";

test("score is 100 per coin, padded like the NES bar", () => {
  const values = hudValues({ coins: 3, ticks: 0, tickMs: 125, world: "1-1" });
  assert.deepEqual(values, { score: "000300", coins: "x03", world: "1-1", time: "400" });
});

test("the clock loses one unit per 0.4 s of simulated time and stops at zero", () => {
  const time = (ticks) => hudValues({ coins: 0, ticks, tickMs: 125, world: "1-1" }).time;
  assert.equal(time(3), "400");
  assert.equal(time(4), "399");
  assert.equal(time(80), "375");
  assert.equal(time(1_000_000), "000");
});

test("every character on the bar has a 5x7 glyph", () => {
  const text = hudLayout(hudValues({ coins: 12, ticks: 99, tickMs: 125, world: "P-1" })).map(([t]) => t).join("");
  for (const char of text) {
    assert.equal(glyphs[char]?.length, 7, `missing glyph ${char}`);
    assert.ok(glyphs[char].every((row) => row.length === 5));
  }
});
