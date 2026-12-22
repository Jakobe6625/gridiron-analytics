export const models = ["Average", "Matchup", "Trend"];
export function score(rows, metric) {
  const idx = metric === "yards" ? 0 : 1;
  return models.map((name, i) => {
    let total = 0,
      squared = 0,
      bias = 0;
    for (const r of rows) {
      const diff = r[metric][i] - r.actual[idx];
      if (!Number.isFinite(diff)) throw Error("Missing model result");
      total += Math.abs(diff);
      squared += diff * diff;
      bias += diff;
    }
    return {
      name,
      n: rows.length,
      rmse: rows.length ? Math.sqrt(squared / rows.length) : null,
      mae: rows.length ? total / rows.length : null,
      bias: rows.length ? bias / rows.length : null,
    };
  });
}
