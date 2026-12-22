export function project(player, category, played) {
  const left = Math.max(0, 17 - played.get(player.latestTeam));
  if (!Number.isInteger(left) || !(player.games > 0)) {
    throw new Error("Missing game counts");
  }
  function estimate(stat) {
    const actual = player[category + "_" + stat];
    const average = actual / player.games;
    return { actual, average, total: Math.round(actual + average * left) };
  }
  return { left, yards: estimate("yards"), tds: estimate("tds") };
}

// Shrink each opponent's rate halfway toward average and limit extreme effects.
export function factor(ratio) {
  return Math.min(1.25, Math.max(0.75, 1 + (ratio - 1) / 2));
}

export function compare(player, category, played, { remaining, defense }) {
  const base = project(player, category, played);
  const games = remaining[player.latestTeam];
  if (games.length !== base.left) throw Error("Incomplete schedule");
  const recent = player.recent || [];
  for (const k of ["yards", "tds"]) {
    const stat = base[k];
    stat.recent = recent.length
      ? recent.reduce((sum, g) => sum + g[category + "_" + k], 0) /
        recent.length
      : stat.average;
    stat.blend = (stat.average + stat.recent) / 2;
  }
  const schedule = games.map((game) => {
    const opponent = defense[game.opponent];
    function forecast(k) {
      const rate = opponent[category + "_" + k];
      return {
        ...rate,
        value: base[k].average * factor(rate.ratio),
        trend: base[k].blend * factor(rate.ratio),
      };
    }
    return { ...game, yards: forecast("yards"), tds: forecast("tds") };
  });
  for (const k of ["yards", "tds"]) {
    base[k].trend = Math.round(
      base[k].actual + schedule.reduce((sum, g) => sum + g[k].trend, 0),
    );
    base[k].adjusted = Math.round(
      base[k].actual + schedule.reduce((sum, g) => sum + g[k].value, 0),
    );
  }
  return { ...player, ...base, schedule };
}
