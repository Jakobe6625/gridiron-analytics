import { compare } from "./projection.mjs";
import { forecastDefense } from "./defenseForecast.mjs";

export const metrics = {
  pass: "Net pass yards / game",
  rush: "Rush yards / game",
  yards: "Total yards / game",
  epa: "EPA / play",
  success: "Success rate",
};

// Show the opponent's production allowed so each pair shares one scale.
// Ranks for a defense run in the opposite direction.
export function scouting(rows, week) {
  const prior = rows.filter((g) => g.week < week);
  function side(key) {
    const teams = {};
    for (const g of prior) {
      const t = (teams[g[key]] ??= {
        games: 0,
        pass: 0,
        rush: 0,
        epa: 0,
        wins: 0,
        snaps: 0,
      });
      t.games++;
      for (const k of ["pass", "rush", "epa", "wins", "snaps"]) t[k] += g[k];
    }
    for (const t of Object.values(teams)) {
      t.pass /= t.games;
      t.rush /= t.games;
      t.yards = t.pass + t.rush;
      t.epa /= t.snaps;
      t.success = (100 * t.wins) / t.snaps;
      t.rank = {};
    }
    for (const t of Object.values(teams)) {
      for (const k in metrics)
        t.rank[k] =
          1 +
          Object.values(teams).filter((o) =>
            key === "team" ? o[k] > t[k] : o[k] < t[k],
          ).length;
    }
    return teams;
  }
  return {
    attack: side("team"),
    allowed: side("opponent_team"),
    count: new Set(prior.map((g) => g.team)).size,
  };
}

export function history(all, year, game) {
  return all
    .filter(
      (g) =>
        g.scores &&
        (g.year < year || (g.year === +year && g.week < game.week)) &&
        ((g.home === game.home && g.away === game.away) ||
          (g.home === game.away && g.away === game.home)),
    )
    .sort((a, b) => b.year - a.year || b.week - a.week);
}
export function record(games, team) {
  let w = 0,
    l = 0,
    t = 0;
  for (const g of games) {
    if (!g.scores || ![g.home, g.away].includes(team)) continue;
    const diff = (g.scores[0] - g.scores[1]) * (team === g.home ? -1 : 1);
    if (diff > 0) w++;
    else if (diff < 0) l++;
    else t++;
  }
  return [w, l, ...(t ? [t] : [])].join("–");
}
export function projections(season, game, people, stat) {
  const { away, home, week } = game;
  if (game.scores || week > 18) return [];
  const played = new Map();
  for (const g of season.teams)
    played.set(g.team, 1 + (played.get(g.team) || 0));
  const last = Math.max(...season.teams.map((g) => g.week));
  if (
    ![away, home].every((team) =>
      season.remaining?.[team]?.some(
        (g) => g.week === week && g.opponent === (team === away ? home : away),
      ),
    )
  )
    throw Error("Schedule mismatch");
  if (typeof stat === "number") {
    return forecastDefense(season, people, stat, last, {
      singleGame: true,
      targetWeek: week,
    })
      .filter((p) => [away, home].includes(p.team))
      .map((p) => ({ ...p, category: "Defense", stat }));
  }
  const result = [];
  for (const p of season.players) {
    const team = p.latestTeam;
    if (![away, home].includes(team)) continue;
    for (const category of ["passing", "rushing", "receiving"]) {
      if (p[category + "_yards"] <= 0 && p[category + "_tds"] <= 0) continue;
      const base = compare(p, category, played, season);
      const next = base.schedule.find((g) => g.week === week);
      result.push({
        name: p.name,
        team,
        games: p.games,
        category,
        average: base[stat].average,
        matchup: next[stat].value,
        trend: next[stat].trend,
        volume: p[category + "_yards"],
      });
    }
  }
  return result;
}

export function validUpdate(games, previous) {
  if (
    !Array.isArray(games) ||
    games.filter((g) => g?.week <= 18).length !== 272
  )
    return false;
  const seen = new Set(),
    finals = new Set();
  const key = (g) => [g.week, g.away, g.home].join("-");
  for (const g of games) {
    if (
      !Number.isInteger(g?.week) ||
      g.week < 1 ||
      g.week > 22 ||
      !g.away ||
      !g.home
    )
      return false;
    for (const team of [g.away, g.home]) {
      const id = g.week + ":" + team;
      if (seen.has(id)) return false;
      seen.add(id);
    }
    if (g.scores) {
      if (
        !Array.isArray(g.scores) ||
        g.scores.length !== 2 ||
        !g.scores.every(Number.isInteger) ||
        !Array.isArray(g.leaders)
      )
        return false;
      finals.add(key(g));
    }
  }
  return previous.every((g) => !g.scores || finals.has(key(g)));
}
