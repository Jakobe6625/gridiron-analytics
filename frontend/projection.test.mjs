import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./projection.mjs";
import { readFileSync } from "node:fs";

test("missed games are not added back after a trade", () => {
  const player = {
    games: 8,
    team: "BUF/LA",
    latestTeam: "LA",
    rushing_yards: 750,
    rushing_tds: 0,
  };
  const p = project(
    player,
    "rushing",
    new Map([
      ["BUF", 11],
      ["LA", 12],
    ]),
  );
  assert.equal(p.left, 5);
  assert.equal(p.yards.total, 1219);
  assert.equal(p.tds.total, 0);
  assert.equal(
    project(player, "rushing", new Map([["LA", 17]])).yards.total,
    750,
  );
  assert.throws(() =>
    project({ ...player, games: 0 }, "rushing", new Map([["LA", 12]])),
  );
});

test("every current projection has a valid average and remaining game count", () => {
  const { teams, players } = JSON.parse(
    readFileSync(new URL("./seasons/2026.json", import.meta.url)),
  ).REG;
  const played = new Map();
  for (const { team } of teams) played.set(team, (played.get(team) || 0) + 1);
  for (const player of players)
    for (const category of ["passing", "rushing", "receiving"]) {
      const p = project(player, category, played);
      assert.ok(p.left >= 0 && p.left < 17);
      for (const stat of [p.yards, p.tds])
        assert.ok(
          Number.isFinite(stat.average) && Number.isInteger(stat.total),
        );
    }
});

import { compare, factor } from "./projection.mjs";
test("defensive adjustment is bounded and only affects remaining games", () => {
  assert.equal(factor(0), 0.75);
  assert.equal(factor(3), 1.25);
  assert.equal(factor(1), 1);
  const player = {
    latestTeam: "A",
    games: 10,
    passing_yards: 2000,
    passing_tds: 20,
  };
  const p = compare(player, "passing", new Map([["A", 16]]), {
    remaining: { A: [{ opponent: "B" }] },
    defense: {
      B: { passing_yards: { ratio: 1.2 }, passing_tds: { ratio: 0.5 } },
    },
  });
  assert.equal(p.yards.total, 2200);
  assert.equal(p.yards.adjusted, 2220);
  assert.equal(p.schedule[0].tds.value, 1.5);
});

test("all matchups are reciprocal and all three forecast categories preserve V1", () => {
  const data = JSON.parse(
    readFileSync(new URL("./seasons/2026.json", import.meta.url)),
  ).REG;
  const played = new Map();
  for (const { team } of data.teams)
    played.set(team, (played.get(team) || 0) + 1);
  for (const [team, games] of Object.entries(data.remaining)) {
    assert.equal(games.length + played.get(team), 17);
    for (const g of games)
      assert.ok(
        data.remaining[g.opponent].some(
          (o) => o.week === g.week && o.home !== g.home && o.opponent === team,
        ),
      );
  }
  for (const p of data.players)
    for (const cat of ["passing", "rushing", "receiving"]) {
      const base = project(p, cat, played);
      const result = compare(p, cat, played, data);
      for (const k of ["yards", "tds"]) {
        assert.equal(result[k].total, base[k].total);
        assert.ok(Number.isFinite(result[k].adjusted));
        assert.ok(Number.isFinite(result[k].trend));
        assert.equal(p.recent.length, Math.min(3, p.games));
        if (p.games <= 3) assert.equal(result[k].trend, result[k].adjusted);
        for (const g of result.schedule)
          assert.ok(g[k].rank >= 1 && g[k].rank <= 32);
      }
    }
});
test("recent form changes future games only and keeps both earlier projections", () => {
  const player = {
    games: 10,
    latestTeam: "A",
    passing_yards: 2000,
    passing_tds: 20,
    recent: [300, 0, 600].map((passing_yards) => ({
      passing_yards,
      passing_tds: 1,
    })),
  };
  const data = {
    remaining: { A: [{ opponent: "B" }] },
    defense: {
      B: { passing_yards: { ratio: 1.2 }, passing_tds: { ratio: 1 } },
    },
  };
  const p = compare(player, "passing", new Map([["A", 16]]), data);
  assert.equal(p.yards.total, 2200);
  assert.equal(p.yards.adjusted, 2220);
  assert.equal(p.yards.trend, 2275);
  assert.equal(p.tds.trend, 22);
});
