import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forecastDefense, mergeRankings } from "./defenseForecast.mjs";
import { defensiveGames, defenses } from "./defense.mjs";
const read = (name) =>
  JSON.parse(readFileSync(new URL(name, import.meta.url))).REG;
const season = read("./seasons/2025.json");
const people = read("./public/defense/2025.json");
test("defensive projections keep half sacks, zeroes, trades and known remaining opponents", () => {
  const weeks = Array.from({ length: 17 }, (_, i) => i + 1);
  const teams = weeks.flatMap((week) =>
    [
      ["A", "B"],
      ["B", "A"],
    ].map(([team, opponent_team]) => ({ week, team, opponent_team })),
  );
  const logs = (team, values) =>
    values.map((v, i) => [i + 1, team, "LB", 0, v, 0, 0, 0, 0, 0, 0]);
  const a = logs("A", [0, 0.5, 0, 1.5]);
  a[0][1] = "B";
  const defenders = {
    a: { name: "A", logs: a },
    b: { name: "B", logs: logs("B", [0, 0, 0, 0]) },
    c: { name: "C", logs: logs("A", [0]) },
  };
  const [p] = forecastDefense({ teams }, defenders, 1, 4);
  assert.equal(p.team, "A");
  assert.equal(p.actual, 2);
  assert.equal(p.average, 8.5);
  assert.equal(p.matchup, 2 + 13 * 0.5 * 1.25);
  assert.ok(Math.abs(p.trend - (2 + (13 * 1.25 * (0.5 + 2 / 3)) / 2)) < 1e-8);
  assert.throws(() =>
    forecastDefense({ teams: teams.slice(2) }, defenders, 1, 4),
  );
});
test("all eight forecasts ignore later box scores and team changes", () => {
  const earlier = structuredClone(people);
  for (const p of Object.values(earlier))
    p.logs = p.logs.filter((g) => g[0] <= 9);
  for (let stat = 0; stat < 8; stat++) {
    const rows = forecastDefense(season, people, stat, 9);
    assert.ok(rows.length);
    assert.deepEqual(rows, forecastDefense(season, earlier, stat, 9));
    assert.ok(
      rows.every((p) =>
        [p.average, p.matchup, p.trend].every((n) => n >= p.actual),
      ),
    );
  }
});
test("regular season exports have complete schedules at live and historical cutoffs", () => {
  for (const year of [2024, 2025, 2026]) {
    const s = read("./seasons/" + year + ".json"),
      p = read("./public/defense/" + year + ".json");
    const week = Math.min(17, Math.max(...s.teams.map((g) => g.week)));
    assert.ok(forecastDefense(s, p, 0, week).length);
  }
});
test("API join requires the same league, games, eligible plays and metrics", () => {
  const local = defenses(defensiveGames(season.teams, people), "epa");
  const items = local.map((r) => ({
    ...r,
    pass_yards: r.pass,
    games: r.games.length,
  }));
  const data = { items, total: items.length };
  assert.deepEqual(mergeRankings(data, local), local);
  for (const change of [
    { team: "ZZ" },
    { games: 1 },
    { success: null },
    { snaps: 0 },
    { epa: -120 },
  ]) {
    assert.throws(() =>
      mergeRankings(
        { ...data, items: [{ ...items[0], ...change }, ...items.slice(1)] },
        local,
      ),
    );
  }
  assert.throws(() => mergeRankings({ ...data, total: 1 }, local));
});

test("a partial week keeps pending games and excludes completed matchups", () => {
  const first = season.teams.find((g) => g.week === 16);
  const done = new Set([first.team, first.opponent_team]);
  const teams = [], remaining = {};
  for (const g of season.teams) {
    if (g.week < 16 || (g.week === 16 && done.has(g.team))) teams.push(g);
    else (remaining[g.team] ??= []).push({ week: g.week, opponent: g.opponent_team });
  }
  const partial = structuredClone(people);
  for (const p of Object.values(partial))
    p.logs = p.logs.filter(([w, t]) => w < 16 || (w === 16 && done.has(t)));
  const predict = () => forecastDefense({ teams, remaining }, partial, 0, 16, {
    singleGame: true,
    targetWeek: 16,
  });
  const rows = predict();
  assert.equal(new Set(rows.map((p) => p.team)).size, 30);
  assert.ok(rows.every((p) => !done.has(p.team) && !done.has(p.opp)));
  const team = rows[0].team;
  remaining[team][0].opponent = first.team;
  assert.throws(predict, /Incomplete schedule/);
  remaining[team].shift();
  assert.throws(predict, /Incomplete schedule/);
});
