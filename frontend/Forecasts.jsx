import React, { useEffect, useState, useMemo } from "react";
import { forecastDefense, mergeRankings } from "./defenseForecast.mjs";
import { credits, rank } from "./defense.mjs";
const origin = import.meta.env.VITE_API_ORIGIN || "";
const models = ["average", "matchup", "trend"];

export function useRankings(year, phase, week, metric, local, enabled) {
  const [state, set] = useState({});
  const params = new URLSearchParams({
    season: year,
    phase,
    metric,
    page_size: 100,
  });
  if (week) params.set("week", week);
  const url = enabled ? origin + "/api/teams/defense?" + params : "";
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(75000)]),
    })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) set({ url, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ url, error: true });
      });
    return () => controller.abort();
  }, [url]);
  if (url !== state.url) return [local, "Checking live rankings…"];
  try {
    return [mergeRankings(state.data, local), "Live rankings · PostgreSQL"];
  } catch {
    return [
      local,
      "Snapshot rankings · Live results unavailable or out of sync",
    ];
  }
}

export function Cutoff({ season, week, change, latest = false }) {
  const max = Math.min(17, Math.max(...season.teams.map((g) => g.week)));
  return (
    <select
      aria-label="Projection cutoff"
      value={week}
      onChange={(e) => change(e.target.value)}
    >
      {latest && <option value="">Latest available</option>}
      {Array.from({ length: max }, (_, i) => (
        <option key={i} value={i + 1}>
          Through week {i + 1}
        </option>
      ))}
    </select>
  );
}
export const defaultWeek = (season) =>
  season.teams.length === 544
    ? 9
    : Math.min(17, Math.max(...season.teams.map((g) => g.week)));
export function Mode({ pace, setPace }) {
  return (
    <div
      className="switch paceToggle"
      role="group"
      aria-label="Player statistics"
    >
      <button aria-pressed={!pace} onClick={() => setPace(false)}>
        Actual
      </button>
      <button aria-pressed={pace} onClick={() => setPace(true)}>
        Projections
      </button>
    </div>
  );
}
function useDefense(season, people, stat, week) {
  return useMemo(() => {
    try {
      return forecastDefense(season, people, stat, +week);
    } catch {
      return null;
    }
  }, [season, people, stat, week]);
}
function Explanation() {
  return (
    <details>
      <summary>How defensive projections work</summary>
      <p>
        Average extends the player's per-game pace over the remaining schedule
        of their last recorded team. Matchup adjusts that pace by half the
        difference between each opponent’s credits conceded per game and the
        league average for this stat, capped at ±25%.
      </p>
      <p>
        Trend equally weights the last three recorded games and season pace
        before adjusting for opponents. All three include recorded zeroes,
        assume the player plays each remaining game and omit injuries and role
        changes. Decimals are expected totals. Defensive models have not been
        backtested.
      </p>
    </details>
  );
}
export function DefenseProfile({ season, people, id, stat, initialWeek }) {
  const [week, change] = useState(initialWeek || defaultWeek(season));
  const rows = useDefense(season, people, stat, week);
  const player = rows?.find((p) => p.id === id);
  return (
    <section>
      <div className="row">
        <h3>Projected {credits[stat][1].toLowerCase()}</h3>
        <Cutoff {...{ season, week, change }} />
      </div>
      {!rows ? (
        <p>Schedule or credits unavailable.</p>
      ) : !player ? (
        <p>
          No positive credits through week {week}. Choose another stat or week.
        </p>
      ) : (
        <>
          <small>
            Through week {week} · {player.actual} recorded · {player.remaining}{" "}
            games left · Projected regular-season totals
          </small>
          <div className="forecastCards">
            {models.map((m, i) => (
              <div
                key={m}
                style={{ "--model": "var(--series" + (i + 1) + ")" }}
              >
                <b>{m[0].toUpperCase() + m.slice(1)}</b>
                <div>{player[m].toFixed(2)}</div>
              </div>
            ))}
          </div>
        </>
      )}
      <Explanation />
    </section>
  );
}
export function DefenseList({
  season,
  people,
  stat,
  week,
  club,
  position,
  ...rest
}) {
  const data = useDefense(season, people, stat, week);
  if (!data)
    return (
      <p role="status">
        Schedule or defensive credits unavailable for this cutoff.
      </p>
    );
  const rows = data.filter(
    (p) => (!club || club === p.team) && (!position || position === p.pos),
  );
  return (
    <>
      <ForecastList
        {...rest}
        rows={rows}
        week={week}
        label={credits[stat][1]}
      />
      <Explanation />
    </>
  );
}

export function OffensiveHistory({ year, cat, week, ...rest }) {
  const [state, set] = useState({});
  const [attempt, retry] = useState(0);
  const key = year + cat + week + ":" + attempt;
  useEffect(() => {
    const controller = new AbortController();
    async function run() {
      const rows = [];
      for (let page = 1; page <= 100; page++) {
        const params = new URLSearchParams({
          season: year,
          category: cat,
          week,
          page,
          page_size: 100,
        });
        const res = await fetch(origin + "/api/projections?" + params, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(75000),
          ]),
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        for (const p of data.items)
          rows.push({
            ...p.yards,
            td: p.touchdowns,
            id: p.player_id,
            name: p.display_name,
            team: p.team,
            remaining: p.remaining,
            games: p.games,
          });
        if (rows.length === data.total) return rows;
        if (!data.items.length) break;
      }
      throw Error("Incomplete forecast");
    }
    run()
      .then((rows) => {
        if (!controller.signal.aborted) set({ key, rows });
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ key, error: true });
      });
    return () => controller.abort();
  }, [key, year, cat, week]);
  if (state.key !== key) return <p role="status">Loading projections…</p>;
  if (state.error)
    return (
      <p role="status">
        Forecasts unavailable.{" "}
        <button className="link" onClick={() => retry((n) => n + 1)}>
          Retry
        </button>
      </p>
    );
  return (
    <ForecastList
      {...rest}
      week={week}
      rows={state.rows}
      label={cat[0].toUpperCase() + cat.slice(1) + " yards and touchdowns"}
      offense
    />
  );
}

function ForecastList({
  rows,
  query,
  week,
  label,
  openPlayer,
  Logo,
  names,
  offense = false,
}) {
  const [model, sort] = useState("average");
  const [count, more] = useState(50);
  const list = rank(rows, (p) => p[model]).filter((p) =>
    [p.name, p.team, names[p.team]]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="forecastList">
      <div className="row">
        <h3>Projected season totals</h3>
        <select
          aria-label="Rank projections by"
          value={model}
          onChange={(e) => sort(e.target.value)}
        >
          {models.map((k) => (
            <option value={k} key={k}>
              Rank by {k}
            </option>
          ))}
        </select>
      </div>
      <small>
        {label} · Through week {week} ·{" "}
        {offense
          ? "Team at cutoff · Ranked by projected yards"
          : "Positive season credits only · Team and position at cutoff"}
      </small>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th>Actual</th>
            <th>Average</th>
            <th>Matchup</th>
            <th>Trend</th>
          </tr>
        </thead>
        <tbody>
          {list.slice(0, count).map((p) => (
            <tr key={p.id}>
              <td>{p.rank}</td>
              <td>
                <div className="entity">
                  <Logo team={p.team} />
                  <button
                    className="profileLink"
                    onClick={() => openPlayer({ ...p, cutoff: week })}
                  >
                    {p.name}
                    <small>
                      {p.team} · {p.remaining} left
                    </small>
                  </button>
                </div>
              </td>
              {["actual", ...models].map((k) => (
                <td key={k} className={k === model ? "accent" : ""}>
                  {p.td ? p[k].toLocaleString("en-US") : p[k].toFixed(2)}
                  {p.td && <small>{p.td[k]} TD</small>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p>No matching player credits for this cutoff.</p>}
      {count < list.length && (
        <button className="link" onClick={() => more(count + 50)}>
          Show more players ↓
        </button>
      )}
    </div>
  );
}
