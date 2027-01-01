import React, { useState, useMemo } from "react";
import {
  validUpdate,
  metrics,
  scouting,
  history,
  record,
  projections,
} from "./weekly.mjs";
import { credits } from "./defense.mjs";
import { useCredits, CreditStatus } from "./Defense.jsx";
import a from "./seasons/games-2024.json?raw";
import b from "./seasons/games-2025.json?raw";
import c from "./seasons/games-2026.json?raw";
import "./weekly.css";
import WindTrial from "./WindTrial.jsx";
import { Kickoff, TeamWeather, useFeed } from "./Weather.jsx";

const archive = [a, b, c].flatMap((raw, i) =>
  JSON.parse(raw).map((g) => ({ ...g, year: 2024 + i })),
);
const date = (g) =>
  g.date
    ? new Date(g.date + "T12:00:00Z").toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "Date TBD";
function time(g) {
  if (!g.time) return "Time TBD";
  const [hour, min] = g.time.split(":");
  return (+hour % 12 || 12) + ":" + min + (+hour >= 12 ? " PM" : " AM") + " ET";
}
const round = (w) =>
  ({ 19: "Wild Card", 20: "Divisional", 21: "Conference", 22: "Super Bowl" })[
    w
  ] || "Week " + w;
const title = (s) => s[0].toUpperCase() + s.slice(1);
function Duel({ team, opp, report, Logo }) {
  const offense = report.attack[team],
    defense = report.allowed[opp];
  if (!offense || !defense) return null;
  const keys = Object.keys(metrics);
  const gap = (k) => defense.rank[k] - offense.rank[k];
  const sorted = keys.slice().sort((x, y) => gap(y) - gap(x));
  function value(t, k) {
    return (
      <span>
        <b>
          {t[k].toFixed(k === "epa" ? 3 : 1)}
          {k === "success" ? "%" : ""}
        </b>
        <em>#{t.rank[k]}</em>
      </span>
    );
  }
  return (
    <section className="duel">
      <div className="row">
        <strong>
          <Logo team={team} />
          {team} offense
        </strong>
        <strong>
          {opp} allowed
          <Logo team={opp} />
        </strong>
      </div>
      {keys.map((k) => (
        <div className="duelLine" key={k}>
          {value(offense, k)}
          <span>{metrics[k]}</span>
          {value(defense, k)}
          <div aria-hidden="true">
            {[offense, defense].map((t, i) => (
              <div key={i}>
                <i
                  style={{
                    width:
                      ((report.count + 1 - t.rank[k]) * 100) / report.count +
                      "%",
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
      <small>
        {[sorted[0], sorted.at(-1)]
          .filter((k, i) => (i ? gap(k) < 0 : gap(k) > 0))
          .map((k) => (
            <span key={k}>
              <b>{gap(k) > 0 ? team + " offense" : opp + " defense"}</b> ranks{" "}
              {Math.abs(gap(k))} {Math.abs(gap(k)) === 1 ? "place" : "places"}{" "}
              higher for {metrics[k].toLowerCase().replace("epa", "EPA")}.{" "}
            </span>
          ))}
      </small>
    </section>
  );
}

function Players({ season, game, openPlayer }) {
  const [metric, change] = useState("yards");
  const [expanded, more] = useState(false);
  const defense = !["yards", "tds"].includes(metric);
  const resource = useCredits(defense ? String(game.year) : null, "REG");
  const final = !!game.scores;
  const data = useMemo(() => {
    if (final)
      return game.leaders.map(([team, category, name, yards, tds, id]) => ({
        name,
        team,
        category,
        yards,
        tds,
        id,
      }));
    if (defense && !resource.people) return null;
    try {
      return projections(
        season,
        game,
        resource.people,
        defense ? +metric : metric,
      );
    } catch {
      return null;
    }
  }, [season, game, resource.people, metric, defense, final]);
  function link(p) {
    return (
      <button
        className="profileLink"
        onClick={() =>
          openPlayer({
            ...p,
            category: title(p.category),
            phase: game.week > 18 ? "POST" : "REG",
          })
        }
      >
        {p.name}
      </button>
    );
  }
  if (!final && game.week > 18)
    return <section>Projections cover only regular-season games.</section>;
  return (
    <section className="weekPlayers">
      <div className="row">
        <h3>{final ? "Game leaders" : "Key player projections"}</h3>
        {!final && (
          <select
            aria-label="Player statistic"
            value={metric}
            onChange={(e) => {
              change(e.target.value);
              more(false);
            }}
          >
            <optgroup label="Offense">
              <option value="yards">Yards</option>
              <option value="tds">Touchdowns</option>
            </optgroup>
            <optgroup label="Defense">
              {credits.map(([, label], i) => (
                <option key={i} value={i}>
                  {label}
                </option>
              ))}
            </optgroup>
          </select>
        )}
      </div>
      {defense && !resource.people ? (
        <CreditStatus resource={resource} />
      ) : !data ? (
        <p role="status">
          Player data and schedule are out of sync. Refresh after the next
          update.
        </p>
      ) : (
        <>
          <small>
            {final
              ? "Yardage leaders by category, including ties. Only positive totals shown."
              : (defense
                  ? "Top three by season total per team."
                  : "Season yardage leaders in passing, rushing and receiving.") +
                " Single-game estimates assume participation. Last recorded team, no injury or weather adjustments."}
          </small>
          <div className="weekPair">
            {[game.away, game.home].map((team) => {
              const rows = data.filter((p) => p.team === team);
              const selected = final
                ? rows
                : defense
                  ? rows
                      .sort((a, b) => b.actual - a.actual)
                      .slice(0, expanded ? undefined : 3)
                  : ["passing", "rushing", "receiving"].flatMap((cat) =>
                      rows
                        .filter((p) => p.category === cat)
                        .sort((a, b) => b.volume - a.volume)
                        .slice(0, expanded ? undefined : 1),
                    );
              return (
                <table key={team}>
                  <thead>
                    <tr>
                      <th>{team}</th>
                      {(final
                        ? ["Yds", "TD"]
                        : ["Average", "Matchup", "Trend"]
                      ).map((m) => (
                        <th key={m}>{m}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selected.map((p, i) => (
                      <tr key={i}>
                        <td>
                          {link(p)}
                          <small>
                            {defense ? p.pos : title(p.category)}
                            {!final && " · " + p.games + " GP"}
                          </small>
                        </td>
                        {final ? (
                          <>
                            <td>{p.yards}</td>
                            <td>{p.tds ?? "—"}</td>
                          </>
                        ) : (
                          ["average", "matchup", "trend"].map((k) => (
                            <td key={k}>{p[k].toFixed(2)}</td>
                          ))
                        )}
                      </tr>
                    ))}
                    {!selected.length && (
                      <tr>
                        <td colSpan={4}>No eligible players</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              );
            })}
          </div>
          {!final && (
            <button
              className="link"
              aria-expanded={expanded}
              onClick={() => more(!expanded)}
            >
              {expanded ? "Show leaders only" : "Show all eligible players"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function Matchups({
  year,
  season,
  Logo,
  names,
  colors,
  openPlayer,
}) {
  const [latest, update] = useState(null);
  React.useEffect(() => {
    if (year !== "2026") return;
    const controller = new AbortController();
    const url =
      "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/seasons/games-2026.json";
    fetch(url, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      cache: "no-cache",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((rows) => {
        if (
          !controller.signal.aborted &&
          validUpdate(
            rows,
            archive.filter((g) => g.year === 2026),
          )
        )
          update(rows.map((g) => ({ ...g, year: 2026 })));
      })
      .catch(() => {
        /* Keep the bundled schedule if the feed is unavailable. */
      });
    return () => controller.abort();
  }, [year]);
  const games = latest ?? archive.filter((g) => g.year === +year);
  const weeks = [...new Set(games.map((g) => g.week))];
  const [selected, setWeek] = useState(null);
  const week = weeks.includes(selected)
    ? selected
    : (games.find((g) => !g.scores)?.week ?? weeks.at(-1));
  const [choice, pick] = useState("");
  const slate = games.filter((g) => g.week === week);
  const game =
    slate.find((g) => g.away === choice) ||
    slate.find((g) => !g.scores) ||
    slate[0];
  const trial = useFeed(
    game.year === 2026 && week <= 18 ? "weather/v4.json" : null,
  );
  const prior = games.filter((g) => g.week < week && g.week <= 18 && g.scores);
  const series = history(
    [...archive.filter((g) => g.year < year), ...games],
    year,
    game,
  );
  const report = useMemo(() => scouting(season.teams, week), [season, week]);
  const teams = [game.away, game.home];
  const conditions = [
    game.venue,
    game.neutral ? "Neutral site" : null,
    {
      dome: "Dome",
      closed: "Roof closed",
      outdoors: "Outdoors",
      open: "Roof open",
    }[game.roof],
    game.temp != null ? game.temp + "°F" : null,
    game.wind != null ? "Wind " + game.wind + " mph" : null,
  ].filter(Boolean);
  const label = (g) =>
    g.away +
    " at " +
    g.home +
    " · " +
    (g.scores ? "Final " + g.scores.join("–") : date(g) + " " + time(g));
  return (
    <div className="weekly">
      <div className="row title">
        <div>
          <h1>Weekly matchup center</h1>
          <small>
            {year} NFL · {slate.length} games · Times Eastern ·{" "}
            {year === "2026" && !latest ? "Saved schedule" : "nflverse"}
          </small>
        </div>
        <div className="weekPick">
          <button
            aria-label="Previous week"
            disabled={week === weeks[0]}
            onClick={() => setWeek(weeks[weeks.indexOf(week) - 1])}
          >
            ‹
          </button>
          <select
            aria-label="Game week"
            value={week}
            onChange={(e) => setWeek(+e.target.value)}
          >
            {weeks.map((w) => (
              <option key={w} value={w}>
                {round(w)}
              </option>
            ))}
          </select>
          <button
            aria-label="Next week"
            disabled={week === weeks.at(-1)}
            onClick={() => setWeek(weeks[weeks.indexOf(week) + 1])}
          >
            ›
          </button>
        </div>
      </div>
      <select
        className="phoneGames"
        aria-label="Choose matchup"
        value={game.away}
        onChange={(e) => pick(e.target.value)}
      >
        {slate.map((g) => (
          <option key={g.away} value={g.away}>
            {label(g)}
          </option>
        ))}
      </select>
      {games.filter((g) => g.scores && g.week <= 18).length * 2 !==
        season.teams.length && (
        <p role="status">
          Schedule and team stats are updating separately. Some projections may
          be unavailable.
        </p>
      )}
      <div className="weekLayout">
        <aside aria-label="Weekly schedule">
          {slate.map((g) => (
            <button
              key={g.away}
              aria-label={label(g)}
              aria-pressed={g === game}
              onClick={() => pick(g.away)}
            >
              <span>
                <Logo team={g.away} />
                {g.away} <b>{g.scores ? g.scores.join("–") : "@"}</b> {g.home}
                <Logo team={g.home} />
              </span>
              <small>
                {date(g)} · {g.scores ? "Final" : time(g)}
              </small>
            </button>
          ))}
        </aside>
        <div className="weekMain">
          <section
            className="fixture"
            style={{ "--away": colors[game.away], "--home": colors[game.home] }}
          >
            <div className="weekKicker">
              {round(week)} · {date(game)} ·{" "}
              {game.scores ? "Final" : time(game)}
            </div>
            <div className="faceoff">
              {teams.map((team, i) => (
                <div key={team}>
                  <Logo team={team} large />
                  <div>
                    <h2>{names[team]}</h2>
                    <small>
                      {game.neutral ? "Neutral" : i ? "Home" : "Away"} ·{" "}
                      {record(prior, team)} REG
                    </small>
                  </div>
                </div>
              ))}
              <strong>{game.scores ? game.scores.join(" – ") : "vs"}</strong>
            </div>
            <small>
              {game.scores && "Pregame records · "}
              {conditions.join(" · ") || "Venue pending"}
              {!game.scores && week === 18 ? " · Tentative kickoff" : ""}
            </small>
          </section>
          <Kickoff game={game} />
          <div>
            <h3>Offense vs. defense</h3>
            <small>
              {report.count
                ? "Regular season through Week " +
                  Math.max(
                    ...season.teams
                      .filter((g) => g.week < week)
                      .map((g) => g.week),
                  ) +
                  " · Higher on offense, lower allowed on defense. Longer bars indicate a better rank among " +
                  report.count +
                  " teams."
                : "No earlier regular-season games to compare."}
            </small>
          </div>
          {report.count > 0 && (
            <div className="weekPair">
              {teams.map((team, i) => (
                <Duel
                  key={team}
                  team={team}
                  opp={teams[1 - i]}
                  report={report}
                  Logo={Logo}
                />
              ))}
            </div>
          )}
          {report.count > 0 && (
            <details>
              <summary>How to read these matchups</summary>Net passing includes
              sack losses. EPA measures expected points added per eligible play.
              Success is the share of plays with positive offensive EPA. The
              defense column shows what opponents produced. Ranks compare teams
              within each side of the ball. Callouts highlight the largest rank
              gaps in each direction. They do not predict the final score.
            </details>
          )}
          <Players key={week + game.away} {...{ season, game, openPlayer }} />
          {game.year === 2026 && week <= 18 && (
            <WindTrial game={game} {...trial} />
          )}
          <TeamWeather key={year} game={game} />
          <section className="meetings">
            <div className="row">
              <h3>Head-to-head since 2024</h3>
              {series.length > 0 && (
                <strong>
                  {game.away} {record(series, game.away)}
                </strong>
              )}
            </div>
            <small>Earlier meetings only · Regular season and playoffs</small>
            {series.length ? (
              series.map((g) => (
                <div className="row" key={g.date}>
                  <span>
                    {g.date} · {round(g.week)}
                  </span>
                  <b>
                    {g.away} {g.scores[0]} – {g.home} {g.scores[1]}
                  </b>
                </div>
              ))
            ) : (
              <p>No earlier meetings in this archive.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
