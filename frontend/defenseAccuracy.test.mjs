import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { replayDefense, byStat, winners } from "./defenseAccuracy.mjs";

function sample() {
  const weeks = Array.from({ length: 17 }, (_, i) => i + 1);
  const teams = weeks.flatMap((week) =>
    ["A", "B"].map((team) => ({
      week,
      team,
      opponent_team: team === "A" ? "B" : "A",
    })),
  );
  const player = (team, sacks = []) => ({
    name: team,
    logs: weeks.map((w) => [
      w,
      team,
      "DE",
      0,
      sacks[w - 1] ?? 0,
      0,
      0,
      0,
      0,
      0,
      0,
    ]),
  });
  return [
    { teams },
    { a: player("A", [1, 0.5]), b: player("B"), c: player("A") },
  ];
}
test("single-game replay uses earlier weeks only and distinguishes zeroes, absences and trades", () => {
  const [season, players] = sample();
  players.a.logs[5][1] = "B";
  players.a.logs.splice(4, 1);
  const { rows, seasonRows } = replayDefense("test", season, players);
  assert.deepEqual(rows[0].values, [0.5, 0.625, 0.625]);
  assert.deepEqual(rows[0].actual, [0]);
  assert.equal(rows[0].week, 4);
  assert.ok(!rows.some((r) => [5, 6].includes(r.week)));
  assert.equal(seasonRows.length, 0);
  players.a.logs[3][4] = 4;
  players.b.logs[3][4] = 6;
  const replay = replayDefense("test", season, players);
  assert.deepEqual(replay.rows[0].values, rows[0].values);
  assert.deepEqual(replay.rows[0].actual, [4]);
});
test("reject incomplete, duplicate and missing credit data", () => {
  for (const change of [
    (p) => p.b.logs.pop(),
    (p) => p.a.logs.push(p.a.logs[0]),
    (p) => (p.a.logs[3][4] = null),
  ]) {
    const [season, p] = sample();
    change(p);
    assert.throws(() => replayDefense("test", season, p), /defensive/);
  }
});
test("report all tied models and no winners for empty categories", () => {
  const stats = byStat([{ cat: "Solo", values: [1, 2, 1], actual: [1] }]);
  assert.deepEqual(winners(stats[0].scores, "mae"), ["Average", "Trend"]);
  assert.deepEqual(winners(stats[1].scores, "rmse"), []);
});
test("2025 sack scores and fixed Week 9 eligibility survive later absences", () => {
  const read = (file) =>
    JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")).REG;
  const season = read("./seasons/2025.json"),
    people = read("./public/defense/2025.json");
  const { rows, seasonRows } = replayDefense("2025", season, people);
  const sacks = byStat(rows)[1];
  assert.equal(sacks.n, 3411);
  assert.equal(sacks.scores[1].mae.toFixed(5), "0.34764");
  assert.equal(byStat(seasonRows)[1].n, 309);
  const target = seasonRows.find(
    (r) =>
      r.cat === "Sacks" && people[r.id].logs.some((g) => g[0] > 9 && g[4] > 0),
  );
  people[target.id].logs = people[target.id].logs.filter((g) => g[0] <= 9);
  const after = replayDefense("2025", season, people).seasonRows.find(
    (r) => r.cat === "Sacks" && r.id === target.id,
  );
  assert.deepEqual(after.values, target.values);
  assert.ok(after.actual[0] < target.actual[0]);
});
