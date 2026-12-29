import React, { useState } from "react";
import "./study.css";

const number = (n) => n.toLocaleString("en-US");
const signed = (n) => (n > 0 ? "+" : "") + n.toFixed(2);
export default function WeatherStudy({ study }) {
  const [metric, pick] = useState("Net pass yards");
  const [period, select] = useState("2015–2026");
  const { coverage, results } = study;
  const metrics = [...new Set(results.map((r) => r.metric))];
  const periods = [...new Set(results.map((r) => r.period))];
  const rows = results.filter(
    (r) => r.period === period && r.metric === metric,
  );
  const extent = Math.max(
    0.01,
    ...rows.flatMap((r) => [Math.abs(r.lower), Math.abs(r.upper)]),
  );
  const x = (n) => 50 + (47 * n) / extent;
  const rate = metric.includes("%");
  const sum = (k) => coverage.reduce((n, g) => n + g[k], 0);
  return (
    <div className="wxStudy">
      <div className="row">
        <h3>League weather study</h3>
        <div className="wxControls">
          <select
            aria-label="League weather statistic"
            value={metric}
            onChange={(e) => pick(e.target.value)}
          >
            {metrics.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label="Study period"
            value={period}
            onChange={(e) => select(e.target.value)}
          >
            {periods.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
      </div>
      <small>
        Outdoor regular-season games · All available weeks in the study period ·{" "}
        {rate
          ? "Differences in percentage points"
          : "Difference per team per game"}
      </small>
      <div className="wxStudyHead" aria-hidden="true">
        <b>Conditions · Games</b>
        <b>Mean</b>
        <b>Difference</b>
        <b>Approx. 95% interval</b>
      </div>
      {rows.map((r) => (
        <div key={r.condition} className="wxContrast">
          <div className="wxNames">
            <strong>
              {r.condition} · {number(r.n)}
            </strong>
            <small>
              vs. {r.control} · {number(r.reference_n)}
            </small>
          </div>
          <div className="wxMeans">
            <b>{r.exposed.toFixed(2)}</b>
            <small>{r.reference.toFixed(2)}</small>
          </div>
          <div className="wxPlot">
            <b>{signed(r.difference)}</b>
            <div className="wxAxis" aria-hidden="true">
              <i
                style={{
                  left: x(r.lower) + "%",
                  width: x(r.upper) - x(r.lower) + "%",
                }}
              />
              <span style={{ left: x(r.difference) + "%" }} />
            </div>
          </div>
          <div className="wxLimits">
            {signed(r.lower)} to {signed(r.upper)}
            <small>
              {r.seasons} seasons{r.n < 30 ? " · Small sample" : ""}
            </small>
          </div>
        </div>
      ))}
      <small>
        The dot shows the difference. The line shows the approximate 95%
        interval. If it crosses zero, the data are consistent with a difference
        in either direction.
      </small>
      <details>
        <summary>How comparisons work</summary>
        <p>
          Both teams count as one game. Each rate uses the combined attempts in
          a game, then averages across games. Games without attempts are
          excluded. Each comparison uses seasons with at least two games in each
          group. The reference mean weights seasons to match the weather group.
        </p>
        <p>
          Rain and snow require explicit reports. Groups can overlap. Intervals
          assume independent games and do not adjust for multiple comparisons,
          opponents, venue or game plans. These are exploratory associations.
          Projections are unchanged.
        </p>
      </details>
      <details>
        <summary>Weather coverage · 2015–2026</summary>
        <p>
          Across {number(sum("finals"))} regular-season and playoff games,{" "}
          {number(sum("outdoor"))} were outdoors, {number(sum("covered"))} were
          covered and {sum("excluded")} had uncertain exposure. Values recovered
          from game reports include {sum("wind_recovered")} wind speeds and{" "}
          {sum("temp_recovered")} temperatures. Disputed readings are excluded
          individually.
        </p>
        <table aria-label="Usable outdoor weather observations">
          <thead>
            <tr>
              <th>Year</th>
              <th>Outdoor</th>
              <th>Wind</th>
              <th>Temp.</th>
            </tr>
          </thead>
          <tbody>
            {coverage.map((g) => (
              <tr key={g.season}>
                <th scope="row">{g.season}</th>
                <td>{g.outdoor}</td>
                <td>{g.wind_usable}</td>
                <td>{g.temp_usable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <small>
        Source · nflverse game reports and weekly stats · 2026 in progress
      </small>
    </div>
  );
}
