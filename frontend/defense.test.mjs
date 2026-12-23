import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  credits,
  defensiveGames,
  defenses,
  defenders,
  rank,
} from "./defense.mjs";
import { summarizeLogs } from "./profile.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)));
const row = (week, team, pos, sacks) => [
  week,
  team,
  pos,
  1,
  sacks,
  0,
  1,
  0,
  0,
  1,
  2,
];
const people = {
  a: { name: "Same", logs: [row(1, "BUF", "DE", 0.5), row(2, "MIN", "LB", 1)] },
  b: { name: "Same", logs: [row(1, "CIN", "DE", 1.5)] },
};
test("IDs, weekly position, team changes, split sacks, ties and byes", () => {
  const rows = defenders(people);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rank(rows, (r) => r.stats[1]).map((r) => r.rank),
    [1, 1],
  );
  assert.equal(
    defenders(people, { position: "DE", club: "BUF" })[0].stats[1],
    0.5,
  );
  assert.equal(defenders(people, { week: "2" })[0].team, "MIN");
  assert.deepEqual(defenders(people, { week: "3" }), []);
});
test("opponent inversion, directional ranks, and play-weighted EPA and stops", () => {
  const games = defensiveGames(
    [
      {
        team: "BUF",
        opponent_team: "CIN",
        pass: 180,
        rush: 80,
        epa: 5,
        snaps: 10,
        wins: 6,
        week: 1,
      },
      {
        team: "CIN",
        opponent_team: "BUF",
        pass: 120,
        rush: 75,
        epa: -3,
        snaps: 8,
        wins: 3,
        week: 1,
      },
    ],
    { a: { logs: people.a.logs.slice(0, 1) }, b: people.b },
  );
  for (const k of ["pass", "rush", "yards", "epa", "success"])
    assert.equal(defenses(games, k)[0].team, "BUF");
  assert.equal(defenses(games, "sacks")[0].team, "CIN");
  const [buf] = defenses(
    [games[1], { ...games[1], week: 2, points: -1, stops: 2, snaps: 12 }],
    "epa",
  );
  assert.equal(buf.epa, 0.1);
  assert.equal(buf.success, 35);
  assert.throws(() => defensiveGames([{}], {}));
  assert.throws(() =>
    defensiveGames([], { p: { logs: [[1, "MIN", "LB", null]] } }),
  );
});
for (const year of [2024, 2025, 2026])
  test(
    year +
      " defense joins every official dashboard game and existing profile IDs",
    () => {
      const season = read("./seasons/" + year + ".json");
      const data = read("./public/defense/" + year + ".json");
      const profiles = read(
        year === 2026 ? "../profiles/current.json" : "../profiles/index.json",
      );
      assert.deepEqual(Object.keys(data), Object.keys(season));
      for (const [phase, people] of Object.entries(data)) {
        const games = defensiveGames(season[phase].teams, people);
        assert.equal(games.length, season[phase].teams.length);
        for (const [pid, p] of Object.entries(people)) {
          assert.ok(profiles[pid], pid);
          for (const [, team, , ...values] of p.logs) {
            assert.equal(values.length, credits.length);
            assert.ok(team && values.every(Number.isFinite));
          }
          if (year === 2026) {
            const summary = summarizeLogs(profiles[pid].logs, "Defense", phase);
            assert.deepEqual(
              summary.totals,
              summary.labels.map((_, i) =>
                p.logs.reduce((n, r) => n + r[i + 3], 0),
              ),
            );
          }
        }
      }
    },
  );
