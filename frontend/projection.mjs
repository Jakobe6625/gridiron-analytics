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
