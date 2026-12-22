import React, { useEffect, useState } from "react";
import { models, score } from "./scoring.mjs";

export default function Accuracy({ year }) {
  const [data, load] = useState(null),
    [status, report] = useState("Loading results…");
  const [retry, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    const local = "./accuracy/" + year + ".json";
    const remote =
      "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/public/accuracy/" +
      year +
      ".json";
    async function read(url) {
      const res = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw Error();
      const json = await res.json();
      if (!json.rows?.length || !json.locks) throw Error();
      if (live) {
        load(json);
        report(url === local && year === "2026" ? "Using saved results" : "");
      }
    }
    (async () => {
      try {
        await read(year === "2026" ? remote : local);
      } catch {
        try {
          await read(local);
        } catch {
          if (live) report("Results unavailable. Please retry.");
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [year, retry]);
  return (
    <>
      <div className="title row">
        <div>
          <h1>Projection accuracy</h1>
          <div className="meta">
            {year} NFL · Regular season · Single-game forecasts
          </div>
        </div>
        {status && (
          <span role="status">
            {status}{" "}
            {status !== "Loading results…" && (
              <button className="link" onClick={() => refresh(retry + 1)}>
                Retry
              </button>
            )}
          </span>
        )}
      </div>
      {data && <Tracker data={data} />}
    </>
  );
}
function Tracker({ data: { rows, locks } }) {
  const [category, categorySet] = useState("passing"),
    [stat, statSet] = useState("yards"),
    [week, weekSet] = useState("all"),
    [source, sourceSet] = useState("all"),
    [query, search] = useState(""),
    [page, jump] = useState(0);
  const yard = stat === "yards",
    idx = yard ? 0 : 1;
  const fmt = (n) => n.toFixed(yard ? 2 : 3);
  const samples = rows.filter(
    (r) =>
      r.cat === category &&
      (source === "all" || (source === "saved") === !!locks[r.week]),
  );
  const weeks = [...new Set(samples.map((r) => r.week))].sort((a, b) => b - a);
  const list = samples
    .filter(
      (r) =>
        (week === "all" || r.week === +week) &&
        [r.name, r.team]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.week - a.week || b.actual[idx] - a.actual[idx]);
  const scores = score(list, stat);
  const best = Math.min(...scores.map((m) => m.mae));
  const pending = Object.entries(locks).filter(
    ([w]) => !rows.some((r) => r.week === +w),
  );
  const size = 20,
    pages = Math.ceil(list.length / size);
  function update(set, reset = false) {
    return (e) => {
      set(e.target.value);
      jump(0);
      if (reset) weekSet("all");
    };
  }
  return (
    <>
      <section className="accuracy">
        <div className="filters">
          <select
            aria-label="Category"
            value={category}
            onChange={update(categorySet, true)}
          >
            <option value="passing">Passing</option>
            <option value="rushing">Rushing</option>
            <option value="receiving">Receiving</option>
          </select>
          <select
            aria-label="Statistic"
            value={stat}
            onChange={update(statSet)}
          >
            <option value="yards">Yards</option>
            <option value="tds">Touchdowns</option>
          </select>
          <select
            aria-label="Forecast source"
            value={source}
            onChange={update(sourceSet, true)}
          >
            <option value="all">All results</option>
            <option value="historical">Historical tests</option>
            <option value="saved">Saved pregame</option>
          </select>
          <select aria-label="Week" value={week} onChange={update(weekSet)}>
            <option value="all">All weeks</option>
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week {w}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Filter results by player or team"
            placeholder="Player or team code"
            value={query}
            onChange={update(search)}
          />
        </div>
        <div className="row">
          <h3>Average absolute error</h3>
          <small>
            {list.length.toLocaleString()} player-games · Lower is better
          </small>
        </div>
        {list.length > 0 ? (
          <div className="modelScores">
            {scores.map((m, i) => (
              <div
                key={m.name}
                className={fmt(m.mae) === fmt(best) ? "leading" : ""}
              >
                <b>
                  V{i + 1} · {m.name}
                </b>
                <div>
                  <strong>{fmt(m.mae)}</strong> {yard ? "yd" : "TD"}
                </div>
                <small>
                  {fmt(m.mae) === fmt(best)
                    ? "Lowest error"
                    : "+" + fmt(m.mae - best) + " vs best"}
                </small>
                <small>
                  Bias {Number(fmt(m.bias)) > 0 ? "+" : ""}
                  {fmt(Number(fmt(m.bias)) || 0)}
                </small>
              </div>
            ))}
          </div>
        ) : (
          <p role="status">
            {source === "saved" && !samples.length
              ? "No saved forecasts have results yet."
              : "No results for these filters."}
          </p>
        )}
        {pending.map(([w, item]) => (
          <p className="pending" key={w}>
            Week {w} · {item.predictions.length} forecasts saved across all
            categories on {new Date(item.saved).toLocaleDateString()}. Awaiting
            results.
          </p>
        ))}
        <details>
          <summary>How accuracy is measured</summary>
          <p>
            For each player and game we compare the actual{" "}
            {yard ? "yards" : "touchdowns"} with each model’s forecast. The
            score is the mean absolute error across the same games. Bias is the
            signed average error. A positive bias means overprediction. Scores
            use unrounded estimates, with ties shown at display precision.
          </p>
          <p>
            Historical tests replay the season from Week 4 using only earlier
            weeks for player averages, recent form and defensive rates. Saved
            pregame forecasts are frozen before the week begins and scored as
            results arrive. Revised box scores may change historical tests.
          </p>
          <p>
            Players need three prior recorded games and nonzero prior yards or
            touchdowns in this category. We count recorded zeroes but skip
            missing player records and team or opponent changes. Each
            player-game counts equally. Small samples and small differences are
            inconclusive.
          </p>
        </details>
      </section>
      {list.length > 0 && (
        <section className="accuracy results">
          <div className="row">
            <h3>Forecasts vs. results</h3>
            <small>
              {category} · {yard ? "yards" : "touchdowns"} · Closest highlighted
            </small>
          </div>
          <div className="resultLine headings">
            <span>Player / game</span>
            <span>Actual</span>
            {models.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>
          {list.slice(page * size, page * size + size).map((r) => {
            const actual = r.actual[idx];
            const errors = r[stat].map((n) => Math.abs(n - actual));
            return (
              <div className="resultLine" key={r.id + "-" + r.week}>
                <span>
                  <b>{r.name}</b>
                  <small>
                    W{r.week} · {r.team} vs {r.opp} ·{" "}
                    {locks[r.week] ? "Saved" : "Historical"}
                  </small>
                </span>
                <b>{actual}</b>
                {r[stat].map((n, i) => (
                  <span
                    key={i}
                    className={
                      fmt(errors[i]) === fmt(Math.min(...errors))
                        ? "accent"
                        : ""
                    }
                  >
                    {n.toFixed(yard ? 1 : 2)}
                  </span>
                ))}
              </div>
            );
          })}
          {pages > 1 && (
            <div className="row pager">
              <button disabled={!page} onClick={() => jump(page - 1)}>
                ← Previous
              </button>
              <small>
                Page {page + 1} of {pages}
              </small>
              <button
                disabled={page + 1 >= pages}
                onClick={() => jump(page + 1)}
              >
                Next →
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
