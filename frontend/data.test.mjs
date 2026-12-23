import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare } from "./projection.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));

for (const year of [2024, 2025, 2026]) {
  test(year + " dashboard contains complete, reciprocal team games", () => {
    const snapshot = read("./seasons/" + year + ".json");
    const clubs = new Set(snapshot.REG.teams.map((row) => row.team));
    assert.equal(clubs.size, 32);
    if (year < 2026) {
      assert.equal(snapshot.REG.teams.length, 544);
      assert.equal(snapshot.POST.teams.length, 26);
    }
    for (const [phase, { teams, players }] of Object.entries(snapshot)) {
      assert.ok(["REG", "POST"].includes(phase));
      assert.ok(teams.length && players.length);
      const games = new Map(teams.map((g) => [g.team + ":" + g.week, g]));
      assert.equal(games.size, teams.length, "Duplicate team/week");
      for (const g of teams) {
        assert.ok(
          Number.isInteger(g.week) &&
            (phase === "REG"
              ? g.week >= 1 && g.week <= 18
              : g.week >= 19 && g.week <= 22),
        );
        assert.ok(clubs.has(g.team) && g.team !== g.opponent_team);
        assert.equal(
          games.get(g.opponent_team + ":" + g.week)?.opponent_team,
          g.team,
        );
        for (const key of ["pass", "rush", "epa", "snaps", "wins"])
          assert.ok(Number.isFinite(g[key]), g.team + " invalid " + key);
        assert.ok(g.snaps > 0 && g.wins >= 0 && g.wins <= g.snaps);
      }
      for (const p of players) {
        assert.ok(p.name && p.team.split("/").every((team) => clubs.has(team)));
        for (const category of ["passing", "rushing", "receiving"]) {
          assert.ok(Number.isInteger(p[category + "_yards"]));
          assert.ok(
            Number.isInteger(p[category + "_tds"]) && p[category + "_tds"] >= 0,
          );
        }
      }
    }
  });
}

test("every historical profile points to a usable archive", () => {
  const index = read("../profiles/index.json");
  const buckets = new Map();
  for (const [id, entry] of Object.entries(index)) {
    assert.match(entry.bucket, /^\d+$/);
    if (!buckets.has(entry.bucket))
      buckets.set(entry.bucket, read("../profiles/" + entry.bucket + ".json"));
    const logs = buckets.get(entry.bucket)[id];
    assert.ok(logs?.length, id);
    assert.equal(logs[0][0], entry.first);
    assert.equal(logs.at(-1)[0], entry.last);
    for (const [year, week, phase, team, opponent, ...stats] of logs) {
      assert.ok(year >= 1999 && year < 2026 && week > 0 && week <= 22, id);
      assert.ok(["REG", "POST"].includes(phase) && team && opponent, id);
      assert.ok(stats.every(Number.isFinite), id);
    }
  }
});

test("browser models match the API four-game regression", () => {
  const p = compare(
    {
      latestTeam: "CIN",
      games: 4,
      passing_yards: 800,
      passing_tds: 0,
      recent: [100, 200, 500].map((passing_yards) => ({
        passing_yards,
        passing_tds: 0,
      })),
    },
    "passing",
    new Map([["CIN", 16]]),
    {
      remaining: { CIN: [{ opponent: "BUF" }] },
      defense: {
        BUF: { passing_yards: { ratio: 1.2 }, passing_tds: { ratio: 1 } },
      },
    },
  );
  assert.deepEqual(
    [p.yards.actual, p.yards.total, p.yards.adjusted, p.yards.trend],
    [800, 1000, 1020, 1057],
  );
});
