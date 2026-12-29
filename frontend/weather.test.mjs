import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  conditions,
  forecastStatus,
  gameKey,
  outlook,
  teamSplits,
  playerSplits,
} from "./weather.mjs";

const game = {
  year: 2026,
  week: 5,
  away: "A",
  home: "B",
  roof: "outdoors",
  venue: "V",
  date: "2026-10-10",
  time: "13:00",
};
const base = {
  year: 2026,
  week: 1,
  home: "A",
  away: "B",
  env: "outdoor",
  temp: 0,
  wind: 15,
  wet: "snow",
  stats: [
    [100, 50, 4, 12, 1, 2],
    [240, 96, 8, 12, 1, 1],
  ],
};
const second = {
  ...base,
  week: 2,
  env: "covered",
  temp: null,
  wind: null,
  wet: null,
  stats: [
    [140, 40, 3, 10, 0, 0],
    [300, 106, 9, 6, 1, 3],
  ],
};
test("suppress old, rescheduled, closed and post-kickoff forecasts", () => {
  const f = {
    kickoff: "2026-10-10T17:00:00Z",
    fetched: "2026-10-10T01:00:00Z",
    temp: 0,
    wind: 0,
  };
  const feed = { [gameKey(game)]: f };
  const now = Date.parse(f.fetched);
  assert.equal(forecastStatus(game, feed, now), "ready");
  assert.equal(
    forecastStatus({ ...game, time: "19:00" }, feed, now),
    "missing",
  );
  assert.equal(
    forecastStatus({ ...game, venue: "Elsewhere" }, feed, now),
    "missing",
  );
  assert.equal(
    forecastStatus({ ...game, roof: "closed" }, feed, now),
    "covered",
  );
  assert.equal(forecastStatus(game, feed, now + 13 * 3600000), "stale");
  assert.equal(
    forecastStatus(
      game,
      { [gameKey(game)]: { ...f, fetched: "2026-10-10T16:00:00Z" } },
      Date.parse(f.kickoff),
    ),
    "started",
  );
  assert.equal(forecastStatus({ ...game, scores: [0, 0] }, feed, now), "final");
  assert.equal(outlook(f, null)[0], "Roof unconfirmed");
  assert.equal(outlook(f, "outdoors")[0], "Weather watch");
  assert.equal(
    outlook({ temp: null, wind: 0, gust: 0, precip: 0 }, "open")[0],
    "Kickoff outlook",
  );
});
test("game orientation, rates, missing data and cutoffs", () => {
  const data = [base, second, { ...base, week: 5 }, { ...base, year: 2027 }];
  const series = (k) => teamSplits(data, game, k);
  assert.deepEqual(
    series("Net passing yards")[0].sides.map((t) => t.value),
    [270, 120],
  );
  assert.equal(series("Net passing allowed")[0].sides[0].value, 120);
  assert.equal(series("Rush share %")[0].sides[0].value, (100 * 17) / 35);
  assert.equal(series("Field goals %")[0].sides[0].value, 50);
  assert.equal(series("Field goals %")[1].sides[1].value, null);
  assert.deepEqual(
    series("Rushing yards").map((r) => r.sides[0].n),
    [2, 1, 1, 1, 1, 0, 1],
  );
});
test("player splits weight completions by attempts, exclude missing reports and mismatched opponents", () => {
  const log = {
    year: 2026,
    week: 1,
    team: "A",
    opponent: "B",
    stats: [80, 1, 1, 2, 0],
  };
  const seasons = [
    {
      year: 2026,
      games: [
        log,
        { ...log, week: 2, stats: [120, 2, 8, 8, 1] },
        { ...log, opponent: "C" },
        { ...log, week: 3 },
      ],
    },
  ];
  const { rows } = playerSplits(
    [base, second],
    seasons,
    "Passing",
    ["Yds", "TD", "Cmp", "Att", "INT"],
    null,
  );
  assert.equal(rows[0].n, 2);
  assert.deepEqual(rows[0].values, [100, 1.5, 90, 0.5]);
  assert.equal(rows[5].values[2], null);
});
test("bundled weather records correspond to completed games with unique participants", () => {
  const read = (name) =>
    JSON.parse(readFileSync(new URL(name, import.meta.url)));
  const archive = read("./public/weather-history.json");
  const first = archive[2015][0];
  const teams = teamSplits([first], { ...first, year: 2016 }, "Net passing yards");
  assert.equal(teams[0].sides[0].n, 1);
  const log = { year: 2015, week: first.week, team: first.away, opponent: first.home, stats: [80, 1, 1, 2, 0] };
  const season = [{ year: 2015, games: [log] }];
  const counts = (year) => playerSplits([first], season, "Passing",
    ["Yds", "TD", "Cmp", "Att", "INT"], year).rows[0].n;
  assert.equal(counts(2015), 1);
  assert.equal(counts(2016), 0);
  const study = read("./public/weather-study.json");
  assert.equal(study.coverage.length, 12);
  assert.equal(study.results.length, 3 * 5 * 12);
  for (const year of [2024, 2025, 2026]) {
    const games = read("./seasons/games-" + year + ".json");
    const seen = new Set();
    assert(archive[year].length > 0);
    for (const g of archive[year]) {
      assert(
        games.some(
          (r) =>
            r.scores &&
            r.week === g.week &&
            r.away === g.away &&
            r.home === g.home,
        ),
      );
      assert.equal(g.year, year);
      for (const t of [g.away, g.home]) {
        assert(!seen.has(g.week + t));
        seen.add(g.week + t);
      }
      assert(g.stats.length === 2 && g.stats.every((row) => row.length === 6));
      if (g.env === "covered")
        assert(!conditions.slice(2).some(([, accept]) => accept(g)));
    }
  }
});
