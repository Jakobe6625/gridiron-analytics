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
