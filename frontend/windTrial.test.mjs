import test from "node:test";
import assert from "node:assert/strict";
import { summarize, view } from "./windTrial.mjs";
import { gameKey } from "./weather.mjs";

test("paired errors, signed bias, distinct fixtures and wind groups", () => {
  const rows = [
    { fixture: "a", wind: 15, yards: [90, 100, 108, 104], actual: 100 },
    { fixture: "a", wind: 15, yards: [110, 100, 96, 94], actual: 100 },
    { fixture: "b", wind: 0, yards: [90, 100, 103, 103], actual: 100 },
    { fixture: "c", wind: null, yards: [90, 100, 103, 103], actual: 100 },
  ];
  const r = summarize(rows, "high");
  assert.equal(r.games, 1);
  assert.equal(r.n, 2);
  assert.equal(r.stats[3].mae, 5);
  assert.equal(r.stats[3].bias, -1);
  assert.equal(r.stats[3].over, 1);
  assert.equal(r.stats[3].rmse, Math.sqrt(26));
  assert.equal(summarize(rows, "normal").n, 1);
  assert.equal(summarize(rows, "adjusted").n, 2);
  assert.equal(summarize(rows, "all").n, 4);
  assert.deepEqual(summarize([], "all").stats, []);
});

test("expire provisional forecasts, preserve frozen forecasts, reject schedule changes", () => {
  const game = {
    date: "2027-01-03",
    time: "12:00",
    week: 17,
    away: "A",
    home: "B",
    venue: "X",
    roof: "open",
  };
  const snap = {
    week: 17,
    saved: "2027-01-01T00:00Z",
    kickoff: "2027-01-03T17:00Z",
    forecast: { fetched: "2027-01-01T00:00Z" },
    roof: "open",
    weight: 1,
  };
  const data = { locks: {}, preview: { [gameKey(game)]: snap } };
  const at = Date.parse(snap.saved);
  assert.equal(view(data, game, at).fallback, false);
  assert.equal(view(data, { ...game, roof: "closed" }, at).fallback, true);
  assert.equal(view(data, game, at + 43200000).fallback, true);
  assert.equal(view(data, { ...game, time: "14:00" }, at), null);
  assert.equal(view(data, game, Date.parse(snap.kickoff)), null);
  data.locks = data.preview;
  assert.equal(view(data, game, Date.parse(snap.kickoff)).fallback, false);
});
