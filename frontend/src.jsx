import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import y2024 from "./seasons/2024.json";
import y2025 from "./seasons/2025.json";
import y2026 from "./seasons/2026.json";

const feed =
  "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/main/frontend/seasons/2026.json";

import "./style.css";

const names = Object.fromEntries(
  `ARI Arizona Cardinals
ATL Atlanta Falcons
BAL Baltimore Ravens
BUF Buffalo Bills
CAR Carolina Panthers
CHI Chicago Bears
CIN Cincinnati Bengals
CLE Cleveland Browns
DAL Dallas Cowboys
DEN Denver Broncos
DET Detroit Lions
GB Green Bay Packers
HOU Houston Texans
IND Indianapolis Colts
JAX Jacksonville Jaguars
KC Kansas City Chiefs
LA Los Angeles Rams
LAC Los Angeles Chargers
LV Las Vegas Raiders
MIA Miami Dolphins
MIN Minnesota Vikings
NE New England Patriots
NO New Orleans Saints
NYG New York Giants
NYJ New York Jets
PHI Philadelphia Eagles
PIT Pittsburgh Steelers
SEA Seattle Seahawks
SF San Francisco 49ers
TB Tampa Bay Buccaneers
TEN Tennessee Titans
WAS Washington Commanders`
    .split("\n")
    .map((s) => [s.split(" ")[0], s.slice(s.indexOf(" ") + 1)]),
);
const colors = ["#087f70", "#4765e8", "#ec782d"];
const categories = ["passing", "rushing", "receiving"];
const metrics = {
  yards: "Yards / game",
  pass: "Net pass yards / game",
  rush: "Rush yards / game",
  epa: "EPA / play",
  success: "Success rate",
};
const fmt = (v, key) =>
  key === "success" ? v.toFixed(1) + "%" : v.toFixed(key === "epa" ? 3 : 1);
const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);
function summarize(rows) {
  return [...new Set(rows.map((x) => x.team))].map((team) => {
    const games = rows
      .filter((x) => x.team === team)
      .map((g) => ({
        ...g,
        yards: g.pass + g.rush,
        success: (100 * g.wins) / g.snaps,
        epa: g.epa / g.snaps,
      }));
    const raw = rows.filter((x) => x.team === team);
    return {
      team,
      games,
      yards: sum(games, "yards") / games.length,
      pass: sum(games, "pass") / games.length,
      rush: sum(games, "rush") / games.length,
      epa: sum(raw, "epa") / sum(raw, "snaps"),
      success: (100 * sum(raw, "wins")) / sum(raw, "snaps"),
    };
  });
}
function Helmet({ team }) {
  const gradient = React.useId();
  const [base, stripe] = {
    CIN: ["#fc6815", "#201d1b"],
    PHI: ["#006266", "#c7dcdf"],
    KC: ["#c6193d", "#ffcf53"],
    WAS: ["#851c39", "#ffc239"],
    BAL: ["#35206e", "#eac25b"],
  }[team] || ["#133b64", "#8ee9d3"];
  return (
    <svg className="helmet" viewBox="0 0 150 126" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x2=".25" y2="1">
          <stop stopColor="#fff" stopOpacity=".44" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopOpacity=".34" />
        </linearGradient>
      </defs>
      <ellipse cx="76" cy="115" rx="59" ry="5" fill="#132538" opacity=".09" />
      <path fill="#283544" d="M35 53H117L96 95L58 106Z" />
      <path fill={base} d="M18 90C-8 -14 121 -14 128 58L90 62L84 101L61 110Z" />
      <path
        fill={stripe}
        d="M54 10Q96 6 111 60L99 61Q95 25 54 10M17 63L42 88L16 74Z"
      />
      <path
        fill={`url(#${gradient})`}
        d="M18 90C-8 -14 121 -14 128 58L90 62L84 101L61 110Z"
      />
      <text
        x="51"
        y="66"
        fontSize="23"
        fontStyle="italic"
        fill="white"
        fontWeight="950"
        textAnchor="middle"
      >
        {team}
      </text>
      <path
        d="M92 62L129 58M76 85L139 80L136 105L119 113L84 90M119 112L122 83M138 94L103 96M93 63L107 82"
        fill="none"
        stroke="#465567"
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx="74"
        cy="85"
        r="7"
        fill="#dce3eb"
        stroke="#48525a"
        strokeWidth="3"
      />
    </svg>
  );
}
function Chart({ selected, metric, post }) {
  const [hover, setHover] = useState(null);
  const weeks = Array.from(
    { length: post ? 4 : 18 },
    (_, i) => i + (post ? 19 : 1),
  );
  const values = selected.flatMap((t) => t.games.map((g) => g[metric]));
  const scale = metric === "epa" ? 0.1 : metric === "success" ? 5 : 25;
  const low = Math.floor(Math.min(...values) / scale) * scale;
  const step =
    Math.max(1, Math.ceil((Math.max(...values) - low) / 4 / scale)) * scale;
  const x = (w) => 54 + ((w - weeks[0]) * 584) / (weeks.length - 1);
  const y = (v) => 230 - ((v - low) * 51) / step;
  return (
    <div className="plot" onMouseLeave={() => setHover(null)}>
      <svg
        viewBox="0 0 660 270"
        role="img"
        aria-label={metrics[metric] + " by week"}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <text x="43" y={234 - 51 * i} textAnchor="end">
              {+(low + i * step).toFixed(2)}
              {metric === "success" ? "%" : ""}
            </text>
            <line
              x1="54"
              x2="638"
              y1={230 - 51 * i}
              y2={230 - 51 * i}
              stroke="#e2e8ee"
              strokeDasharray="4 3"
            />
          </g>
        ))}
        {weeks.map((w, i) => (
          <text key={w} textAnchor="middle" x={x(w)} y="256">
            {post ? ["WC", "DIV", "CONF", "SB"][i] : w}
          </text>
        ))}
        {selected.map((t, i) => (
          <g key={t.team} fill={colors[i]}>
            <polyline
              points={t.games
                .map((g) => [x(g.week), y(g[metric])].join(","))
                .join(" ")}
              stroke={colors[i]}
              fill="none"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            {t.games.map((g) => (
              <circle
                key={g.week}
                cx={x(g.week)}
                cy={y(g[metric])}
                r="4"
                stroke="white"
                strokeWidth="1.5"
              />
            ))}
          </g>
        ))}
        {weeks.map((w) => (
          <rect
            key={w}
            x={x(w) - 292 / (weeks.length - 1)}
            width={584 / (weeks.length - 1)}
            height="265"
            fill="transparent"
            onPointerEnter={() => setHover(w)}
            onClick={() => setHover(w)}
          />
        ))}
      </svg>
      {hover && (
        <aside style={{ left: Math.min(58, x(hover) / 6.6) + "%" }}>
          Week {hover}
          {selected.map((t) => {
            const g = t.games.find((g) => g.week === hover);
            return (
              <div key={t.team}>
                {t.team}{" "}
                {g
                  ? "vs " + g.opponent_team + "   " + fmt(g[metric], metric)
                  : " — No game"}
              </div>
            );
          })}
        </aside>
      )}
    </div>
  );
}
function App() {
  const [year, setYear] = useState("2026");
  const [latest, setLatest] = useState(y2026);
  const season = { 2024: y2024, 2025: y2025, 2026: latest }[year];
  React.useEffect(() => {
    fetch(feed, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw Error("Snapshot unavailable");
        return response.json();
      })
      .then((next) => {
        if (
          next.REG.teams.length >= y2026.REG.teams.length &&
          Object.values(next).every(
            (part) => part.players?.length && part.teams?.length >= 2,
          ) &&
          (!y2026.POST || next.POST)
        )
          setLatest(next);
      })
      .catch(() => console.warn("Using bundled NFL stats"));
  }, []);
  const [page, go] = useState("Overview"),
    [phase, setPhase] = useState("REG"); const games = season[phase].teams;
  return (
    <>
      <header>
        <div className="wrap row">
          <strong>
            <svg width="35" height="35" viewBox="0 0 36 36">
              <path
                fill="#52e0b3"
                d="M10 3H35L31 10H14L8 26H20L22 21H15L18 15H32L25 33H0Z"
              />
            </svg>
            Gridiron <span>Analytics</span>
          </strong>
          <nav>
            {["Overview", "Teams", "Players"].map((p) => (
              <button
                key={p}
                className={page === p ? "active" : ""}
                onClick={() => go(p)}
              >
                {p}
              </button>
            ))}
          </nav>
          <select
            className="year"
            aria-label="NFL season"
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setPhase("REG");
            }}
          >
            {["2026", "2025", "2024"].map((y) => (
              <option key={y} value={y}>
                NFL {y}
              </option>
            ))}
          </select>
        </div>
      </header>
      <main className="wrap">
        <div className="row title">
          <h1>
            {page === "Overview"
              ? "League overview"
              : page === "Players"
                ? "Player leaders"
                : "Team rankings"}
          </h1>
          <div className="switch">
            {["REG", "POST"].map((p) => (
              <button
                key={p}
                disabled={!season[p]}
                title={season[p] ? undefined : "No playoff games available yet"}
                aria-pressed={phase === p}
                onClick={() => setPhase(p)}
              >
                {p === "REG" ? "Regular season" : "Playoffs"}
              </button>
            ))}
          </div>
        </div>
        <Dashboard
          season={season}
          key={year + phase + page + games.length}
          page={page}
          phase={phase}
          go={go}
        />
        <footer>
          {year} NFL season · {games.length / 2} games · Through week{" "}
          {Math.max(...games.map((g) => g.week))} &nbsp; / &nbsp; Data from{" "}
          <a href="https://github.com/nflverse/nflverse-data">nflverse</a> via
          nflreadpy &nbsp; · &nbsp; Independent analytics project
        </footer>
      </main>
    </>
  );
}
function Dashboard({ season, phase, page, go }) {
  const { teams, players } = season[phase];
  const [metric, change] = useState("yards"),
    [cat, choose] = useState("passing"),
    [query, search] = useState("");
  const ranked = summarize(teams).sort((a, b) => b[metric] - a[metric]);
  const [ids, select] = useState(ranked.slice(0, 3).map((t) => t.team));
  const selected = ids.map((id) => ranked.find((t) => t.team === id));
  const order = (k) =>
    players
      .filter((p) => p[k + "_yards"] || p[k + "_tds"])
      .sort((a, b) => b[k + "_yards"] - a[k + "_yards"]);
  const dropdown = (
    <select
      aria-label="Offensive metric"
      value={metric}
      onChange={(e) => change(e.target.value)}
    >
      {Object.entries(metrics).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
  const filter = (
    <input
      aria-label="Search"
      placeholder="Search by name or team"
      value={query}
      onChange={(e) => search(e.target.value)}
    />
  );
  const match = (s) => s.toLowerCase().includes(query.toLowerCase().trim());
  if (page !== "Overview") {
    const isTeam = page === "Teams";
    const list = (isTeam ? ranked : order(cat))
      .map((r, i) => ({ ...r, rank: i + 1 }))
      .filter((r) => match([r.team, r.name, names[r.team]].join(" ")));
    return (
      <section>
        <div className="row tools">
          {filter}
          {isTeam ? (
            dropdown
          ) : (
            <select
              aria-label="Category"
              value={cat}
              onChange={(e) => choose(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c.toUpperCase()}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {(isTeam
                  ? ["#", "Team", "GP", ...Object.values(metrics)]
                  : ["#", "Player", "Team", "Yards", "TD"]
                ).map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.rank}>
                  <td>{r.rank}</td>
                  <td>{isTeam ? names[r.team] : r.name}</td>
                  {isTeam ? (
                    <>
                      <td>{r.games.length}</td>
                      {Object.keys(metrics).map((k) => (
                        <td key={k} className={metric === k ? "accent" : ""}>
                          {fmt(r[k], k)}
                        </td>
                      ))}
                    </>
                  ) : (
                    <>
                      <td>{r.team}</td>
                      <td>{r[cat + "_yards"].toLocaleString("en-US")}</td>
                      <td>{r[cat + "_tds"]}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <p>No results. Try another search.</p>}
        </div>
      </section>
    );
  }
  return (
    <>
      <div className="cards">
        {categories.map((k) => {
          const p = order(k)[0];
          return (
            <section key={k} className="card">
              <label>{k} yards</label>
              <h2>{p[k + "_yards"].toLocaleString("en-US")}</h2>
              <b>{p.name}</b>
              <small>{names[p.team] || p.team}</small>
              <Helmet team={p.team} />
            </section>
          );
        })}
      </div>
      <div className="columns">
        <section>
          <div className="row">
            <h3>Weekly offense</h3>
            {dropdown}
          </div>
          <div className="legend">
            {selected.map((t, i) => (
              <div key={i}>
                <i style={{ background: colors[i] }} />
                <select
                  aria-label={"Compare team " + (i + 1)}
                  value={t.team}
                  onChange={(e) =>
                    select(ids.map((v, j) => (i === j ? e.target.value : v)))
                  }
                >
                  {Object.keys(names)
                    .filter((id) => ranked.some((r) => r.team === id))
                    .map((id) => (
                      <option
                        key={id}
                        disabled={ids.includes(id) && id !== t.team}
                      >
                        {id}
                      </option>
                    ))}
                </select>
              </div>
            ))}
          </div>
          <Chart selected={selected} metric={metric} post={phase === "POST"} />
          <small>
            {phase === "POST" ? "Playoff round" : "Week"} · Select a team above
            to change the comparison.
          </small>
        </section>
        <section>
          <div className="row">
            <h3>Top offenses</h3>
            <button className="link" onClick={() => go("Teams")}>
              All teams →
            </button>
          </div>
          <div className="row caption">
            <label>Team</label>
            <label>{metrics[metric]}</label>
          </div>
          {ranked.slice(0, 7).map((r, i) => (
            <div className="rank" key={r.team}>
              <small>{i + 1}</small>
              <b>{names[r.team]}</b>
              <span>{fmt(r[metric], metric)}</span>
            </div>
          ))}
        </section>
      </div>
      <details>
        <summary>How the stats are calculated</summary>
        <p>
          Player cards show total yards. Team offense combines rushing and net
          passing yards, including sacks. Rankings use per-game averages for
          yardage. Each chart point shows one game. Lines connect games across
          bye weeks.
        </p>
        <p>
          EPA is the change in expected points from a play. Success rate is the
          share of plays with positive EPA. Both use run and pass plays with
          valid EPA, excluding kneels and spikes. Season rates weight every
          qualifying play equally.
        </p>
      </details>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
