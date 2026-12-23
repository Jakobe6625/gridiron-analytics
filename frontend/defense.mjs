export const credits = [
  ["Solo", "Solo tackles"],
  ["Sacks", "Sacks"],
  ["INT", "Interceptions"],
  ["PD", "Passes defended"],
  ["FF", "Forced fumbles"],
  ["TFL", "Tackles for loss"],
  ["Hits", "QB hits"],
  ["Ast", "Tackle assists"],
];
export const measures = {
  epa: "Defensive EPA / play",
  success: "Defensive success rate",
  yards: "Yards allowed / game",
  pass: "Net pass allowed / game",
  rush: "Rush allowed / game",
  sacks: "Sacks / game",
  picks: "Interceptions / game",
};
export const lower = (key) => ["yards", "pass", "rush"].includes(key);
export const format = (v, k) =>
  k === "success" ? v.toFixed(1) + "%" : v.toFixed(k === "epa" ? 3 : 2);
export const unique = (items) => [...new Set(items)].sort();
const sum = (rows, key) => rows.reduce((n, g) => n + g[key], 0);

export function rank(rows, value, ascending = false) {
  const sorted = [...rows].sort(
    (a, b) =>
      (ascending ? 1 : -1) * (value(a) - value(b)) ||
      a.name.localeCompare(b.name),
  );
  let rank = 0;
  return sorted.map((r, i) => {
    if (!i || value(r) !== value(sorted[i - 1])) rank = i + 1;
    return { ...r, rank };
  });
}

export function validLog(row) {
  return (
    Array.isArray(row) &&
    row.length === credits.length + 3 &&
    Number.isInteger(row[0]) &&
    !!row[1] &&
    row.slice(3).every((v) => Number.isFinite(v) && v >= 0)
  );
}

// Opponent game lines already contain sack-adjusted yards and eligible play totals.
export function defensiveGames(teams, people) {
  const byTeam = new Map();
  for (const { logs } of Object.values(people)) {
    for (const rowData of logs) {
      const [week, team, , ...stats] = rowData;
      if (!validLog(rowData)) throw Error("Incomplete defensive credits");
      const key = week + team;
      const row = byTeam.get(key) || { sacks: 0, picks: 0 };
      row.sacks += stats[1];
      row.picks += stats[2];
      byTeam.set(key, row);
    }
  }
  if (byTeam.size !== teams.length) throw Error("Coverage mismatch");
  return teams.map(
    ({ team, opponent_team, week, pass, rush, epa, snaps, wins }) => {
      const events = byTeam.get(week + opponent_team);
      if (
        !events ||
        ![pass, rush, epa, snaps, wins].every(Number.isFinite) ||
        snaps <= 0 ||
        wins < 0 ||
        wins > snaps
      )
        throw Error("Missing opponent data");
      return {
        week,
        team: opponent_team,
        opponent_team: team,
        pass,
        rush,
        yards: pass + rush,
        epa: -epa / snaps,
        success: (100 * (snaps - wins)) / snaps,
        points: -epa,
        stops: snaps - wins,
        snaps,
        ...events,
      };
    },
  );
}
export function defenses(games, metric) {
  const groups = new Map();
  for (const g of games) {
    if (!groups.has(g.team)) groups.set(g.team, []);
    groups.get(g.team).push(g);
  }
  const rows = Array.from(groups, ([team, rows]) => {
    const snaps = sum(rows, "snaps");
    const result = {
      team,
      name: team,
      games: rows,
      snaps,
      epa: sum(rows, "points") / snaps,
      success: (100 * sum(rows, "stops")) / snaps,
    };
    for (const key of ["yards", "pass", "rush", "sacks", "picks"])
      result[key] = sum(rows, key) / rows.length;
    return result;
  });
  return rank(rows, (r) => r[metric], lower(metric));
}

export function defenders(people, { week, club, position } = {}) {
  const rows = [];
  for (const [id, { name, logs }] of Object.entries(people)) {
    const games = logs.filter(
      ([w, t, p]) =>
        (!week || +week === w) &&
        (!club || t === club) &&
        (!position || p === position),
    );
    if (!games.length) continue;
    const stats = credits.map((_, i) => sum(games, i + 3));
    if (!stats.some(Boolean)) continue;
    rows.push({
      id,
      name,
      stats,
      gp: games.length,
      team: unique(games.map((g) => g[1])).join("/"),
      latest: games.at(-1)[1],
      pos: unique(games.map((g) => g[2] || "—")).join("/"),
    });
  }
  return rows;
}
