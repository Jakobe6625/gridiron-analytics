import React, { useState, useEffect, useMemo } from "react";
import { byStat, winners } from "./defenseAccuracy.mjs";
import "./defenseResults.css";

export function useReplay(enabled, year, seasons, pooled) {
  const [cache, set] = useState({});
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const years = pooled ? Object.keys(seasons) : [year];
  const missing = years.find((y) => cache[y]?.source !== seasons[y].REG);
  const source = seasons[missing]?.REG;
  useEffect(() => {
    if (!enabled || !missing) return;
    fail(false);
    const worker = new Worker(new URL("./replay.worker.mjs", import.meta.url), {
      type: "module",
    });
    worker.onerror = () => fail(true);
    worker.onmessage = ({ data }) => {
      if (data.error) return fail(true);
      set((prev) => ({ ...prev, [missing]: { source, result: data } }));
    };
    const { teams, remaining } = source;
    worker.postMessage({
      year: missing,
      season: { teams, remaining },
      base: new URL("./", document.baseURI).href,
    });
    return () => worker.terminate();
  }, [enabled, missing, source, attempt]);
  const data = useMemo(() => {
    if (!enabled || missing) return null;
    const results = (pooled ? Object.keys(seasons) : [year]).map(
      (y) => cache[y].result,
    );
    return {
      rows: results.flatMap((r) => r.rows),
      seasonRows: results.flatMap((r) => r.seasonRows),
      complete: results.some((r) => r.complete),
      locks: {},
      coverage: results.map(({ year, through, complete }) => ({
        year,
        through,
        complete,
      })),
    };
  }, [enabled, missing, pooled, year, seasons, cache]);
  return {
    data,
    status: data
      ? ""
      : error
        ? "Results unavailable. Please retry."
        : "Replaying " + missing + "…",
    retry: attempt,
    refresh: retry,
  };
}

export function StatSummary({ rows, season, coverage, category, choose }) {
  const groups = useMemo(() => byStat(rows), [rows]);
  return (
    <section className="accuracy statSummary">
      <h3>Lowest error by defensive stat</h3>
      <small>
        {coverage
          .filter((d) => !season || d.complete)
          .map((d) =>
            d.complete ? d.year : d.year + " through Week " + d.through,
          )
          .join(" · ")}{" "}
        · Historical replay · {season ? "Player-seasons" : "Player-games"}
      </small>
      <table aria-label="Best defensive models">
        <thead>
          <tr>
            <th>Statistic</th>
            <th>Sample</th>
            <th>Lowest MAE</th>
            <th>Lowest RMSE</th>
          </tr>
        </thead>
        <tbody>
          {groups.map(({ key, label, n, scores }) => (
            <tr key={key} className={key === category ? "selectedStat" : ""}>
              <td>
                <button
                  className="profileLink"
                  aria-pressed={key === category}
                  onClick={() => choose(key)}
                >
                  {label}
                </button>
              </td>
              <td>{n.toLocaleString("en-US")}</td>
              {["mae", "rmse"].map((k) => (
                <td key={k}>
                  {n ? (
                    <>
                      <b>{winners(scores, k).join(" / ")}</b>
                      <span>
                        {Math.min(...scores.map((s) => s[k])).toFixed(5)}
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        Choose a stat to compare all three models below. This summary includes
        all eligible players and weeks in the selected seasons. Lower is better.
        Small differences may be noise.
      </small>
    </section>
  );
}
