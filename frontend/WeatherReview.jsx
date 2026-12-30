import React, { useMemo, useState } from "react";
import { compare, metrics } from "./weatherReview.mjs";
import "./review.css";

const signed = (x) => (x > 0 ? "+" : "") + x.toFixed(2);
const count = (x) => x.toLocaleString("en-US");
const ahead = (h) => (h === 168 ? "7 days" : h + "h");
const fields = {
  wind: "Wind · mph",
  temp: "Temperature · °F",
  precip: "Precipitation",
};
function Select({ name, value, set, options }) {
  return (
    <label>
      {name}
      <select
        aria-label={name}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {Object.entries(options).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ForecastReview({ review }) {
  const [field, pick] = useState("wind"),
    [paired, pair] = useState(false);
  const wet = field === "precip";
  const rows = review.results
    .filter((r) => !paired || r.hours <= 24)
    .map((r, i) => ({
      hours: r.hours,
      ...(paired ? review.paired[field][i] : r[field]),
    }));
  const matches = review.matches.filter(
    (r) =>
      !r[field].includes(null) &&
      (!paired ||
        (r.hours <= 24 &&
          [24, 6, 1].every((h) =>
            review.matches.some(
              (x) =>
                x.game === r.game && x.hours === h && !x[field].includes(null),
            ),
          ))),
  );
  const max = Math.max(0.01, ...rows.map((r) => (wet ? r.brier : r.mae) || 0));
  return (
    <div className="wxReview">
      <div className="row">
        <h3>Kickoff forecast accuracy</h3>
        <div className="wxFilters">
          <Select name="Forecast" value={field} set={pick} options={fields} />
          <Select
            name="Sample"
            value={paired ? "paired" : "all"}
            set={(s) => pair(s === "paired")}
            options={{
              all: "All eligible games",
              paired: "Same games · final 24h",
            }}
          />
        </div>
      </div>
      <small>
        2026 · Through Week {review.through} · Completed outdoor games ·
        Open-Meteo vs. nflverse
      </small>
      <table aria-label="Forecast errors by lead time">
        <thead>
          <tr>
            <th>Cutoff</th>
            <th>Games</th>
            {(wet
              ? ["Brier", "Correct", "Wet games"]
              : ["MAE", "RMSE", "Bias"]
            ).map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.hours}>
              <th scope="row">{ahead(r.hours)}</th>
              <td>{r.n}</td>
              {!r.n ? (
                <td colSpan="3">No matched observations</td>
              ) : (
                <>
                  <td>
                    <span
                      className="wxMeter"
                      style={{
                        "--bar": (100 * (wet ? r.brier : r.mae)) / max + "%",
                      }}
                    >
                      {wet ? r.brier.toFixed(3) : r.mae.toFixed(2)}
                    </span>
                  </td>
                  <td>{wet ? r.correct + " / " + r.n : r.rmse.toFixed(2)}</td>
                  <td>{wet ? r.wet : signed(r.bias)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        {wet
          ? "Lower Brier scores mean better probability estimates (0–1). Correct counts forecasts of at least 50% for wet reports or below 50% for clear reports. Game descriptions only approximate hourly precipitation."
          : "Lower mean absolute error (MAE) and root mean square error (RMSE) are better. RMSE emphasizes larger errors. Positive bias means forecasts ran high."}
      </small>
      <p className="wxNote">
        Latest snapshot available by each cutoff, up to six hours older.{" "}
        {paired
          ? "Each game has observations at all three cutoffs."
          : "Samples vary by cutoff. Select the same games for a direct comparison."}{" "}
        {rows.some((r) => r.n < 10) && "Small samples limit comparisons."}
      </p>
      <details>
        <summary>Game observations · {matches.length} pairs</summary>
        {matches.length ? (
          <table aria-label="Forecast and observation pairs">
            <thead>
              <tr>
                <th>Game</th>
                <th>Cutoff</th>
                <th>Actual lead</th>
                <th>Forecast</th>
                <th>Report</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((r) => (
                <tr key={r.game + r.hours}>
                  <th scope="row">{r.game.slice(5).replaceAll("_", " ")}</th>
                  <td>{ahead(r.hours)}</td>
                  <td>{r.lead}h</td>
                  <td>
                    {r[field][0]}
                    {wet ? "%" : ""}
                  </td>
                  <td>{wet ? (r[field][1] ? "Wet" : "Clear") : r[field][1]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No qualifying games yet.</p>
        )}
      </details>
    </div>
  );
}

export function Sensitivity({ review, useFeed }) {
  const [role, set] = useState("QB");
  return <Position key={role} {...{ review, useFeed, role, set }} />;
}

function Position({ review, useFeed, role, set }) {
  const { data, error } = useFeed("weather/" + role + ".json", true);
  const [metric, pick] = useState("0"),
    [year, period] = useState("all"),
    [team, club] = useState(""),
    [player, choose] = useState("");
  const seasons = useMemo(
    () =>
      Object.fromEntries(
        Object.entries({ ...data, 2026: review.current[role] }).filter(
          ([y]) =>
            year === "all" ||
            (year === "recent" ? +y >= 2024 : "y" + y === year),
        ),
      ),
    [data, review, role, year],
  );
  const { teams, people } = useMemo(() => {
    const teams = new Set(),
      people = new Map();
    for (const season of Object.values(seasons))
      for (const [, logs] of Object.values(season.games))
        for (const [id, t] of logs) {
          teams.add(t);
          if (!team || team === t) people.set(id, season.players[id]);
        }
    return {
      teams: [...teams].sort(),
      people: [...people].sort((a, b) => a[1].localeCompare(b[1])),
    };
  }, [seasons, team]);
  const stat = metrics[role][metric],
    rate = stat.length === 3;
  const results = useMemo(
    () =>
      review.contrasts.map((_, i) => compare(seasons, stat, i, team, player)),
    [review, seasons, stat, team, player],
  );
  const unit = rate ? "attempts" : "player games";
  const max = Math.max(0.001, ...results.map((r) => Math.abs(r?.diff || 0)));
  return (
    <div className="wxReview">
      <h3>Player & position sensitivity</h3>
      <small>
        Outdoor regular season · Same players within the same season · Through
        2026 Week {review.through}
      </small>
      <div className="wxFilters">
        <Select
          name="Position"
          value={role}
          set={set}
          options={Object.fromEntries(Object.keys(metrics).map((k) => [k, k]))}
        />
        <Select
          name="Statistic"
          value={metric}
          set={pick}
          options={metrics[role].map((x) => x[0])}
        />
        <Select
          name="Period"
          value={year}
          set={(v) => {
            period(v);
            club("");
            choose("");
          }}
          options={{
            all: "2015–2026",
            recent: "2024–2026",
            ...Object.fromEntries(
              Object.keys({ ...data, 2026: 1 }).map((y) => ["y" + y, y]),
            ),
          }}
        />
        <Select
          name="Team"
          value={team}
          set={(v) => {
            club(v);
            choose("");
          }}
          options={{
            "": "All teams",
            ...Object.fromEntries(teams.map((t) => [t, t])),
          }}
        />
        <Select
          name="Player"
          value={player}
          set={choose}
          options={{
            "": "All players",
            ...Object.fromEntries(
              people.map(([id, name], i) => [
                id,
                people[i - 1]?.[1] === name || people[i + 1]?.[1] === name
                  ? name + " · " + id
                  : name,
              ]),
            ),
          }}
        />
      </div>
      {!data ? (
        <p role="status">
          {error ? "Position data unavailable." : "Loading position logs…"}
        </p>
      ) : (
        <>
          <small>
            {rate
              ? "Rates by attempt · Difference in percentage points"
              : "Per recorded player game"}{" "}
            ·{" "}
            {role === "QB"
              ? "At least one pass attempt required."
              : role === "K"
                ? "Blocked kicks count as attempts."
                : "Only recorded appearances count."}{" "}
            The bar shows the difference from the comparison group. Open a row
            for season detail.
          </small>
          {review.contrasts.map(([condition, control], i) => {
            const r = results[i];
            if (!r)
              return (
                <div className="wxEmpty" key={condition}>
                  <b>{condition}</b> vs. {control} · No same-season matches
                </div>
              );
            return (
              <details key={condition} className="wxMatch">
                <summary>
                  <span>
                    {condition}
                    <small>vs. {control}</small>
                  </span>
                  <span>
                    {r.a.toFixed(2)}
                    {rate ? "%" : ""}
                    <small>
                      {r.b.toFixed(2)}
                      {rate ? "%" : ""}
                    </small>
                  </span>
                  <span className="wxPlot">
                    <b>{signed(r.diff)}</b>
                    <span className="wxAxis">
                      <i
                        style={{
                          left: 50 + (Math.min(0, r.diff) * 48) / max + "%",
                          width: (Math.abs(r.diff) * 48) / max + "%",
                        }}
                      />
                    </span>
                  </span>
                  <span>
                    {count(r.players)} {r.players === 1 ? "player" : "players"}
                    <small>
                      {r.games.map(count).join(" / ")} games
                      {Math.min(...r.games) < 5 ? " · small sample" : ""}
                    </small>
                  </span>
                </summary>
                <p className="wxNote">
                  {count(r.n)} vs. {count(r.reference)} {unit} ·{" "}
                  {r.years.length} matched{" "}
                  {r.years.length === 1 ? "season" : "seasons"}
                </p>
                <table aria-label={condition + " season differences"}>
                  <thead>
                    <tr>
                      <th>Season</th>
                      <th>
                        {condition} · {unit}
                      </th>
                      <th>Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.years.map((y) => (
                      <tr key={y.year}>
                        <th>{y.year}</th>
                        <td>{count(y.n)}</td>
                        <td>{signed(y.diff)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            );
          })}
          <small>
            Each player’s comparison average is weighted by their {unit} in the
            listed condition that season. Game counts show distinct games in
            each group. Changes in opponents, playing time and overlapping
            weather may explain differences. Descriptive only.
          </small>
        </>
      )}
    </div>
  );
}
