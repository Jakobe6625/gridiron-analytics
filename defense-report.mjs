// Run from repository root. No network or credentials needed.
import { readFileSync } from "node:fs";
import { replayDefense, byStat, winners } from "./frontend/defenseAccuracy.mjs";

const read = (file) => JSON.parse(readFileSync(file, "utf8")).REG;
const data = [2024, 2025, 2026].map((year) =>
  replayDefense(
    year,
    read("frontend/seasons/" + year + ".json"),
    read("frontend/public/defense/" + year + ".json"),
  ),
);
const csv = process.argv.includes("--csv");
if (csv)
  console.log(
    "Horizon,Season,Statistic,Sample,Average MAE,Matchup MAE,Trend MAE,Average RMSE,Matchup RMSE,Trend RMSE,Lowest MAE,Lowest RMSE",
  );
for (const horizon of ["rows", "seasonRows"]) {
  const eligible = data.filter((d) => horizon === "rows" || d.complete);
  const title = horizon === "rows" ? "Single game" : "Season total";
  if (!csv)
    console.log(
      "### " +
        title +
        "\n\n| Season | Statistic | N | Average | Matchup | Trend | Lowest MAE | Lowest RMSE |\n|---|---|---:|---:|---:|---:|---|---|",
    );
  for (const d of [
    { year: "Pooled", [horizon]: eligible.flatMap((d) => d[horizon]) },
    ...eligible,
  ]) {
    for (const { label, n, scores } of byStat(d[horizon])) {
      const best = ["mae", "rmse"].map((k) => winners(scores, k).join(" + "));
      const season = d.year === 2026 ? "2026 W" + d.through : d.year;
      if (csv)
        console.log(
          [
            title,
            season,
            label,
            n,
            ...scores.map((m) => m.mae),
            ...scores.map((m) => m.rmse),
            ...best,
          ].join(","),
        );
      else
        console.log(
          "| " +
            [
              season,
              label,
              n,
              ...scores.map((m) =>
                n ? m.mae.toFixed(5) + " / " + m.rmse.toFixed(5) : "—",
              ),
              ...best,
            ].join(" | ") +
            " |",
        );
    }
  }
  if (!csv) console.log();
}
