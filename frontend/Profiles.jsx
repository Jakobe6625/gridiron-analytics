import React, { useState, useEffect, useMemo } from "react";
import {
  groups,
  norm,
  directory,
  summarizeLogs,
  bestCategory,
} from "./profile.mjs";
import "./profiles.css";

const raw =
  "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/profiles/";
const local = import.meta.env.DEV ? raw : "./profiles/";
const number = (n) => n.toLocaleString("en-US");
async function json(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw Error("Unavailable");
  return r.json();
}
function useResource(load, key, delay = 0) {
  const [attempt, retry] = useState(0);
  const [state, set] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await load(
          AbortSignal.any([controller.signal, AbortSignal.timeout(75000)]),
        );
        if (!controller.signal.aborted) set({ key, attempt, data });
      } catch {
        if (!controller.signal.aborted) set({ key, attempt, error: true });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, attempt]);
  return {
    ...(key === state.key && attempt === state.attempt ? state : {}),
    retry: () => retry(attempt + 1),
  };
}
function Pending({ resource, what }) {
  return (
    <p role="status">
      {resource.error ? (
        <>
          Couldn’t load {what}.{" "}
          <button className="profileLink" onClick={resource.retry}>
            Try again
          </button>
        </>
      ) : (
        <>Loading {what}…</>
      )}
    </p>
  );
}
export default function Profiles({ initial, Logo, names, colors, back }) {
  const [query, setQuery] = useState(initial?.name ?? initial?.query ?? "");
  const [chosen, select] = useState(null);
  const [limit, more] = useState(12);
  const resource = useResource(async (signal) => {
    const [history, current] = await Promise.all([
      json(local + "index.json", signal),
      json(
        raw + "current.json",
        AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      ).catch(() => json(local + "current.json", signal)),
    ]);
    return directory(history, current);
  }, "index");
  const players = resource.data ?? [];
  const needle = norm(query);
  const matches = players.filter((p) => p.search.includes(needle));
  const exact =
    initial && !chosen && query === initial.name
      ? matches.filter(
          (p) =>
            p.name === initial.name &&
            p.first <= initial.year &&
            p.last >= initial.year,
        )
      : [];
  const player = chosen || (exact.length === 1 ? exact[0] : null);
  useEffect(() => {
    document.title =
      (player ? player.name + " | " : "") +
      "Player profiles | Gridiron Analytics";
  }, [player]);
  const featured = [
    "Patrick Mahomes",
    "Josh Allen",
    "Lamar Jackson",
    "Ja'Marr Chase",
    "Justin Jefferson",
    "Saquon Barkley",
    "Derrick Henry",
    "Christian McCaffrey",
    "Tom Brady",
  ];
  const results = needle
    ? matches
    : featured
        .map((name) => players.find((p) => p.name === name))
        .filter(Boolean);
  return (
    <div className="profiles">
      <div className="title row">
        <div>
          <button className="profileLink" onClick={back}>
            ← Player leaders
          </button>
          <h1>Player profiles</h1>
        </div>
        <input
          type="search"
          aria-label="Search player profiles"
          placeholder="Search by player, team or ID"
          value={query}
          onChange={(e) => {
            select(null);
            setQuery(e.target.value);
            more(12);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && needle && matches.length === 1) {
              select(matches[0]);
              setQuery("");
            }
          }}
        />
      </div>
      {!resource.data ? (
        <Pending resource={resource} what="player directory" />
      ) : player ? (
        <History
          key={player.id}
          p={player}
          Logo={Logo}
          names={names}
          colors={colors}
          initial={initial && !chosen ? initial : null}
        />
      ) : (
        <section>
          <div className="row">
            <h3>
              {needle
                ? number(matches.length) +
                  (matches.length === 1 ? " match" : " matches")
                : "Featured players"}
            </h3>
            <small>{number(players.length)} players · 1999–2026</small>
          </div>
          {!results.length && (
            <p>No players found. Try a last name or team abbreviation.</p>
          )}
          <div className="playerGrid">
            {results.slice(0, limit).map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  select(p);
                  setQuery("");
                  window.scrollTo(0, 0);
                }}
              >
                <Logo team={p.team} />
                <span>
                  {p.name}
                  <small>
                    {p.pos} · {p.team} · {p.first}–{p.last}
                  </small>
                </span>
                <b>›</b>
              </button>
            ))}
          </div>
          {limit < results.length && (
            <button className="profileLink" onClick={() => more(limit + 24)}>
              Show more players ↓
            </button>
          )}
        </section>
      )}
    </div>
  );
}
function History({ p, ...props }) {
  const archive = useResource(async (signal) => {
    const prior = p.bucket
      ? (await json(local + p.bucket + ".json", signal))[p.id]
      : [];
    return [...prior, ...(p.logs || [])];
  }, p.id);
  return archive.data ? (
    <Detail p={p} logs={archive.data} {...props} />
  ) : (
    <Pending resource={archive} what="game history" />
  );
}
function Detail({ p, logs, Logo, names, colors, initial }) {
  const [cat, setCat] = useState(initial?.cat || bestCategory(p, logs));
  const [phase, setPhase] = useState(initial?.phase || "REG");
  const [year, setYear] = useState(initial?.year || p.last);
  const { seasons, count, totals, labels } = useMemo(
    () => summarizeLogs(logs, cat, phase),
    [logs, cat, phase],
  );
  const selected = seasons.find((s) => s.year === year) || seasons[0];
  const games = selected?.games || [];
  const actual = games.map((g) => g.stats[0]);
  const max = Math.max(1, ...actual.map(Math.abs));
  const title = cat + " " + (labels[0] === "Yds" ? "yards" : labels[0]);
  const cells = (stats) => stats.map((n, i) => <td key={i}>{number(n)}</td>);
  const columns = labels.map((s, i) => <th key={i}>{s}</th>);
  return (
    <>
      <section
        className="identity"
        style={{ "--club": colors[p.team] || "#147b82" }}
      >
        <Logo team={p.team} />
        <div>
          <small>
            {p.pos} · {names[p.team] || p.team} · Last recorded team
          </small>
          <h2>{p.name}</h2>
          <small>
            {p.first}–{p.last} · {p.id}
          </small>
        </div>
        <div className="careerKpi">
          <small>{title}</small>
          <b>{number(totals[0])}</b>
          <small>
            {count} recorded games ·{" "}
            {phase === "REG" ? "Regular season" : "Playoffs"}
          </small>
        </div>
      </section>
      <div className="row profileFilters">
        <div className="switch">
          {["REG", "POST"].map((k) => (
            <button
              key={k}
              aria-pressed={phase === k}
              onClick={() => setPhase(k)}
            >
              {k === "REG" ? "Regular season" : "Playoffs"}
            </button>
          ))}
        </div>
        <select
          aria-label="Profile category"
          value={cat}
          onChange={(e) => setCat(e.target.value)}
        >
          {Object.keys(groups).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {!selected ? (
        <section>No recorded games for this phase.</section>
      ) : (
        <>
          {phase === "REG" &&
            ["Passing", "Rushing", "Receiving"].includes(cat) &&
            selected.year >= 2024 && (
              <Predictions
                key={selected.year + cat}
                p={p}
                season={selected}
                cat={cat}
              />
            )}
          <div className="historyGrid">
            <section>
              <div className="row">
                <h3>Career stats</h3>
                <small>
                  {cat} · {seasons.length}{" "}
                  {seasons.length === 1 ? "season" : "seasons"}
                </small>
              </div>
              <div className="statTable">
                <table aria-label="Career stats">
                  <thead>
                    <tr>
                      <th>Year</th>
                      <th>Team</th>
                      <th>GP</th>
                      {columns}
                    </tr>
                  </thead>
                  <tbody>
                    {seasons.map((s) => (
                      <tr
                        key={s.year}
                        className={s === selected ? "selectedYear" : ""}
                      >
                        <td>
                          <button
                            className="profileLink"
                            aria-pressed={s === selected}
                            onClick={() => setYear(s.year)}
                          >
                            {s.year}
                          </button>
                        </td>
                        <td>{s.teams}</td>
                        <td>{s.games.length}</td>
                        {cells(s.stats)}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan="2">Total</td>
                      <td>{count}</td>
                      {cells(totals)}
                    </tr>
                  </tfoot>
                </table>
              </div>
              <small>
                Totals sum nflverse weekly records since 1999 and can differ
                from official totals. GP counts recorded games. Select a year
                for its game log.
              </small>
            </section>
            <section>
              <div className="row">
                <h3>Weekly game log</h3>
                <select
                  aria-label="Game log season"
                  value={selected.year}
                  onChange={(e) => setYear(Number(e.target.value))}
                >
                  {seasons.map((s) => (
                    <option key={s.year}>{s.year}</option>
                  ))}
                </select>
              </div>
              <small>
                {selected.year} · {title} by week
              </small>
              <div className="weekChart">
                {[...games].reverse().map((g, i) => (
                  <div
                    key={i}
                    title={
                      "Week " + g.week + " vs " + g.opponent + ": " + g.stats[0]
                    }
                  >
                    <i
                      style={{
                        height: Math.max(2, (Math.abs(g.stats[0]) / max) * 72),
                        background:
                          g.stats[0] < 0 ? "var(--series3)" : undefined,
                      }}
                    />
                    <small>{g.week}</small>
                  </div>
                ))}
              </div>
              <div className="statTable">
                <table aria-label="Weekly game log">
                  <thead>
                    <tr>
                      <th>Wk</th>
                      <th>Team</th>
                      <th>Opp</th>
                      {columns}
                    </tr>
                  </thead>
                  <tbody>
                    {games.map((g, i) => (
                      <tr key={i}>
                        <td>{g.week}</td>
                        <td>{g.team}</td>
                        <td>{g.opponent}</td>
                        {cells(g.stats)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small>
                Season projections cover regular-season passing, rushing and
                receiving from 2024 onward.
              </small>
            </section>
          </div>
        </>
      )}
    </>
  );
}
function Predictions({ p, season, cat }) {
  const { year, games } = season;
  const [week, change] = useState(
    year === 2026
      ? ""
      : String(
          Math.min(17, Math.max(games.at(-1).week, Math.min(9, games[0].week))),
        ),
  );
  const query = new URLSearchParams({
    player_id: p.id,
    season: year,
    category: cat.toLowerCase(),
  });
  if (week) query.set("week", week);
  const resource = useResource(
    async (signal) => {
      const url =
        (import.meta.env.VITE_API_ORIGIN || "") + "/api/projections?" + query;
      return (await json(url, signal)).items;
    },
    query.toString(),
    180,
  );
  const result = resource.data?.[0];
  return (
    <section>
      <div className="row">
        <h3>{year} season projections</h3>
        <select
          aria-label="Projection cutoff"
          value={week}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">Latest available</option>
          {Array.from(
            { length: year === 2026 ? Math.min(17, games[0].week) : 17 },
            (_, i) => (
              <option key={i} value={i + 1}>
                Through week {i + 1}
              </option>
            ),
          )}
        </select>
      </div>
      {!resource.data ? (
        <Pending resource={resource} what="projections" />
      ) : !result ? (
        <p>
          No {cat.toLowerCase()} yards or touchdowns recorded through this
          cutoff. Try another week or category.
        </p>
      ) : (
        <>
          <small>
            {cat} through week {result.through_week} ·{" "}
            {number(result.yards.actual)} yd · {result.touchdowns.actual} TD ·{" "}
            {result.remaining} games left
          </small>
          {result.remaining ? (
            <div className="forecastCards">
              {["Average", "Matchup", "Trend"].map((name, i) => {
                const k = name.toLowerCase();
                return (
                  <div
                    key={k}
                    style={{ "--model": "var(--series" + (i + 1) + ")" }}
                  >
                    <b>{name}</b>
                    <div>
                      {number(result.yards[k])} <small>yd</small>
                    </div>
                    <small>{result.touchdowns[k]} TD</small>
                  </div>
                );
              })}
            </div>
          ) : (
            <p>Season complete. Select an earlier week to compare forecasts.</p>
          )}
          <small>
            Projected final totals using season pace, opponent strength, and
            recent form, respectively.
          </small>
        </>
      )}
    </section>
  );
}
