import React, { useState } from "react";
const num = (n) => n.toLocaleString("en-US");

function Defense({ game, stat }) {
  const rate = game[stat];
  return (
    <div>
      <b>#{rate.rank}</b>
      <small>{rate.allowed.toFixed(stat === "yards" ? 1 : 2)} allowed/g</small>
    </div>
  );
}

export default function Comparison({
  list,
  cat,
  names,
  Logo,
  sort,
  setSort,
  openPlayer,
}) {
  return (
    <>
      <div className="paceInfo">
        <div className="row">
          <h3>Projected season totals</h3>
          <select
            aria-label="Rank projections by"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="total">Rank by average-based yards</option>
            <option value="trend">Rank by trend yards</option>
            <option value="adjusted">Rank by matchup yards</option>
          </select>
        </div>
        <p>
          Compare {cat} yards and touchdowns. Open a player to see each
          remaining game. Defense #1 allows the fewest per game.
        </p>
        <details>
          <summary>How projections work</summary>
          <p>
            <b>Average</b> adds the player's per-game average to the current
            total once for each remaining game. Averages include zeroes in
            recorded games. Traded players keep their season totals and use
            their most recently recorded team's schedule.
          </p>
          <p>
            <b>Matchup</b> adjusts each future game separately. If a defense
            allows 20% more {cat} yards than the league average, the yardage
            forecast rises 10%. Adjustments are capped at 25% in either
            direction. Touchdowns use their own rate. Rankings show where those
            rates stand among 32 teams, with ties sharing a rank.
          </p>
          <p>
            <b>Trend</b> averages the last three recorded games and the full
            season with equal weight, then applies the same matchup adjustments.
            With three or fewer recorded games, Trend equals Matchup.
          </p>
          <p>
            All three assume every remaining game is played. Injuries and role
            changes are excluded. Small samples can mislead. Totals use
            unrounded forecasts. See Accuracy for single-game results.
          </p>
        </details>
      </div>
      <div className="comparison">
        <div className="line headings">
          <span>#</span>
          <span>Player</span>
          <span>Average</span>
          <span>Matchup</span>
          <span>Trend</span>
          <span />
        </div>
        {list.map((r) => (
          <details className="forecast" key={cat + r.name + r.team + r.rank}>
            <summary className="line">
              <span>{r.rank}</span>
              <span className="entity">
                <Logo team={r.latestTeam} />
                <span>
                  {r.name}
                  <small>
                    {r.latestTeam} · {r.games} played · {r.left} left
                  </small>
                </span>
              </span>
              {["total", "adjusted", "trend"].map((k) => (
                <span key={k} className={k === sort ? "chosen" : ""}>
                  <b>{num(r.yards[k])}</b> yd<small>{r.tds[k]} TD</small>
                </span>
              ))}
              <span className="arrow" aria-hidden="true">
                ⌄
              </span>
            </summary>
            <div className="breakdown">
              <button className="profileLink" onClick={() => openPlayer(r)}>
                View {r.name}’s profile →
              </button>
              <p>
                <b>Season to date</b> {num(r.yards.actual)} yd · {r.tds.actual}{" "}
                TD &nbsp; <b>Per game</b> {r.yards.average.toFixed(1)} yd ·{" "}
                {r.tds.average.toFixed(2)} TD
              </p>
              <div className="recent">
                <b>
                  Last {r.recent.length}{" "}
                  {r.recent.length === 1 ? "game" : "games"}
                </b>
                {r.recent.map((g) => (
                  <span key={g.week}>
                    W{g.week} · {g[cat + "_yards"]} yd · {g[cat + "_tds"]} TD
                  </span>
                ))}
                <b>
                  Avg {r.yards.recent.toFixed(1)} yd · {r.tds.recent.toFixed(2)}{" "}
                  TD
                </b>
              </div>
              <div className="game headings">
                <span>Opponent</span>
                <span>Yards defense</span>
                <span>TD defense</span>
                <span>Matchup</span>
                <span>Trend</span>
              </div>
              {r.schedule.map((g) => (
                <div key={g.week} className="game">
                  <div className="entity">
                    <Logo team={g.opponent} />
                    <div>
                      <b>
                        W{g.week} {g.home ? "vs" : "@"} {g.opponent}
                      </b>
                      <small>{names[g.opponent]}</small>
                    </div>
                  </div>
                  <Defense game={g} stat="yards" />
                  <Defense game={g} stat="tds" />
                  <div>
                    <b>{g.yards.value.toFixed(1)} yd</b>
                    <small>{g.tds.value.toFixed(2)} TD</small>
                  </div>
                  <div>
                    <b>{g.yards.trend.toFixed(1)} yd</b>
                    <small>{g.tds.trend.toFixed(2)} TD</small>
                  </div>
                </div>
              ))}
              {!r.left && <p>Regular season complete.</p>}
            </div>
          </details>
        ))}
        {!list.length && <p>No results. Try another search.</p>}
      </div>
    </>
  );
}
