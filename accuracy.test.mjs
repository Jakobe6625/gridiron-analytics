import test from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "./accuracy.mjs";
import { score } from "./frontend/scoring.mjs";
import fs from "node:fs";

const player = {
  player_id: "p",
  player_display_name: "Test",
  team: "A",
  passing_yards: 120,
  passing_tds: 1,
  rushing_yards: 0,
  receiving_yards: 0,
  rushing_tds: 0,
  receiving_tds: 0,
};
const prior = [1, 2, 3].map((week) => ({ week, actual: [player] }));
const next = {
  week: 4,
  firstDate: "2026-10-01",
  actual: [],
  remaining: { A: [{ week: 4, opponent: "B" }] },
  defense: { B: { passing_yards: { ratio: 1 }, passing_tds: { ratio: 1 } } },
};
test("same-week results never enter the forecast, recorded zeroes count", () => {
  const run = (value) =>
    evaluate([
      ...prior,
      { ...next, actual: [{ ...player, passing_yards: value }] },
    ]).rows[0];
  assert.deepEqual(run(0).yards, run(900).yards);
  assert.equal(run(0).actual[0], 0);
  assert.equal(
    evaluate([...prior, next], {}, "2026-10-02").locks[4],
    undefined,
  );
});
test("pregame predictions survive later corrections and score only matched appearances", () => {
  const { locks } = evaluate([...prior, next], {}, "2026-09-30");
  const revised = prior.map((w) => ({
    ...w,
    actual: [{ ...player, passing_yards: 300 }],
  }));
  const result = evaluate([...revised, { ...next, actual: [player] }], locks);
  assert.deepEqual(result.rows[0].yards, [120, 120, 120]);
  assert.equal(
    evaluate([...prior, { ...next, actual: [{ ...player, team: "X" }] }], locks)
      .rows.length,
    0,
  );
});
test("MAE and bias separate magnitude from direction", () => {
  const result = score(
    [
      { yards: [8, 9, 10], actual: [10] },
      { yards: [12, 9, 10], actual: [10] },
    ],
    "yards",
  );
  assert.deepEqual(
    result.map((r) => r.mae),
    [2, 1, 0],
  );
  assert.deepEqual(
    result.map((r) => r.bias),
    [0, -1, 0],
  );
});
test("all forecasts have matching actuals and finite predictions", () => {
  for (const y of [2024, 2025, 2026]) {
    const { rows } = JSON.parse(
      fs.readFileSync("frontend/public/accuracy/" + y + ".json"),
    );
    assert.ok(rows.length);
    for (const r of rows) {
      assert.ok(r.week >= 4 && r.week <= 18);
      assert.ok([...r.actual, ...r.yards, ...r.tds].every(Number.isFinite));
    }
  }
});
