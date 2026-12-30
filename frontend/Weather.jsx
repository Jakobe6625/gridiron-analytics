import React, { useEffect, useState } from "react";
import {
  forecastStatus,
  gameKey,
  weatherLabel,
  outlook,
  playerSplits,
  teamSplits,
  teamStats,
} from "./weather.mjs";
import "./weather.css";
import { ForecastReview, Sensitivity } from "./WeatherReview.jsx";
import WeatherStudy from "./WeatherStudy.jsx";
const remote =
  "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/public/";
export function useFeed(name, archive = false) {
  const [state, set] = useState({});
  useEffect(() => {
    if (!name) return;
    let active = true;
    const stop = new AbortController();
    async function read(url) {
      const response = await fetch(url + name, {
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(9000)]),
        cache: "no-cache",
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data))
        throw Error();
      if (
        name === "weather/v4.json" &&
        (data.version !== "wind-1" ||
          !data.model ||
          !data.preview ||
          !data.locks ||
          !Array.isArray(data.results) ||
          !Number.isFinite(Date.parse(data.generated)))
      )
        throw Error();
      if (
        name === "weather/review.json" &&
        (!data.current ||
          !data.paired ||
          !Array.isArray(data.results) ||
          !Array.isArray(data.matches))
      )
        throw Error();
      if (archive && (!data[2015]?.games || !data[2025]?.players))
        throw Error();
      if (
        name === "weather-history.json" &&
        !Array.from({ length: 12 }, (_, i) => 2015 + i).every(
          (y) =>
            Array.isArray(data[y]) &&
            data[y].length &&
            data[y].every(
              (g) =>
                g.year === y && Array.isArray(g.stats) && g.stats.length === 2,
            ),
        )
      )
        throw Error();
      if (
        name === "weather-study.json" &&
        (!Array.isArray(data.results) ||
          !data.results.length ||
          !Array.isArray(data.coverage))
      )
        throw Error();
      return data;
    }
    async function load() {
      let local;
      try {
        local = await read("./");
        if (active) set((prev) => (prev.data ? prev : { data: local }));
      } catch {}
      try {
        if (archive && local) return;
        const next = await read(remote);
        if (
          local &&
          name === "weather/v4.json" &&
          Date.parse(next.generated) < Date.parse(local.generated)
        )
          return;
        if (
          local &&
          name === "weather/review.json" &&
          next.through < local.through
        )
          return;
        if (
          local &&
          ((name === "weather-history.json" &&
            next["2026"].length < local["2026"].length) ||
            (name === "weather-study.json" &&
              next.coverage.at(-1).finals < local.coverage.at(-1).finals))
        )
          return;
        if (active) set({ data: next });
      } catch {
        if (active && !local) set({ error: true });
      }
    }
    load();
    const timer = setInterval(load, 15 * 60000);
    return () => {
      active = false;
      stop.abort();
      clearInterval(timer);
    };
  }, [name, archive]);
  return state;
}
const fmt = (n, suffix = "", digits = 0) =>
  Number.isFinite(n) ? n.toFixed(digits) + suffix : "—";
const stamp = (t) =>
  new Date(t).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  }) + " ET";
export function Kickoff({ game }) {
  const covered = ["dome", "closed"].includes(game.roof);
  const { data, error } = useFeed(
    !game.scores && !covered ? "kickoff.json" : null,
  );
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const status = forecastStatus(game, data, now);
  if (status === "final") return null;
  if (status !== "ready") {
    const message = {
      covered: "Covered field · Outdoor forecast excluded.",
      started: "Kickoff has passed. Waiting for the official game report.",
      pending: "Waiting for a confirmed kickoff time.",
      stale: "Forecast expired. Waiting for the next weather update.",
      missing: error
        ? "Forecast unavailable."
        : !data
          ? "Checking kickoff conditions…"
          : "No matching forecast yet. Coverage starts within 14 days of kickoff.",
    };
    return (
      <section className="wxNotice" role="status">
        <b>Game weather</b> {message[status]}
      </section>
    );
  }
  const f = data[gameKey(game)];
  const [heading, detail] = outlook(f, game.roof);
  const fields = [
    ["Temperature", fmt(f.temp, "°F")],
    ["Wind", fmt(f.wind, " mph")],
    ["Gusts", fmt(f.gust, " mph")],
    ["Precip. chance", fmt(f.precip, "%")],
  ];
  return (
    <section className="wxNow">
      <div className="row">
        <h3>Kickoff forecast</h3>
        <strong>{weatherLabel(f.code)}</strong>
      </div>
      <dl>
        {fields.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="wxNote">
        <b>{heading}</b> {detail}
      </div>
      <small>
        Hourly forecast near kickoff · Retrieved {stamp(f.fetched)} ·{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>{" "}
        · Rounded ·{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
      </small>
      <details>
        <summary>How weather is flagged</summary>Watch thresholds are wind ≥15
        mph, gusts ≥25 mph, temperature below 32°F, precipitation chance ≥50% or
        a wet or snowy forecast. These are display rules only. Player
        projections are unchanged. Forecasts farther from kickoff can change
        considerably.
      </details>
    </section>
  );
}
const count = (n) => (
  <span className={n && n < 5 ? "wxFew" : ""}>
    {n}
    {n && n < 5 ? "*" : ""}
  </span>
);
function Notes() {
  return (
    <small>
      * Fewer than five games. Groups overlap. Games with uncertain venue or
      roof data are excluded. Outdoor temperature, wind, rain and snow groups
      require recorded conditions. Rain and snow rely on explicit game reports.
      Missing values and rates with no attempts show —. These comparisons do not
      establish cause. Source · nflverse.
    </small>
  );
}
function Pending({ error }) {
  return (
    <p role="status">
      {error ? "Weather history unavailable." : "Loading game conditions…"}
    </p>
  );
}
function Range({ year, only, change, player = false }) {
  return (
    <select
      aria-label="Weather season range"
      value={only}
      onChange={(e) => change(e.target.value)}
    >
      <option value="all">{"2015–" + (player ? 2026 : year)}</option>
      {(player || year > 2024) && (
        <option value="recent">2024–{player ? 2026 : year}</option>
      )}
      {year >= 2015 && <option value="one">{year} only</option>}
    </select>
  );
}
export function TeamWeather({ game }) {
  const { data, error } = useFeed("weather-history.json");
  const [metric, pick] = useState(Object.keys(teamStats)[0]);
  const [only, change] = useState("all");
  const [tab, choose] = useState("Teams");
  const study = useFeed(tab === "League study" ? "weather-study.json" : null);
  const review = useFeed(
    ["Forecast accuracy", "Sensitivity"].includes(tab)
      ? "weather/review.json"
      : null,
  );
  const rows =
    data &&
    teamSplits(
      Object.values(data)
        .flat()
        .filter((g) => only !== "recent" || g.year >= 2024),
      game,
      metric,
      only === "one",
    );
  const pct = metric.endsWith("%");
  return (
    <section className="wxHistory">
      <div
        className="switch wxTabs"
        aria-label="Weather comparison"
        role="group"
      >
        {["Teams", "League study", "Forecast accuracy", "Sensitivity"].map(
          (label) => (
            <button
              key={label}
              aria-pressed={tab === label}
              onClick={() => choose(label)}
            >
              {label}
            </button>
          ),
        )}
      </div>
      {tab === "Forecast accuracy" || tab === "Sensitivity" ? (
        !review.data ? (
          <Pending error={review.error} />
        ) : tab === "Forecast accuracy" ? (
          <ForecastReview review={review.data} />
        ) : (
          <Sensitivity review={review.data} useFeed={useFeed} />
        )
      ) : tab === "League study" ? (
        study.data ? (
          <WeatherStudy study={study.data} />
        ) : (
          <Pending error={study.error} />
        )
      ) : (
        <>
          <div className="row">
            <h3>Team weather splits</h3>
            <div className="wxControls">
              <select
                aria-label="Team weather metric"
                value={metric}
                onChange={(e) => pick(e.target.value)}
              >
                {Object.keys(teamStats).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <Range year={game.year} only={only} change={change} />
            </div>
          </div>
          <small>
            Earlier games only · Regular season and playoffs ·{" "}
            {pct
              ? metric === "Rush share %"
                ? "Carries as a share of carries and pass attempts"
                : "Made field goals per attempt · Attempts in parentheses"
              : "Yards per game"}
          </small>
          {!rows ? (
            <Pending error={error} />
          ) : !rows[0].sides.some((t) => t.n) ? (
            <p>No earlier games with recorded conditions for this range.</p>
          ) : (
            <>
              <table aria-label="Team performance by weather">
                <thead>
                  <tr>
                    <th>Conditions</th>
                    <th>GP</th>
                    <th>{game.away}</th>
                    <th>GP</th>
                    <th>{game.home}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      {r.sides.map((s, i) => (
                        <React.Fragment key={i}>
                          <td>{count(s.n)}</td>
                          <td>
                            {fmt(s.value, pct ? "%" : "", 1)}
                            {s.attempts > 0 && " (" + s.attempts + ")"}
                          </td>
                        </React.Fragment>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <Notes />
            </>
          )}
        </>
      )}
    </section>
  );
}
export function PlayerWeather({ seasons, cat, labels, phase, year }) {
  const { data, error } = useFeed("weather-history.json");
  const [only, change] = useState("all");
  const splits =
    data &&
    playerSplits(
      Object.values(data)
        .flat()
        .filter((g) => only !== "recent" || g.year >= 2024),
      seasons,
      cat,
      labels,
      only === "one" ? year : null,
    );
  return (
    <section className="wxHistory">
      <div className="row">
        <h3>Player weather splits</h3>
        <Range player year={year} only={only} change={change} />
      </div>
      <small>
        {cat} · {phase === "REG" ? "Regular season" : "Playoffs"} · Per recorded
        game · Percentages use total attempts
      </small>
      {!splits ? (
        <Pending error={error} />
      ) : !splits.rows[0].n ? (
        <p>No matching game reports for this player and phase.</p>
      ) : (
        <>
          <table aria-label="Player performance by weather">
            <thead>
              <tr>
                <th>Conditions</th>
                <th>GP</th>
                {splits.columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {splits.rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{count(r.n)}</td>
                  {r.values.map((v, i) => (
                    <td key={i}>{fmt(v, "", cat === "Defense" ? 2 : 1)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <Notes />
        </>
      )}
    </section>
  );
}
