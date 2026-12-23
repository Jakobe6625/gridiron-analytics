export const groups = {
  Passing: [0, "Yds", "TD", "Cmp", "Att", "INT"],
  Rushing: [5, "Yds", "TD", "Car"],
  Receiving: [8, "Yds", "TD", "Rec", "Tgt"],
  Defense: [12, "Solo", "Sacks", "INT", "PD", "FF"],
  Kicking: [17, "FG", "FGA", "XP", "XPA"],
  Punting: [21, "Yds", "Punts", "In 20"],
  Returns: [24, "KR yd", "KR", "PR yd", "PR"],
};
export const norm = (s) =>
  s
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function directory(history, current) {
  return Object.entries({ ...history, ...current })
    .map(([id, p]) => ({
      ...history[id],
      ...p,
      id,
      first: history[id]?.first ?? p.first,
      search: norm(p.name) + " " + norm(p.team) + " " + norm(id),
    }))
    .sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
}
export function summarizeLogs(logs, category, phase) {
  const [offset, ...labels] = groups[category];
  const rows = logs
    .filter((g) => g[2] === phase)
    .map((g) => ({
      year: g[0],
      week: g[1],
      team: g[3],
      opponent: g[4],
      stats: labels.map((_, i) => g[5 + offset + i] ?? 0),
    }));
  const total = (games) =>
    labels.map((_, i) => games.reduce((s, g) => s + g.stats[i], 0));
  const seasons = [...new Set(rows.map((g) => g.year))]
    .sort((a, b) => b - a)
    .map((year) => {
      const games = rows.filter((g) => g.year === year);
      return {
        year,
        teams: [...new Set(games.map((g) => g.team))].join("/"),
        stats: total(games),
        games: games.reverse(),
      };
    });
  return { seasons, count: rows.length, totals: total(rows), labels };
}
export function bestCategory(p, logs) {
  if (
    [
      "CB",
      "DB",
      "DE",
      "DL",
      "DT",
      "FS",
      "ILB",
      "LB",
      "MLB",
      "NT",
      "OLB",
      "S",
      "SAF",
      "SS",
      "EDGE",
    ].includes(p.pos)
  )
    return "Defense";
  const main = {
    QB: "Passing",
    RB: "Rushing",
    FB: "Rushing",
    WR: "Receiving",
    TE: "Receiving",
    K: "Kicking",
    P: "Punting",
  }[p.pos];
  if (main) return main;
  return Object.keys(groups).sort((a, b) => score(b) - score(a))[0];
  function score(k) {
    const [offset, ...labels] = groups[k];
    return logs.filter((g) => labels.some((_, i) => g[offset + 5 + i])).length;
  }
}
