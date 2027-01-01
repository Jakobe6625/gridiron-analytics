import { gameKey } from "./weather.mjs";

export const models = ["Average", "Matchup", "Trend", "V4 Wind"];
export const filters = {
  all: "All matched games",
  adjusted: "V4 changed Trend",
  high: "Outdoor · ≥15 mph",
  normal: "Outdoor · under 15 mph",
};
export function summarize(results, group) {
  const rows = results.filter((r) => {
    if (group === "adjusted") return r.yards[2] !== r.yards[3];
    if (group === "all") return true;
    return (
      Number.isFinite(r.wind) && (group === "high" ? r.wind >= 15 : r.wind < 15)
    );
  });
  const mean = (f) => rows.reduce((sum, r) => sum + f(r), 0) / rows.length;
  return {
    n: rows.length,
    games: new Set(rows.map((r) => r.fixture)).size,
    stats: rows.length
      ? models.map((name, i) => {
          const error = (r) => r.yards[i] - r.actual;
          return {
            name,
            mae: mean((r) => Math.abs(error(r))),
            rmse: Math.sqrt(mean((r) => error(r) ** 2)),
            bias: mean(error),
            over: rows.filter((r) => error(r) > 0).length,
          };
        })
      : [],
  };
}

export function view(data, game, now) {
  const key = gameKey(game);
  const locked = data.locks[key];
  const snap = locked || data.preview[key];
  if (!snap || game.week !== snap.week || Date.parse(snap.saved) > now)
    return null;
  if (!locked && (game.scores || Date.parse(snap.kickoff) <= now)) return null;
  const fallback =
    !locked &&
    snap.weight > 0 &&
    (game.roof !== snap.roof ||
      now - Date.parse(snap.forecast.fetched) >= 12 * 3600000);
  return { snap, locked: !!locked, fallback };
}
