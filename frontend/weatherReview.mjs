// Values are offsets after the player id and team in weather_review.ROLES.
const receiving = [
  ["Targets", 0],
  ["Receptions", 1],
  ["Receiving yards", 2],
];
export const metrics = {
  QB: [
    ["Passing yards", 0],
    ["Completion %", 1, 2],
    ["Pass attempts", 2],
    ["Interceptions", 3],
  ],
  RB: [
    ["Carries", 0],
    ["Rushing yards", 1],
    ...receiving.map(([k, i]) => [k, i + 2]),
  ],
  WR: receiving,
  TE: receiving,
  K: [
    ["FG under 40 yd %", 0, 1],
    ["FG 40–49 yd %", 2, 3],
    ["FG 50+ yd %", 4, 5],
  ],
  Defense: [
    ["Solo tackles", 0],
    ["Sacks", 1],
    ["Interceptions", 2],
    ["Forced fumbles", 3],
  ],
};

export function compare(seasons, metric, condition, team = "", player = "") {
  const [, num, den] = metric;
  const pairs = new Map();
  for (const [year, season] of Object.entries(seasons)) {
    for (const [game, [flags, logs]] of Object.entries(season.games)) {
      const side = flags[condition];
      if (side == null) continue;
      for (const log of logs) {
        const [id, club] = log;
        if ((team && club !== team) || (player && id !== player)) continue;
        const value = log[2 + num],
          weight = den == null ? 1 : log[2 + den];
        if (!Number.isFinite(value) || !Number.isFinite(weight) || weight <= 0)
          continue;
        const key = year + "/" + id;
        if (!pairs.has(key))
          pairs.set(key, {
            id,
            year,
            arms: [
              { sum: 0, n: 0, games: [] },
              { sum: 0, n: 0, games: [] },
            ],
          });
        const arm = pairs.get(key).arms[side ? 0 : 1];
        arm.sum += value;
        arm.n += weight;
        arm.games.push(game);
      }
    }
  }
  const games = [new Set(), new Set()],
    ids = new Set(),
    annual = new Map();
  let a = 0,
    b = 0,
    n = 0,
    reference = 0;
  for (const { id, year, arms } of pairs.values()) {
    const [x, y] = arms;
    if (!x.n || !y.n) continue;
    ids.add(id);
    arms.forEach((arm, i) => arm.games.forEach((g) => games[i].add(g)));
    const baseline = (x.n * y.sum) / y.n;
    a += x.sum;
    b += baseline;
    n += x.n;
    reference += y.n;
    const yr = annual.get(year) || { a: 0, b: 0, n: 0 };
    yr.a += x.sum;
    yr.b += baseline;
    yr.n += x.n;
    annual.set(year, yr);
  }
  if (!n) return null;
  const scale = den == null ? 1 : 100;
  return {
    a: (a * scale) / n,
    b: (b * scale) / n,
    diff: ((a - b) * scale) / n,
    n,
    reference,
    players: ids.size,
    games: games.map((g) => g.size),
    years: Array.from(annual, ([year, r]) => ({
      year,
      n: r.n,
      diff: ((r.a - r.b) * scale) / r.n,
    })),
  };
}
