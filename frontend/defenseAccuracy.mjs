import { credits, validLog } from "./defense.mjs";
import { forecastDefense } from "./defenseForecast.mjs";
import { score } from "./scoring.mjs";

// Never score beyond an unfinished week, even if later results were published.
export function replayDefense(year, season, people) {
  const games = new Map();
  const actual = new Map();
  const covered = new Set();
  let last = 0;
  for (const { week, team, opponent_team } of season.teams) {
    const key = week + ":" + team;
    if (games.has(key) || team === opponent_team || week < 1 || week > 18)
      throw Error("Invalid team game");
    games.set(key, opponent_team);
    last = Math.max(last, week);
  }
  for (const { week, team, opponent_team } of season.teams) {
    if (games.get(week + ":" + opponent_team) !== team)
      throw Error("Unpaired opponents");
  }
  for (const [id, p] of Object.entries(people)) {
    for (const row of p.logs) {
      const key = row[0] + ":" + row[1],
        playerKey = row[0] + ":" + id;
      if (!validLog(row) || !games.has(key) || actual.has(playerKey))
        throw Error("Invalid defensive game log");
      covered.add(key);
      actual.set(playerKey, row);
    }
  }
  if (covered.size !== games.size) throw Error("Incomplete defensive games");
  const unplayed = Object.values(season.remaining ?? {}).flat();
  const through = Math.min(last, ...unplayed.map((g) => g.week - 1));
  const complete = through === 18 && games.size === 544 && !unplayed.length;
  const rows = [],
    seasonRows = [];
  for (let week = 4; week <= through; week++) {
    for (const [stat, [cat]] of credits.entries()) {
      const predict = (singleGame) =>
        forecastDefense(season, people, stat, week - 1, { singleGame });
      const add = (list, p, value) =>
        list.push({
          id: p.id,
          year,
          name: p.name,
          team: p.team,
          opp: p.opp,
          week,
          cat,
          values: [p.average, p.matchup, p.trend],
          actual: [value],
        });
      for (const p of predict(true)) {
        if (p.games < 3) continue;
        const log = actual.get(week + ":" + p.id);
        if (
          log &&
          log[1] === p.team &&
          games.get(week + ":" + p.team) === p.opp
        )
          add(rows, p, log[3 + stat]);
      }
      if (complete && week === 10) {
        for (const p of predict(false)) {
          if (p.games < 3) continue;
          // Retain everyone eligible at the cutoff, including later trades and absences.
          const total = people[p.id].logs.reduce(
            (sum, g) => sum + g[3 + stat],
            0,
          );
          add(seasonRows, p, total);
        }
      }
    }
  }
  return { year, through, complete, rows, seasonRows, locks: {} };
}

export function byStat(rows) {
  const groups = new Map(credits.map(([key]) => [key, []]));
  for (const row of rows) groups.get(row.cat).push(row);
  return credits.map(([key, label]) => {
    const group = groups.get(key);
    return { key, label, n: group.length, scores: score(group, "values") };
  });
}

export function winners(scores, metric) {
  if (!scores[0].n) return [];
  const min = Math.min(...scores.map((m) => m[metric]));
  return scores
    .filter((m) => Math.abs(m[metric] - min) < 1e-10)
    .map((m) => m.name);
}
