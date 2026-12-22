import fs from "node:fs";
import { models, score } from "./frontend/scoring.mjs";
const years = [2024, 2025, 2026];
const data = years.map((year) =>
  JSON.parse(fs.readFileSync("frontend/public/accuracy/" + year + ".json")),
);
const lines = [];
for (const [key, title] of [
  ["rows", "Single-game forecasts"],
  ["seasonRows", "Final season totals projected before Week 10"],
]) {
  lines.push(
    "### " + title,
    "",
    "| Season | Category | Stat | N | Average | Matchup | Trend | Best MAE | Best RMSE |",
    "|---|---|---|---:|---:|---:|---:|---|---|",
  );
  for (const [i, d] of data.entries()) {
    if (!d[key]?.length) continue;
    for (const cat of ["passing", "rushing", "receiving"]) {
      const rows = d[key].filter((r) => r.cat === cat);
      for (const stat of ["yards", "tds"]) {
        const scores = score(rows, stat);
        const fmt = (n) => n.toFixed(stat === "yards" ? 2 : 4);
        function best(k) {
          const low = Math.min(...scores.map((s) => s[k]));
          return models
            .filter((_, j) => Math.abs(scores[j][k] - low) < 1e-10)
            .join(" + ");
        }
        lines.push(
          "| " +
            [
              years[i],
              cat,
              stat,
              rows.length,
              ...scores.map((s) => fmt(s.mae) + " / " + fmt(s.rmse)),
              best("mae"),
              best("rmse"),
            ].join(" | ") +
            " |",
        );
      }
    }
  }
  lines.push("");
}
console.log(lines.join("\n"));
