import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { directory, summarizeLogs, norm, bestCategory } from "./profile.mjs";

const read = (name) =>
  JSON.parse(
    readFileSync(new URL("../profiles/" + name + ".json", import.meta.url)),
  );
const index = read("index");
const current = read("current");
const people = directory(index, current);
test("search keeps namesakes separate and normalizes punctuation", () => {
  assert.equal(norm("Ja’Marr Chase"), "jamarrchase");
  const players = people.filter((p) => p.name === "Josh Allen");
  assert.ok(new Set(players.map((p) => p.id)).size >= 2);
  assert.equal(players.find((p) => p.pos === "QB").first, 2018);
});
test("weekly logs split phases and preserve team changes and recorded zeros", () => {
  const logs = [
    [2025, 2, "REG", "CIN", "KC", 4, 1],
    [2025, 5, "REG", "BUF", "NYJ"],
    [2025, 19, "POST", "BUF", "KC", 200],
    [2026, 1, "REG", "BUF", "MIA", 150],
  ];
  const regular = summarizeLogs(logs, "Passing", "REG");
  assert.deepEqual(regular.totals, [154, 1, 0, 0, 0]);
  assert.equal(regular.seasons[1].teams, "CIN/BUF");
  assert.equal(regular.seasons[1].games[0].week, 5);
  assert.equal(summarizeLogs(logs, "Passing", "POST").totals[0], 200);
});
test("career totals from a completed career include pre-2024 games", () => {
  const p = people.find((p) => p.name === "Tom Brady");
  const logs = read(p.bucket)[p.id];
  const career = summarizeLogs(logs, bestCategory(p, logs), "REG");
  // Independently summed nflverse weekly rows. NFL.com differs by two yards.
  assert.equal(career.totals[0], 89216);
  assert.equal(career.totals[1], 649);
});
test("profile weekly totals agree with all current player leaderboard entries", () => {
  const file = JSON.parse(
    readFileSync(new URL("./seasons/2026.json", import.meta.url)),
  );
  for (const [phase, data] of Object.entries(file)) {
    for (const row of data.players) {
      const matches = Object.values(current).filter((p) => p.name === row.name);
      assert.ok(
        matches.some((p) =>
          ["Passing", "Rushing", "Receiving"].every((cat) => {
            const { totals, count } = summarizeLogs(p.logs, cat, phase);
            return (
              count === row.games &&
              totals[0] === row[cat.toLowerCase() + "_yards"] &&
              totals[1] === row[cat.toLowerCase() + "_tds"]
            );
          }),
        ),
        row.name,
      );
    }
  }
});
