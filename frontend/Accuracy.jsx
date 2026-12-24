import { credits } from "./defense.mjs";
import { useReplay, StatSummary } from "./DefenseResults.jsx";
import React, { useEffect, useState } from "react";
import { models, score } from "./scoring.mjs";

function useResults(year, enabled = true) {
  const [data, load] = useState(null),
    [status, report] = useState("Loading results…");
  const [retry, refresh] = useState(0);
  useEffect(() => {
    if (!enabled) return;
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
        load({ ...json, year });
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
  }, [year, retry, enabled]);
  return { data: data?.year === year ? data : null, status, retry, refresh };
}

export function Scoreboard({ year, category, open }) {
  const { data, status, retry, refresh } = useResults(year);
  const rows = data?.rows.filter((r) => r.cat === category) || [];
  const scores = score(rows, "yards");
  const max = Math.max(...scores.map((m) => m.mae)) || 1;
  return (
    <section className="scoreboard">
      <div className="row">
        <h3>Model accuracy</h3>
        <button className="link" onClick={open}>
          Compare →
        </button>
      </div>
      <small>
        {year} regular season · Single game · {category} yards
      </small>
      {rows.length ? (
        <>
          <div className="row caption">
            <label>Mean absolute error</label>
            <label>Yards</label>
          </div>
          {scores.map((m, i) => (
            <div className="errorBar" key={m.name}>
              {m.name}
              <span className="track">
                <i
                  style={{
                    width: (100 * m.mae) / max + "%",
                    background: "var(--series" + (i + 1) + ")",
                  }}
                />
              </span>
              <b>{m.mae.toFixed(2)}</b>
            </div>
          ))}
          <small>
            {rows.length.toLocaleString("en-US")} player-games · Lower is better
          </small>
        </>
      ) : (
        !status && <p>No results yet.</p>
      )}
      {status && (
        <small role="status">
          {status}{" "}
          {!data && status.includes("unavailable") && (
            <button className="link" onClick={() => refresh(retry + 1)}>
              Retry
            </button>
          )}
        </small>
      )}
    </section>
  );
}

export default function Accuracy({
  year,
  initialCategory,
  seasons,
  defensive,
  setSide,
  initialStat,
}) {
  const [season, setSeason] = useState(false);
  const [combined, setCombined] = useState(null);
  const pooled = defensive && combined === year;
  const offense = useResults(year, !defensive);
  const defense = useReplay(defensive, year, seasons, pooled);
  const { data, status, retry, refresh } = defensive ? defense : offense;
  return (
    <>
      <div className="title row">
        <div>
          <h1>Projection accuracy</h1>
          <div className="meta">
            {pooled ? "All seasons" : year + " NFL"} · Regular season ·{" "}
            {season
              ? "Season totals forecast before Week 10"
              : "Single-game forecasts"}
          </div>
        </div>
        <div className="switch" role="group" aria-label="Unit">
          <button aria-pressed={!defensive} onClick={() => setSide(false)}>
            Offense
          </button>
          <button aria-pressed={defensive} onClick={() => setSide(true)}>
            Defense
          </button>
        </div>
        {defensive && (
          <div className="switch" role="group" aria-label="Backtest seasons">
            <button aria-pressed={!pooled} onClick={() => setCombined(null)}>
              {year}
            </button>
            <button aria-pressed={pooled} onClick={() => setCombined(year)}>
              All seasons
            </button>
          </div>
        )}
        <div className="switch" role="group" aria-label="Forecast horizon">
          <button aria-pressed={!season} onClick={() => setSeason(false)}>
            Single game
          </button>
          <button aria-pressed={season} onClick={() => setSeason(true)}>
            Full season
          </button>
        </div>
        {status && (
          <span role="status">
            {status}{" "}
            {status.includes("unavailable") && (
              <button className="link" onClick={() => refresh(retry + 1)}>
                Retry
              </button>
            )}
          </span>
        )}
      </div>
      {data &&
        (season && !data.complete ? (
          <section>
            <h3>Final totals pending</h3>
            <p>
              Full-season accuracy requires all 272 regular-season results.
              Select a completed season or switch to single games.
            </p>
          </section>
        ) : (
          <Tracker
            initialCategory={
              defensive ? credits[initialStat][0] : initialCategory
            }
            defensive={defensive}
            key={[year, season, defensive, pooled].join("-")}
            data={data}
            season={season}
          />
        ))}
    </>
  );
}
function Tracker({ data, season, initialCategory, defensive }) {
  const rows = season ? data.seasonRows : data.rows;
  const locks = season ? {} : data.locks;
  const [metric, setMetric] = useState("mae");
  const [category, categorySet] = useState(initialCategory),
    [stat, statSet] = useState(defensive ? "values" : "yards"),
    [week, weekSet] = useState("all"),
    [source, sourceSet] = useState("all"),
    [query, search] = useState(""),
    [page, jump] = useState(0);
  const yard = stat === "yards",
    idx = stat === "tds" ? 1 : 0;
  const label = defensive
    ? credits.find(([key]) => key === category)[1]
    : yard
      ? "Yards"
      : "Touchdowns";
  const fmt = (n) => n.toFixed(defensive ? 5 : yard ? 2 : 4);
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
    .sort(
      (a, b) =>
        (defensive ? b.year - a.year : 0) ||
        b.week - a.week ||
        b.actual[idx] - a.actual[idx],
    );
  const scores = score(list, stat);
  const best = Math.min(...scores.map((m) => m[metric]));
  const isBest = (m) => Math.abs(m[metric] - best) < 1e-10;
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
      {defensive && (
        <StatSummary
          rows={rows}
          coverage={data.coverage}
          season={season}
          category={category}
          choose={(key) => {
            categorySet(key);
            weekSet("all");
            search("");
            jump(0);
          }}
        />
      )}
      <section className={defensive ? "accuracy defScores" : "accuracy"}>
        {defensive && <h3 style={{ marginBottom: 12 }}>{label}</h3>}
        <div className="filters">
          {defensive ? (
            <select
              aria-label="Statistic"
              value={category}
              onChange={update(categorySet, true)}
            >
              {credits.map(([k, label]) => (
                <option value={k} key={k}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <>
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
            </>
          )}
          {!season && (
            <>
              {!defensive && (
                <select
                  aria-label="Forecast source"
                  value={source}
                  onChange={update(sourceSet, true)}
                >
                  <option value="all">All results</option>
                  <option value="historical">Historical tests</option>
                  <option value="saved">Saved pregame</option>
                </select>
              )}
              <select aria-label="Week" value={week} onChange={update(weekSet)}>
                <option value="all">All weeks</option>
                {weeks.map((w) => (
                  <option key={w} value={w}>
                    Week {w}
                  </option>
                ))}
              </select>
            </>
          )}
          <input
            type="search"
            aria-label="Filter results by player or team"
            placeholder="Player or team code"
            value={query}
            onChange={update(search)}
          />
        </div>
        <div className="row">
          <h3>
            {metric === "mae"
              ? "Mean absolute error"
              : "Root mean squared error"}
          </h3>
          <div className="switch" role="group" aria-label="Error metric">
            {["mae", "rmse"].map((k) => (
              <button
                key={k}
                aria-pressed={metric === k}
                onClick={() => setMetric(k)}
              >
                {k.toUpperCase()}
              </button>
            ))}
          </div>
          <small>
            {list.length.toLocaleString()}{" "}
            {season ? "player-seasons" : "player-games"} · Lower is better
          </small>
        </div>
        {list.length > 0 ? (
          <>
            <div className="modelScores">
              {scores.map((m, i) => (
                <div key={m.name} className={isBest(m) ? "leading" : ""}>
                  <b>
                    V{i + 1} · {m.name}
                  </b>
                  <div>
                    <strong>{fmt(m[metric])}</strong>{" "}
                    {defensive ? "" : yard ? "yd" : "TD"}
                  </div>
                  <small>
                    {isBest(m)
                      ? "Lowest error"
                      : "+" + fmt(m[metric] - best) + " vs best"}
                  </small>
                  <small>
                    Bias {Number(fmt(m.bias)) > 0 ? "+" : ""}
                    {fmt(Number(fmt(m.bias)) || 0)}
                  </small>
                </div>
              ))}
            </div>
            <div className="errorCharts">
              {["mae", "rmse"].map((key) => {
                const max = Math.max(...scores.map((m) => m[key])) || 1;
                const lowest = Math.min(...scores.map((m) => m[key]));
                return (
                  <figure key={key}>
                    <figcaption>
                      {key.toUpperCase()} · {label}
                    </figcaption>
                    {scores.map((m) => (
                      <div className="errorBar" key={m.name}>
                        <span>{m.name}</span>
                        <span className="track">
                          <i
                            style={{
                              width: (100 * m[key]) / max + "%",
                              background:
                                Math.abs(m[key] - lowest) < 1e-10
                                  ? "var(--series1)"
                                  : "var(--series2)",
                            }}
                          />
                        </span>
                        <b>{fmt(m[key])}</b>
                      </div>
                    ))}
                  </figure>
                );
              })}
            </div>
            <small>
              Shorter is better. Each chart runs from zero to its largest error.
              Rankings use unrounded errors.
            </small>
          </>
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
            MAE averages absolute misses. RMSE squares misses before averaging
            and taking the square root, so large misses matter more. Positive
            bias means overprediction. Each observation counts equally. Small
            differences may be noise.
          </p>
          <p>
            Each model sees the same players with three or more prior recorded
            games and{" "}
            {defensive
              ? "positive prior credits for this stat"
              : "nonzero yards or touchdowns in this category"}
            . Opponent rates use earlier weeks only.
          </p>
          {season ? (
            <p>
              We replay the start of Week 10 using Weeks 1–9, then compare each
              {defensive ? "unrounded" : "rounded"} forecast with the final
              regular-season total across all teams. Players remain eligible
              even if they miss the rest of the season.
            </p>
          ) : (
            <p>
              Historical forecasts use earlier weeks only, starting in Week 4.{" "}
              {defensive
                ? "These replays are not saved pregame picks."
                : "Saved forecasts were frozen before kickoff."}{" "}
              We include recorded zeroes and skip missing records and changes of
              team or opponent. Errors use unrounded game forecasts.
            </p>
          )}
        </details>
      </section>
      {list.length > 0 && (
        <section className="accuracy results">
          <div className="row">
            <h3>Forecasts vs. results</h3>
            <small>
              {defensive
                ? label
                : category + " · " + (yard ? "yards" : "touchdowns")}{" "}
              · Closest highlighted
            </small>
          </div>
          <div className="resultLine headings">
            <span>{season ? "Player / team" : "Player / game"}</span>
            <span>Actual</span>
            {models.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>
          {list.slice(page * size, page * size + size).map((r) => {
            const actual = r.actual[idx];
            const errors = r[stat].map((n) => Math.abs(n - actual));
            return (
              <div
                className="resultLine"
                key={[r.year, r.id, r.week].join("-")}
              >
                <span>
                  <b>{r.name}</b>
                  <small>
                    {defensive && r.year + " · "}
                    {season
                      ? r.team + " · Week 10 forecast"
                      : "W" +
                        r.week +
                        " · " +
                        r.team +
                        " vs " +
                        r.opp +
                        " · " +
                        (locks[r.week] ? "Saved" : "Historical")}
                  </small>
                </span>
                <b>{actual}</b>
                {r[stat].map((n, i) => (
                  <span
                    key={i}
                    className={
                      Math.abs(errors[i] - Math.min(...errors)) < 1e-10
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
