import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare, metrics } from "./weatherReview.mjs";

const sample = {
  2025: {
    games: {
      a: [
        [true],
        [
          ["A", "BUF", 50, 1, 2],
          ["B", "KC", 100, 3, 3],
          ["C", "LAC", 400, 9, 10],
        ],
      ],
      b: [[true], [["A", "BUF", 150, 3, 8]]],
      c: [
        [false],
        [
          ["A", "BUF", 200, 4, 5],
          ["B", "KC", 100, 0, 2],
        ],
      ],
      d: [[false], [["B", "KC", 200, 1, 2]]],
      e: [[null], [["A", "BUF", 999, 100, 100]]],
    },
  },
  2026: { games: { f: [[false], [["C", "LAC", 10, 0, 1]]] } },
};
test("same player-season, exposed weights, game counts and filters", () => {
  const stat = metrics.QB[0];
  const x = compare(sample, stat, 0);
  assert.equal(x.players, 2);
  assert.equal(x.n, 3);
  assert.equal(x.reference, 3);
  assert.deepEqual(x.games, [2, 2]);
  assert.equal(x.a, 100);
  assert.equal(x.b, 550 / 3);
  assert.equal(compare(sample, stat, 0, "KC").diff, -50);
  assert.equal(compare(sample, stat, 0, "", "A").diff, -100);
  assert.equal(compare(sample, stat, 0, "", "C"), null);
});
test("percentage-point differences use matched attempts", () => {
  const x = compare(sample, metrics.QB[1], 0);
  assert.equal(x.n, 13);
  assert.equal(x.reference, 9);
  assert.equal(x.a, 700 / 13);
  assert.equal(x.b, 875 / 13);
  assert.equal(compare(sample, metrics.QB[1], 0, "BUF").diff, -40);
});
test("all published positions have valid observed outdoor logs and statistics", () => {
  const read = (name) =>
    JSON.parse(
      readFileSync(
        new URL("./public/weather/" + name + ".json", import.meta.url),
      ),
    );
  const current = read("review");
  const games = new Map(
    Object.values(
      JSON.parse(
        readFileSync(new URL("./public/weather-history.json", import.meta.url)),
      ),
    )
      .flat()
      .filter((g) => g.reg && g.env === "outdoor")
      .map((g) => [g.game, g]),
  );
  for (const [role, stats] of Object.entries(metrics)) {
    const data = { ...read(role), 2026: current.current[role] };
    assert.equal(Object.keys(data).length, 12);
    for (const [year, season] of Object.entries(data)) {
      for (const [key, [flags, logs]] of Object.entries(season.games)) {
        const game = games.get(key);
        assert.equal(game.year, +year);
        assert.equal(flags[0], game.wind == null ? null : game.wind >= 15);
        assert.equal(flags.length, 5);
        for (const [id, team, ...values] of logs) {
          assert.ok(season.players[id]);
          assert.ok([game.away, game.home].includes(team));
          assert.ok(values.every((x) => x === null || Number.isFinite(x)));
          assert.equal(
            values.length,
            Math.max(...stats.flatMap((s) => s.slice(1))) + 1,
          );
        }
      }
    }
    for (const stat of stats)
      assert.ok(Number.isFinite(compare(data, stat, 0).diff));
  }
});
