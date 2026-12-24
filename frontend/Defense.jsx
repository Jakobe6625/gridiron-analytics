import {
  useRankings,
  Mode,
  Cutoff,
  defaultWeek,
  DefenseList,
} from "./Forecasts.jsx";
import React, { useEffect, useState } from "react";
import {
  validLog,
  credits,
  measures,
  lower,
  format,
  defensiveGames,
  defenses,
  defenders,
  rank,
  unique,
} from "./defense.mjs";
import "./defense.css";

export function useCredits(year, phase) {
  const [state, set] = useState({});
  const [attempt, retry] = useState(0);
  const key = year + phase + attempt;
  useEffect(() => {
    if (!year) return;
    const controller = new AbortController();
    async function load() {
      const file = "defense/" + year + ".json";
      const urls = ["./" + file];
      // Scheduled data commits can precede the next Pages build.
      if (+year === 2026)
        urls.unshift(
          "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/public/" +
            file,
        );
      for (const url of urls) {
        if (controller.signal.aborted) return;
        try {
          const res = await fetch(url, {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(8000),
            ]),
            cache: "no-cache",
          });
          if (!res.ok) continue;
          const people = (await res.json())[phase];
          if (!people || !Object.keys(people).length) continue;
          for (const player of Object.values(people)) {
            if (
              !player.name ||
              !player.logs.length ||
              !player.logs.every(validLog)
            )
              throw Error("Invalid defensive credits");
          }
          if (!controller.signal.aborted) set({ key, people });
          return;
        } catch {
          /* Try the saved export before reporting unavailable data. */
        }
      }
      if (!controller.signal.aborted) set({ key, error: true });
    }
    load();
    return () => controller.abort();
  }, [key, year, phase]);
  return {
    ...(key === state.key ? state : {}),
    retry: () => retry((n) => n + 1),
  };
}

export function CreditStatus({ resource }) {
  return (
    <p role="status">
      {resource.error ? (
        <>
          Defensive statistics unavailable.{" "}
          <button className="link" onClick={resource.retry}>
            Retry
          </button>
        </>
      ) : (
        "Loading defensive statistics…"
      )}
    </p>
  );
}

export function Defense({ year, phase, teams, ...props }) {
  const resource = useCredits(year, phase);
  if (!resource.people) return <CreditStatus resource={resource} />;
  let games;
  try {
    games = defensiveGames(teams, resource.people);
  } catch {
    return (
      <p role="status">
        Defensive and offensive game coverage do not match.{" "}
        <button className="link" onClick={resource.retry}>
          Retry
        </button>
      </p>
    );
  }
  return (
    <Board
      year={year}
      {...props}
      people={resource.people}
      games={games}
      phase={phase}
    />
  );
}

function Board({
  year,
  season,
  games,
  people,
  phase,
  page,
  go,
  openPlayer,
  names,
  Logo,
  teamColors,
  Weekly,
  filters,
  update,
  picks,
  select,
}) {
  const { metric, week, club, position, stat } = filters;
  const [pace, setPace] = useState(false);
  const [cutoff, changeCutoff] = useState(() => defaultWeek(season));
  const [query, search] = useState("");
  const [limit, more] = useState(50);
  const overview = page === "Overview";
  const showTeams = page !== "Players",
    showPlayers = page !== "Teams";
  const change = (k, v) => {
    update((old) => ({ ...old, [k]: v }));
    more(50);
  };
  const weeks = [...new Set(games.map((g) => g.week))].sort((a, b) => a - b);
  const all = defenses(games, metric);
  const local = week
    ? defenses(
        games.filter((g) => g.week === +week),
        metric,
      )
    : all;
  const [ranked, source] = useRankings(
    year,
    phase,
    week,
    metric,
    local,
    showTeams,
  );
  const match = (s) => s.toLowerCase().includes(query.trim().toLowerCase());
  const teamRows = ranked
    .filter((r) => !club || club === r.team)
    .filter((r) => overview || match(r.team + " " + names[r.team]));
  const players = defenders(people, { week, club, position });
  const leaders = (k) =>
    rank(
      players.filter((p) => p.stats[k] > 0),
      (p) => p.stats[k],
    );
  const rows = leaders(stat).filter(
    (p) => overview || match([p.name, p.team, names[p.latest]].join(" ")),
  );
  const positions = unique(
    Object.values(people)
      .flatMap((p) => p.logs.map((g) => g[2]))
      .filter(Boolean),
  );
  const direction = lower(metric) ? "Lower is better" : "Higher is better";
  const metricPicker = (
    <select
      aria-label="Defensive metric"
      value={metric}
      onChange={(e) => change("metric", e.target.value)}
    >
      {Object.entries(measures).map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
  );
  const playerPicker = (
    <select
      aria-label="Defensive statistic"
      value={stat}
      onChange={(e) => change("stat", +e.target.value)}
    >
      {credits.map(([, label], i) => (
        <option key={label} value={i}>
          {label}
        </option>
      ))}
    </select>
  );
  const positionPicker = (
    <select
      aria-label="Position"
      value={position}
      onChange={(e) => change("position", e.target.value)}
    >
      <option value="">All positions</option>
      {positions.map((p) => (
        <option key={p}>{p}</option>
      ))}
    </select>
  );
  const open = (p) => openPlayer({ ...p, category: "Defense", stat });
  return (
    <div className="defense">
      {!overview && showPlayers && (
        <div className="row defenseMode">
          {phase === "REG" ? (
            <Mode {...{ pace, setPace }} />
          ) : (
            <small>
              Season projections are available under Regular season.
            </small>
          )}
        </div>
      )}
      <div className="row defenseFilters">
        {pace ? (
          <Cutoff season={season} week={cutoff} change={changeCutoff} />
        ) : (
          <select
            aria-label="Week"
            value={week}
            onChange={(e) => change("week", e.target.value)}
          >
            <option value="">All weeks</option>
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week {w}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Team"
          value={club}
          onChange={(e) => change("club", e.target.value)}
        >
          <option value="">All teams</option>
          {unique(all.map((r) => r.team)).map((t) => (
            <option value={t} key={t}>
              {names[t]}
            </option>
          ))}
        </select>
        {!overview && (
          <>
            <input
              type="search"
              aria-label="Search"
              placeholder={
                showTeams ? "Search teams" : "Search players or teams"
              }
              value={query}
              onChange={(e) => {
                search(e.target.value);
                more(50);
              }}
            />
            {showTeams ? (
              metricPicker
            ) : (
              <>
                {positionPicker}
                {playerPicker}
              </>
            )}
          </>
        )}
        <button
          className="link"
          onClick={() => {
            search("");
            changeCutoff(defaultWeek(season));
            update((prev) => ({ ...prev, week: "", position: "", club: "" }));
            more(50);
          }}
        >
          Clear filters
        </button>
      </div>
      {overview && (
        <>
          <div className="cards">
            {[0, 1, 2].map((k) => {
              const top = leaders(k),
                p = top[0];
              return p ? (
                <button
                  key={k}
                  className="card"
                  style={{ "--club": teamColors[p.latest] }}
                  onClick={() => {
                    change("stat", k);
                    go("Players");
                  }}
                >
                  <span className="eyebrow">{credits[k][1]}</span>
                  <h2>{p.stats[k]}</h2>
                  <b>{p.name}</b>
                  <small>
                    {names[p.latest]}
                    {top[1]?.rank === 1 ? " · Tied" : ""}
                  </small>
                  <Logo large team={p.latest} />
                </button>
              ) : (
                <div key={k} className="card">
                  <span className="eyebrow">{credits[k][1]}</span>
                  <b>No leaders</b>
                </div>
              );
            })}
          </div>
          <div className="columns">
            <section>
              <div className="row">
                <h3>Weekly defense</h3>
                {metricPicker}
              </div>
              <Weekly
                week={week}
                picks={picks}
                select={select}
                ranked={all}
                metric={metric}
                phase={phase}
                defensive
                club={club}
              />
              <small>
                {direction} · All weeks shown. The selected week is marked on
                the chart and filters the tables.
              </small>
            </section>
            <section>
              <div className="row">
                <h3>Top defenses</h3>
                <button className="link" onClick={() => go("Teams")}>
                  Rankings →
                </button>
              </div>
              <div className="row caption">
                <label>Team</label>
                <label>{measures[metric]}</label>
              </div>
              {teamRows.slice(0, 8).map((r) => (
                <div className="rank" key={r.team}>
                  <small>{r.rank}</small>
                  <Logo team={r.team} />
                  <b>{names[r.team]}</b>
                  <span>{format(r[metric], metric)}</span>
                </div>
              ))}
              <small role="status">{source}</small>
              {!teamRows.length && <p>No recorded games for this selection.</p>}
            </section>
          </div>
        </>
      )}
      {page === "Teams" && (
        <section>
          <h3>{measures[metric]}</h3>
          <small>
            {source} · {direction} · League ranks before team filtering. GP
            counts games.
          </small>
          <table className="defTable">
            <thead>
              <tr>
                <th>#</th>
                <th>Team</th>
                <th>GP</th>
                {Object.keys(measures).map((k, i) => (
                  <th
                    key={k}
                    title={measures[k]}
                    className={metric === k ? "current" : "optional"}
                  >
                    {
                      [
                        "EPA/play",
                        "Stop %",
                        "Yds/G",
                        "Pass/G",
                        "Rush/G",
                        "Sacks/G",
                        "INT/G",
                      ][i]
                    }
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {teamRows.map((r) => (
                <tr key={r.team}>
                  <td>{r.rank}</td>
                  <td>
                    <div className="entity">
                      <Logo team={r.team} />
                      {names[r.team]}
                    </div>
                  </td>
                  <td>{r.games.length}</td>
                  {Object.keys(measures).map((k) => (
                    <td
                      key={k}
                      className={metric === k ? "accent" : "optional"}
                    >
                      {format(r[k], k)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!teamRows.length && <p>No teams match these filters.</p>}
        </section>
      )}
      {pace && (
        <section>
          <DefenseList
            {...{
              season,
              people,
              stat,
              week: cutoff,
              club,
              position,
              query,
              openPlayer: open,
              Logo,
              names,
            }}
          />
        </section>
      )}
      {showPlayers && !pace && (
        <section>
          <div className="row">
            <h3>Defensive leaders</h3>
            {overview && (
              <>
                {positionPicker}
                {playerPicker}
                <button className="link" onClick={() => go("Players")}>
                  All players →
                </button>
              </>
            )}
          </div>
          <small>
            {credits[stat][1]} · Most first · Only positive credits rank. GP
            counts recorded games.
          </small>
          <table className="defTable">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th>GP</th>
                {credits.map(([code, name], i) => (
                  <th
                    title={name}
                    key={code}
                    className={stat === i ? "current" : "optional"}
                  >
                    {code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, overview ? 8 : limit).map((p) => (
                <tr key={p.id}>
                  <td>{p.rank}</td>
                  <td>
                    <div className="entity">
                      <Logo team={p.latest} />
                      <button className="profileLink" onClick={() => open(p)}>
                        {p.name}
                        <small>
                          {p.pos} · {p.team}
                        </small>
                      </button>
                    </div>
                  </td>
                  <td>{p.gp}</td>
                  {p.stats.map((v, i) => (
                    <td key={i} className={stat === i ? "accent" : "optional"}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <p>
              No credited {credits[stat][1].toLowerCase()} for this selection.
            </p>
          )}
          {!overview && rows.length > limit && (
            <button className="link" onClick={() => more(limit + 50)}>
              Show more players ↓
            </button>
          )}
        </section>
      )}
      <details>
        <summary>How defensive stats are calculated</summary>
        <p>
          Defensive EPA/play reverses the sign of the opponent’s expected points
          added per eligible play. EPA measures how much a play changes expected
          scoring. Positive values favor the defense. Success (Stop %) is the
          share of plays with opponent EPA at or below zero. Higher is better
          for both. Both weight plays equally and use runs and passes with valid
          EPA, excluding spikes and kneels.
        </p>
        <p>
          Lower yards allowed per game is better. Net passing includes sack
          losses. Total yards combine net passing and rushing. Sacks/G counts
          sacks per game. INT/G counts passes intercepted per game. Higher is
          better for both.
        </p>
        <p>
          Player totals use nflverse weekly credits, including half sacks.{" "}
          {credits
            .map(([code, name]) => code + " = " + name.toLowerCase())
            .join(" · ")}
          . Larger counts mean more credits, not necessarily better play.
          Positions and clubs filter individual game records before totals.
          Equal totals share rank.
        </p>
      </details>
    </div>
  );
}
