export const models = ["Average", "Matchup", "Trend"];
export function score(rows, metric) {
  const idx = metric === "yards" ? 0 : 1;
  return models.map((name, i) => {
    let total = 0,
      bias = 0;
    for (const r of rows) {
      const diff = r[metric][i] - r.actual[idx];
      total += Math.abs(diff);
      bias += diff;
    }
    return {
      name,
      mae: rows.length ? total / rows.length : null,
      bias: rows.length ? bias / rows.length : null,
    };
  });
}
