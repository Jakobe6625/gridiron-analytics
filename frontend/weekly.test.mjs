import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validUpdate,
  record,
  history,
  scouting,
  projections,
} from "./weekly.mjs";
import { compare } from "./projection.mjs";
import { forecastDefense } from "./defenseForecast.mjs";

const read = (path) =>
  JSON.parse(readFileSync(new URL(path + ".json", import.meta.url)));
for (const year of [2024, 2025, 2026]) {
  test(
    year + " schedule has unique fixtures, verified scores and leaders",
    () => {
      const games = read("./seasons/games-" + year),
        snapshot = read("./seasons/" + year);
      assert.equal(games.filter((g) => g.week <= 18).length, 272);
      const seen = new Set();
      for (const g of games) {
        assert.notEqual(g.away, g.home);
        for (const team of [g.home, g.away]) {
          const key = g.week + team;
          assert(!seen.has(key));
          seen.add(key);
          const logs = snapshot[g.week <= 18 ? "REG" : "POST"]?.teams;
          const log = logs?.find((r) => r.team === team && r.week === g.week);
          assert.equal(!!log, !!g.scores);
          if (log) {
            assert.equal(log.opponent_team, team === g.home ? g.away : g.home);
            assert(g.scores.length === 2 && g.scores.every(Number.isInteger));
            assert(g.leaders.some(([t]) => team === t));
          } else if (g.week <= 18) {
            assert(
              snapshot.REG.remaining[team].some(
                (r) =>
                  r.week === g.week &&
                  r.home === (g.home === team) &&
                  r.opponent === (team === g.home ? g.away : g.home),
              ),
            );
          }
        }
      }
    },
  );
}
test("history and records exclude later meetings, include ties and reverse venues", () => {
  const game = { year: 2026, week: 6, away: "A", home: "B", scores: [3, 0] };
  const series = history(
    [
      game,
      { ...game, week: 7 },
      { ...game, week: 1, scores: [0, 0] },
      { ...game, home: "A", away: "B", year: 2025 },
      { ...game, away: "C", week: 1 },
    ],
    2026,
    game,
  );
  assert.equal(series.length, 2);
  assert.equal(record(series, "A"), "0–1–1");
});
test("team strength uses earlier plays only, snap weighting and opposite ranks", () => {
  const row = {
    week: 1,
    team: "A",
    opponent_team: "B",
    pass: 100,
    rush: 100,
    epa: 3,
    wins: 1,
    snaps: 2,
  };
  const rows = [
    row,
    { ...row, week: 2, snaps: 4 },
    { ...row, team: "B", opponent_team: "A", pass: 30 },
    { ...row, week: 3, pass: 800 },
  ];
  const { attack, allowed } = scouting(rows, 3);
  assert.equal(attack.A.epa, 1);
  assert.equal(attack.A.rank.pass, 1);
  assert.equal(allowed.B.rank.pass, 2);
  assert.equal(attack.A.pass, 100);
  assert.equal(scouting(rows, 1).count, 0);
});
test("all remaining fixtures use the correct opponent and match the three season models", () => {
  const season = read("./seasons/2026").REG;
  const people = read("./public/defense/2026").REG;
  const games = read("./seasons/games-2026").filter(
    (g) => !g.scores && g.week <= 18,
  );
  const played = new Map(
    Object.keys(season.remaining).map((t) => [
      t,
      17 - season.remaining[t].length,
    ]),
  );
  const sums = new Map();
  for (const g of games) {
    for (const k of ["yards", "tds", 1]) {
      const rows = projections(season, g, people, k);
      for (const team of [g.home, g.away])
        assert(rows.some((p) => p.team === team));
      for (const r of rows) {
        const values = [r.average, r.matchup, r.trend];
        assert(values.every(Number.isFinite));
        if (k === 1) {
          assert.equal(r.opp, r.team === g.home ? g.away : g.home);
          const prev = sums.get(r.id) || [r.actual, r.actual, r.actual];
          sums.set(
            r.id,
            values.map((x, i) => x + prev[i]),
          );
        } else {
          const p = season.players.find(
            (p) =>
              p.name === r.name &&
              p.latestTeam === r.team &&
              p[r.category + "_yards"] === r.volume,
          );
          const base = compare(p, r.category, played, season);
          const game = base.schedule.find((x) => x.week === g.week);
          assert.deepEqual(values, [
            base[k].average,
            game[k].value,
            game[k].trend,
          ]);
        }
      }
    }
  }
  const last = Math.max(...season.teams.map((r) => r.week));
  for (const r of forecastDefense(season, people, 1, last)) {
    if (!r.remaining) continue;
    const actual = sums.get(r.id);
    [r.average, r.matchup, r.trend].forEach((val, i) =>
      assert(Math.abs(val - actual[i]) < 1e-8),
    );
  }
});

test("schedule updates cannot remove finals or duplicate games", () => {
  const games = read("./seasons/games-2026");
  const modified = structuredClone(games);
  assert(validUpdate(modified, games));
  delete modified[0].scores;
  assert(!validUpdate(modified, games));
  assert(!validUpdate([...games, games[0]], games));
  assert(!validUpdate(null, games));
});
