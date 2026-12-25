import { factor } from "./projection.mjs";
import { validLog } from "./defense.mjs";

// A completed game's pairing is known in advance. Never read its result beyond the cutoff.
export function forecastDefense(
  season,
  people,
  stat,
  week,
  { singleGame = false, targetWeek = week + 1 } = {},
) {
  const totals = new Map(),
    schedule = new Map(),
    opponents = new Map(),
    entries = [];
  let league = 0,
    played = 0;
  for (const { team, opponent_team, week: w } of season.teams) {
    if (!schedule.has(team)) schedule.set(team, []);
    if (w > week) schedule.get(team).push({ week: w, opponent: opponent_team });
    else {
      const key = w + ":" + team;
      if (opponents.has(key)) throw Error("Duplicate matchup");
      opponents.set(key, opponent_team);
      const rate = totals.get(opponent_team) ?? { games: 0, sum: 0 };
      rate.games++;
      played++;
      totals.set(opponent_team, rate);
    }
  }
  const covered = new Set();
  for (const [id, { name, logs }] of Object.entries(people)) {
    const past = logs.filter((g) => g[0] <= week).sort((a, b) => a[0] - b[0]);
    if (!past.length) continue;
    let actual = 0;
    for (const g of past) {
      const key = g[0] + ":" + g[1];
      if (!validLog(g) || !opponents.has(key))
        throw Error("Incomplete defensive credits");
      covered.add(key);
      const value = g[3 + stat];
      actual += value;
      league += value;
      totals.get(opponents.get(key)).sum += value;
    }
    if (!actual) continue;
    const [, team, pos] = past.at(-1);
    const recent = past.slice(-3);
    const pace = actual / past.length;
    const blend =
      (pace + recent.reduce((a, g) => a + g[3 + stat], 0) / recent.length) / 2;
    entries.push({
      id,
      name,
      team,
      pos,
      games: past.length,
      actual,
      pace,
      blend,
    });
  }
  if (covered.size !== played) throw Error("Missing games");
  for (const [team, list] of schedule) {
    list.push(...(season.remaining?.[team] ?? []));
    if (
      list.length + (totals.get(team)?.games ?? 0) !== 17 ||
      new Set(list.map((g) => g.week)).size !== list.length ||
      // The first final advances the league week while other teams still play later.
      list.some((g) =>
        g.week < week ||
        !totals.has(g.opponent) ||
        (g.week === week &&
          (opponents.has(week + ":" + team) ||
            opponents.has(week + ":" + g.opponent) ||
            !season.remaining?.[g.opponent]?.some(
              (other) => other.week === week && other.opponent === team,
            )))
      )
    )
      throw Error("Incomplete schedule");
  }
  // Both horizons use the same opponent adjustment and pre-cutoff rates.
  function adjustment(opponent) {
    const allowed = totals.get(opponent);
    return factor(allowed.sum / allowed.games / (league / played));
  }
  if (singleGame) {
    const fixtures = new Map();
    for (const [team, games] of schedule) {
      const next = games.find((g) => g.week === targetWeek);
      if (next) fixtures.set(team, next.opponent);
    }
    return entries
      .filter((p) => fixtures.has(p.team))
      .map((p) => {
        const opp = fixtures.get(p.team);
        const weight = adjustment(opp);
        return {
          ...p,
          opp,
          average: p.pace,
          matchup: p.pace * weight,
          trend: p.blend * weight,
        };
      });
  }
  return entries.map((p) => {
    const games = schedule.get(p.team);
    const weight = games.reduce((s, g) => s + adjustment(g.opponent), 0);
    return {
      ...p,
      remaining: games.length,
      average: p.actual + p.pace * games.length,
      matchup: p.actual + p.pace * weight,
      trend: p.actual + p.blend * weight,
    };
  });
}

export function mergeRankings(payload, local) {
  if (payload?.total !== local.length || payload.items?.length !== local.length)
    throw Error("Incomplete league");
  const byTeam = new Map(local.map((r) => [r.team, r]));
  return payload.items.map((row) => {
    const current = byTeam.get(row.team);
    if (
      !current ||
      row.games !== current.games.length ||
      row.snaps !== current.snaps ||
      !Number.isInteger(row.rank) ||
      row.rank < 1 ||
      row.rank > local.length
    )
      throw Error("Different game coverage");
    byTeam.delete(row.team);
    const result = { ...current, rank: row.rank };
    for (const k of [
      "yards",
      "pass",
      "rush",
      "epa",
      "success",
      "sacks",
      "picks",
    ]) {
      const value = row[k === "pass" ? "pass_yards" : k];
      if (!Number.isFinite(value) || Math.abs(current[k] - value) > 0.00001)
        throw Error("Inconsistent defense data");
      result[k] = value;
    }
    return result;
  });
}
