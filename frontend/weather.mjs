export const conditions = [
  ["All games", () => true],
  ["Covered", (g) => g.env === "covered"],
  ["Outdoors", (g) => g.env === "outdoor"],
  ["Below 32°F", (g) => Number.isFinite(g.temp) && g.temp < 32],
  ["Wind ≥15 mph", (g) => g.wind >= 15],
  ["Rain", (g) => g.wet === "rain"],
  ["Snow / mix", (g) => g.wet === "snow"],
];
export function gameKey(g) {
  return [g.date, g.time, g.away, g.home, g.venue].join("|");
}

export function forecastStatus(game, feed, now) {
  if (game.scores) return "final";
  if (["dome", "closed"].includes(game.roof)) return "covered";
  if (!game.date || !game.time) return "pending";
  const f = feed?.[gameKey(game)];
  if (!f) return "missing";
  const start = Date.parse(f.kickoff),
    age = now - Date.parse(f.fetched);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(age) ||
    age < -300000 ||
    age > 12 * 3600000
  )
    return "stale";
  if (start <= now) return "started";
  if (!["temp", "wind", "gust", "precip"].some((k) => Number.isFinite(f[k])))
    return "missing";
  return "ready";
}
export function weatherLabel(code) {
  if ([0, 1].includes(code)) return "Clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if ([45, 48].includes(code)) return "Fog";
  if ([56, 57, 66, 67].includes(code)) return "Freezing precipitation";
  if ([51, 53, 55].includes(code)) return "Drizzle";
  if ([61, 63, 65, 80, 81, 82].includes(code)) return "Rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snow";
  if ([95, 96, 99].includes(code)) return "Thunderstorms";
  return "";
}
export function outlook(f, roof) {
  if (!["open", "outdoors"].includes(roof))
    return [
      "Roof unconfirmed",
      "Outside conditions only. Field exposure is unknown.",
    ];
  const notes = [];
  if (f.wind >= 15 || f.gust >= 25)
    notes.push("Watch deep passes and longer kicks in the wind.");
  if (
    f.precip >= 50 ||
    ["Snow", "Rain", "Freezing precipitation", "Drizzle"].includes(
      weatherLabel(f.code),
    )
  )
    notes.push("Watch footing and ball handling if the field gets wet.");
  if (Number.isFinite(f.temp) && f.temp < 32)
    notes.push("Below freezing at kickoff.");
  if (notes.length) return ["Weather watch", notes.join(" ")];
  return [
    "Kickoff outlook",
    [f.wind, f.gust, f.precip, f.temp].every(Number.isFinite)
      ? "No weather watch thresholds reached."
      : "Some forecast variables are unavailable.",
  ];
}
const sum = (rows, i) => rows.reduce((s, r) => s + r[i], 0);
const avg = (rows, i) =>
  rows.length && rows.every((r) => Number.isFinite(r[i]))
    ? sum(rows, i) / rows.length
    : null;
function percent(rows, a, b, combined = false) {
  if (!rows.every((r) => Number.isFinite(r[a]) && Number.isFinite(r[b])))
    return null;
  const num = sum(rows, a),
    den = sum(rows, b) + (combined ? num : 0);
  return den ? (100 * num) / den : null;
}

export const teamStats = {
  "Net passing yards": (r) => avg(r, 0),
  "Rushing yards": (r) => avg(r, 1),
  "Rush share %": (r) => percent(r, 2, 3, true),
  "Field goals %": (r) => percent(r, 4, 5),
  "Net passing allowed": (r) => avg(r, 6),
  "Rushing allowed": (r) => avg(r, 7),
};
export function teamSplits(history, game, metric, onlyYear = false) {
  const prior = history.filter(
    (g) =>
      g.year >= 2024 &&
      (g.year < game.year || (g.year === game.year && g.week < game.week)) &&
      (!onlyYear || g.year === game.year),
  );
  return conditions.map(([label, accept]) => ({
    label,
    sides: [game.away, game.home].map((team) => {
      const rows = prior
        .filter((g) => (g.home === team || g.away === team) && accept(g))
        .map((g) => {
          const i = Number(g.home === team);
          return [...g.stats[i], ...g.stats[1 - i]];
        });
      return {
        n: rows.length,
        value: teamStats[metric](rows),
        attempts: metric === "Field goals %" ? sum(rows, 5) : null,
      };
    }),
  }));
}

export function playerSplits(history, seasons, category, labels, year) {
  const index = new Map();
  for (const g of history) {
    for (const t of [g.home, g.away])
      index.set([g.year, g.week, t].join("-"), g);
  }
  const games = seasons
    .filter((s) => !year || s.year === year)
    .flatMap((s) => s.games)
    .flatMap((log) => {
      const g = index.get([log.year, log.week, log.team].join("-"));
      return g && [g.away, g.home].includes(log.opponent)
        ? [{ g, stats: log.stats }]
        : [];
    });
  const columns =
    category === "Passing"
      ? ["Yds", "TD", "Cmp %", "INT"]
      : category === "Kicking"
        ? ["FG %", "FGA", "XP", "XPA"]
        : labels;
  const rows = conditions.map(([label, accept]) => {
    const records = games.filter(({ g }) => accept(g)).map((r) => r.stats);
    const values = labels.map((_, i) => avg(records, i));
    if (category === "Passing") values.splice(2, 2, percent(records, 2, 3));
    if (category === "Kicking") values[0] = percent(records, 0, 1);
    return { label, n: records.length, values };
  });
  return { columns, rows };
}
