import React, { useState, useEffect } from "react";
import { filters, summarize, view } from "./windTrial.mjs";
import "./windTrial.css";

const stamp = (s) =>
  new Date(s).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }) + " ET";
const fmt = (x) => x.toFixed(2);

function Board({ data }) {
  const [group, set] = useState("all");
  const report = summarize(data.results, group);
  return (
    <details className="windBoard">
      <summary>
        V4 scorecard · {data.results.length} graded QB performances
      </summary>
      <div className="row">
        <select
          aria-label="V4 comparison group"
          value={group}
          onChange={(e) => set(e.target.value)}
        >
          {Object.entries(filters).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <small>
          {report.n} QB performances · {report.games} games
        </small>
      </div>
      {report.n ? (
        <table aria-label="V4 prospective accuracy">
          <thead>
            <tr>
              <th>Model</th>
              <th>MAE</th>
              <th>RMSE</th>
              <th>Bias</th>
              <th>Over</th>
            </tr>
          </thead>
          <tbody>
            {report.stats.map((s) => (
              <tr key={s.name}>
                <th scope="row">{s.name}</th>
                <td>{fmt(s.mae)}</td>
                <td>{fmt(s.rmse)}</td>
                <td>{fmt(s.bias)}</td>
                <td>{s.over}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p role="status">No qualifying final results in this group yet.</p>
      )}
      <small>
        Same QB games for all four models, with at least one pass attempt. Lower
        MAE and RMSE mean smaller errors in yards. Positive bias means forecasts
        ran high. Over counts overestimates.
      </small>
      <small>
        Wind groups use observed outdoor wind for grading only. Predictions use
        pregame forecasts. The first snapshot in the last 24 hours before
        kickoff is frozen. Previews never count.
      </small>
    </details>
  );
}

function Breakdown({ item, model, results }) {
  const { snap, locked, fallback } = item;
  const f = snap.forecast;
  const age = f
    ? (Date.parse(snap.saved) - Date.parse(f.fetched)) / 3600000
    : null;
  const final = results.length > 0;
  const reason = fallback ? "Preview expired or roof changed" : snap.reason;
  return (
    <>
      <div className="windInfo">
        <span>
          <small>Forecast wind</small>
          <b>{f?.wind != null ? f.wind + " mph" : "Unavailable"}</b>
        </span>
        <span>
          <small>Age at snapshot</small>
          <b>{age == null ? "—" : age.toFixed(1) + " h"}</b>
        </span>
        <span>
          <small>Calibration</small>
          <b>{model.games} games</b>
        </span>
      </div>
      <small>
        {reason} ·{" "}
        {!fallback && snap.weight > 0
          ? (100 * snap.weight).toFixed(1) +
            "% of the calibrated reduction before the cap"
          : "V4 equals Trend"}
      </small>
      <table aria-label="Experimental quarterback passing yards">
        <thead>
          <tr>
            <th>QB</th>
            <th>Avg</th>
            <th>Matchup</th>
            <th>Trend</th>
            <th>Wind Δ</th>
            <th>V4</th>
            {final && <th>Actual</th>}
          </tr>
        </thead>
        <tbody>
          {snap.players.map((p) => {
            const [a, m, t, v] = p.yards;
            const value = fallback ? t : v;
            const actual = results.find((r) => r.id === p.id);
            return (
              <tr key={p.id}>
                <th scope="row">
                  {p.name}
                  <small>{p.team}</small>
                </th>
                <td data-label="Avg">{fmt(a)}</td>
                <td data-label="Matchup">{fmt(m)}</td>
                <td data-label="Trend">{fmt(t)}</td>
                <td data-label="Wind">
                  {fmt(Number(fmt(value)) - Number(fmt(t)))}
                </td>
                <td data-label="V4">
                  <b>{fmt(value)}</b>
                </td>
                {final && <td data-label="Actual">{actual?.actual ?? "—"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <small>
        {locked ? "Frozen" : "Preview"} · {stamp(snap.saved)} · Weekly baselines
        saved {stamp(snap.baseline)}. Assumes participation. Includes backups.
        Displayed changes use rounded yards. Scores use full precision.
      </small>
      <details>
        <summary>How the adjustment works</summary>
        <small>
          In {model.appearances} QB performances across {model.games} games with
          winds of at least 15 mph in 2024–25, Trend averaged {fmt(model.bias)}{" "}
          yards above actual, weighting games equally. We shrink that to{" "}
          {fmt(model.penalty)} yards before applying forecast weights.
        </small>
        <small>
          The reduction rises from zero at 10 mph to full strength at 20 mph.
          Older forecasts and longer leads reduce it. The cap is 10% of Trend.
          Missing, stale, covered or unconfirmed conditions keep Trend
          unchanged. These experimental weights are unvalidated.
        </small>
        {f && (
          <small>
            Open-Meteo forecast retrieved {stamp(f.fetched)} · Kickoff{" "}
            {stamp(snap.kickoff)}
          </small>
        )}
      </details>
    </>
  );
}

export default function WindTrial({ game, data, error }) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  if (!data)
    return (
      <section role="status">
        {error
          ? "V4 data unavailable."
          : "Loading experimental QB projections…"}
      </section>
    );
  const item = view(data, game, now);
  const results = item?.locked
    ? data.results.filter((r) => data.locks[r.fixture] === item.snap)
    : [];
  return (
    <section className="windTrial">
      <div className="row">
        <h3>V4 Wind · QB passing yards</h3>
        <strong>Experimental</strong>
      </div>
      {item ? (
        <Breakdown item={item} model={data.model} results={results} />
      ) : (
        <p>
          {game.scores
            ? "No pregame V4 snapshot for this fixture."
            : "Waiting for confirmed kickoff and weekly QB baselines. Previews start within seven days of kickoff."}
        </p>
      )}
      <Board data={data} />
    </section>
  );
}
