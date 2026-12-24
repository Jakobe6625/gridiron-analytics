import { Mode, Cutoff, OffensiveHistory } from "./Forecasts.jsx";
import { Defense } from "./Defense.jsx";
import { measures, format } from "./defense.mjs";
import Accuracy, { Scoreboard } from "./Accuracy.jsx";
import News from "./News.jsx";
import Comparison from "./Comparison.jsx";
import { compare } from "./projection.mjs";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import y2024 from "./seasons/2024.json";
import y2025 from "./seasons/2025.json";
import y2026 from "./seasons/2026.json";

const Matchups = React.lazy(() => import("./Matchups.jsx"));

const feed =
  "https://raw.githubusercontent.com/Jakobe6625/gridiron-analytics/refs/heads/main/frontend/seasons/2026.json";

import "./style.css";
import Profiles from "./Profiles.jsx";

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
const colors = ["var(--series1)", "var(--series2)", "var(--series3)"];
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

const teamColors = {
  ARI: "#a40227",
  ATL: "#a71930",
  BAL: "#29126f",
  BUF: "#00338d",
  CAR: "#0085ca",
  CHI: "#0b1c3a",
  CIN: "#fb4f14",
  CLE: "#472a08",
  DAL: "#002a5c",
  DEN: "#0a2343",
  DET: "#0076b6",
  GB: "#204e32",
  HOU: "#021018",
  IND: "#003b75",
  JAX: "#007487",
  KC: "#e31837",
  LV: "#000000",
  LAC: "#0080c6",
  LA: "#003594",
  MIA: "#008e97",
  MIN: "#4f2683",
  NE: "#002a5c",
  NO: "#d3bc8d",
  NYG: "#003c7f",
  NYJ: "#115740",
  PHI: "#06424d",
  PIT: "#000000",
  SF: "#aa0000",
  SEA: "#002a5c",
  TB: "#bd1c36",
  TEN: "#4495d2",
  WAS: "#5a1414",
};
function Logo({ team, large = false }) {
  const [failed, setFailed] = useState(false);
  const code = ({ LA: "LAR", WAS: "WSH" }[team] || team).toLowerCase();
  const path = "/i/teamlogos/nfl/500/" + code + ".png";
  if (failed || !teamColors[team])
    return <span className={large ? "crest" : "badge"}>{team}</span>;
  return (
    <img
      className={large ? "crest" : "badge"}
      alt=""
      width={large ? 132 : 30}
      height={large ? 132 : 30}
      decoding="async"
      src={
        "https://a.espncdn.com/combiner/i?img=" +
        path +
        "&w=" +
        (large ? 288 : 72) +
        "&h=" +
        (large ? 288 : 72)
      }
      onError={(e) => {
        if (e.currentTarget.src.includes("combiner"))
          e.currentTarget.src = "https://a.espncdn.com" + path;
        else setFailed(true);
      }}
    />
  );
}
function Chart({ selected, metric, post, defensive, week }) {
  const [hover, setHover] = useState(null);
  const weeks = Array.from(
    { length: post ? 4 : 18 },
    (_, i) => i + (post ? 19 : 1),
  );
  const values = selected.flatMap((t) => t.games.map((g) => g[metric]));
  const scale =
    metric === "epa"
      ? 0.1
      : metric === "success"
        ? 5
        : ["sacks", "picks"].includes(metric)
          ? 1
          : 25;
  const low = Math.floor(Math.min(...values) / scale) * scale;
  const step =
    Math.max(1, Math.ceil((Math.max(...values) - low) / 4 / scale)) * scale;
  const x = (w) => 54 + ((w - weeks[0]) * 584) / (weeks.length - 1);
  const y = (v) => 230 - ((v - low) * 51) / step;
  return (
    <div
      className="plot"
      tabIndex={0}
      aria-label="Use left and right arrows to inspect weekly values"
      onBlur={() => setHover(null)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setHover(null);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          setHover(
            Math.min(
              weeks.at(-1),
              Math.max(
                weeks[0],
                (hover ?? weeks[0] - 1) + (e.key === "ArrowRight" ? 1 : -1),
              ),
            ),
          );
        }
      }}
      onMouseLeave={() => setHover(null)}
    >
      <svg
        viewBox="-16 0 676 270"
        role="img"
        aria-label={(defensive ? measures : metrics)[metric] + " by week"}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <text
              x="47"
              y={230 - 51 * i}
              dominantBaseline="middle"
              textAnchor="end"
            >
              {+(low + i * step).toFixed(2)}
              {metric === "success" ? "%" : ""}
            </text>
            <line
              x1="54"
              x2="638"
              y1={230 - 51 * i}
              y2={230 - 51 * i}
              stroke="var(--grid)"
              strokeDasharray="4 3"
            />
          </g>
        ))}
        {weeks.map((w, i) => (
          <text key={w} textAnchor="middle" x={x(w)} y="256">
            {post ? ["WC", "DIV", "CONF", "SB"][i] : w}
          </text>
        ))}
        {week && (
          <line
            x1={x(+week)}
            x2={x(+week)}
            y1="18"
            y2="235"
            stroke="var(--muted)"
            strokeDasharray="4 3"
            strokeWidth="2"
          />
        )}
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
                stroke="var(--surface)"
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
        <aside
          aria-live="polite"
          style={{ left: Math.min(58, x(hover) / 6.6) + "%" }}
        >
          Week {hover}
          {selected.map((t) => {
            const g = t.games.find((g) => g.week === hover);
            return (
              <div key={t.team}>
                {t.team}{" "}
                {g
                  ? "vs " +
                    g.opponent_team +
                    "   " +
                    (defensive ? format : fmt)(g[metric], metric)
                  : " — No game"}
              </div>
            );
          })}
        </aside>
      )}
    </div>
  );
}
function ThemePicker() {
  const root = document.documentElement;
  const [mode, setMode] = useState(root.dataset.preference);
  React.useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      root.dataset.preference = mode;
      root.dataset.theme =
        mode === "system" ? (system.matches ? "dark" : "light") : mode;
    }
    apply();
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [mode]);
  function choose(event) {
    const next = event.target.value;
    setMode(next);
    try {
      localStorage.setItem("gridiron-theme", next);
    } catch {
      // The choice still works for this visit when storage is disabled.
    }
  }
  return (
    <div className="themePicker" title={"Theme · " + mode}>
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {mode === "system" ? (
          <>
            <rect x="2" y="3" width="20" height="14" rx="2" />
            <path d="M12 17v4M7 21h10" />
          </>
        ) : mode === "dark" ? (
          <path d="M21 14A9.5 9.5 0 0 1 10 3a9.4 9.4 0 1 0 11 11Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" />
          </>
        )}
      </svg>
      <select aria-label="Theme" value={mode} onChange={choose}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  );
}
function App() {
  const [menu, toggle] = useState(false);
  const [status, report] = useState("Checking for updates");
  const [metric, change] = useState("yards");
  const [cat, choose] = useState("passing");
  const [year, setYear] = useState("2026");
  const [seasons, setSeasons] = useState({
    2024: y2024,
    2025: y2025,
    2026: y2026,
  });
  const season = seasons[year];
  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const current = year === "2026";
    const initial = { 2024: y2024, 2025: y2025, 2026: y2026 }[year];
    const api = import.meta.env.VITE_API_ORIGIN;
    const read = async (url, ms) => {
      const response = await fetch(url, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(ms)]),
      });
      if (!response.ok) throw Error("Feed unavailable");
      const next = await response.json();
      if (
        !Object.keys(initial).every(
          (k) => next[k]?.teams?.length >= initial[k].teams.length,
        ) ||
        !Object.values(next).every(
          (part) => part.players?.length && part.teams?.length >= 2,
        ) ||
        (current &&
          !(
            next.REG.defense &&
            next.REG.remaining &&
            next.REG.players.every(
              (p) =>
                p.games > 0 &&
                p.latestTeam &&
                p.recent?.length === Math.min(3, p.games),
            )
          ))
      )
        throw Error("Incomplete season");
      return next;
    };
    async function update() {
      report("Checking for updates");
      let next, source;
      if (api) {
        try {
          next = await read(api + "/api/dashboard/" + year, 75000);
          source = "Live API · PostgreSQL";
        } catch {}
      }
      if (!next && active && current) {
        try {
          next = await read(feed, 12000);
          source = api
            ? "API unavailable · Latest snapshot loaded"
            : "Latest snapshot loaded";
        } catch {}
      }
      if (!active) return;
      if (next) setSeasons((prev) => ({ ...prev, [year]: next }));
      report(
        source ||
          (current || api
            ? "Update unavailable · Saved stats shown"
            : "Archived season"),
      );
    }
    update();
    return () => {
      active = false;
      controller.abort();
    };
  }, [year]);
  const [page, setPage] = useState(
      location.hash === "#matchups" ? "Matchups" : "Overview",
    ),
    [phase, setPhase] = useState("REG");
  const [picks, select] = useState([]);
  const [defensive, setSide] = useState(false);
  const [filters, update] = useState({
    week: "",
    club: "",
    position: "",
    stat: 0,
    metric: "epa",
  });
  const games = season[phase].teams;
  const [profile, setProfile] = useState(null);
  function openPlayer(r) {
    setProfile({
      name: r.name,
      id: r.id,
      stat: r.stat,
      cutoff: r.cutoff,
      query: r.query,
      year: Number(year),
      phase: r.phase || phase,
      cat: r.category || cat[0].toUpperCase() + cat.slice(1),
    });
    go("Profiles");
  }
  function go(next) {
    if (next === "Matchups" || location.hash === "#matchups") {
      window.history.replaceState(
        null,
        "",
        location.pathname +
          location.search +
          (next === "Matchups" ? "#matchups" : ""),
      );
    }
    setPage(next);
    toggle(false);
    window.scrollTo(0, 0);
  }
  React.useEffect(() => {
    document.title = page + " | NFL " + year + " | Gridiron Analytics";
  }, [page, year]);
  return (
    <>
      <header
        onKeyDown={(e) => {
          if (e.key === "Escape") toggle(false);
        }}
      >
        <div className="wrap row">
          <button
            className="brand"
            aria-label="Gridiron Analytics home"
            onClick={() => go("Overview")}
          >
            <strong>
              <svg width="35" height="35" viewBox="0 0 36 36">
                <path
                  fill="#52e0b3"
                  d="M10 3H35L31 10H14L8 26H20L22 21H15L18 15H32L25 33H0Z"
                />
              </svg>
              Gridiron <span>Analytics</span>
            </strong>
          </button>
          <button
            className="menu"
            aria-label="Menu"
            aria-controls="navigation"
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            {menu ? "×" : "☰"}
          </button>
          <nav id="navigation" className={menu ? "open" : ""}>
            {[
              "Overview",
              "Matchups",
              "Teams",
              "Players",
              "Profiles",
              "Accuracy",
              "News",
            ].map((p) => (
              <button
                key={p}
                aria-current={page === p ? "page" : undefined}
                className={page === p ? "active" : ""}
                onClick={() => {
                  setProfile(null);
                  go(p);
                }}
              >
                {p}
              </button>
            ))}
          </nav>
          {page !== "News" && page !== "Profiles" && (
            <select
              className="year"
              aria-label="NFL season"
              value={year}
              onChange={(e) => {
                update((prev) => ({
                  ...prev,
                  week: "",
                  club: "",
                  position: "",
                }));
                select([]);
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
          )}
          <ThemePicker />
        </div>
      </header>
      <main className="wrap">
        {page === "Matchups" ? (
          <React.Suspense fallback={<p role="status">Loading matchups…</p>}>
            <Matchups
              key={year}
              year={year}
              season={season.REG}
              Logo={Logo}
              names={names}
              colors={teamColors}
              openPlayer={openPlayer}
            />
          </React.Suspense>
        ) : page === "Profiles" ? (
          <Profiles
            key={profile?.name || profile?.query || "directory"}
            initial={profile}
            seasons={seasons}
            Logo={Logo}
            names={names}
            colors={teamColors}
            back={() => go("Players")}
          />
        ) : page === "News" ? (
          <News />
        ) : page === "Accuracy" ? (
          <Accuracy
            year={year}
            initialCategory={cat}
            seasons={seasons}
            defensive={defensive}
            setSide={setSide}
            initialStat={filters.stat}
          />
        ) : (
          <>
            {" "}
            <div className="row title">
              <div>
                <h1>
                  {page === "Overview"
                    ? "League overview"
                    : page === "Players"
                      ? "Player leaders"
                      : "Team rankings"}
                </h1>
                <div className="meta">
                  {year} NFL · {games.length / 2} games · Through week{" "}
                  {Math.max(...games.map((g) => g.week))}
                </div>
              </div>
              <div className="switch" role="group" aria-label="Unit">
                <button
                  aria-pressed={!defensive}
                  onClick={() => setSide(false)}
                >
                  Offense
                </button>
                <button aria-pressed={defensive} onClick={() => setSide(true)}>
                  Defense
                </button>
              </div>
              <div className="switch">
                {["REG", "POST"].map((p) => (
                  <button
                    key={p}
                    disabled={!season[p]}
                    title={
                      season[p] ? undefined : "No playoff games available yet"
                    }
                    aria-pressed={phase === p}
                    onClick={() => {
                      setPhase(p);
                      select([]);
                      update((prev) => ({
                        ...prev,
                        week: "",
                        club: "",
                        position: "",
                      }));
                    }}
                  >
                    {p === "REG" ? "Regular season" : "Playoffs"}
                  </button>
                ))}
              </div>
            </div>
            {defensive ? (
              <Defense
                key={year + phase + page}
                {...{
                  year,
                  phase,
                  teams: games,
                  season: season[phase],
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
                }}
              />
            ) : (
              <Dashboard
                year={year}
                picks={picks}
                select={select}
                season={season}
                metric={metric}
                change={change}
                cat={cat}
                choose={choose}
                key={year + phase + page + games.length}
                page={page}
                phase={phase}
                openPlayer={openPlayer}
                go={go}
              />
            )}
          </>
        )}{" "}
        <footer>
          <div className="row">
            <b>© {new Date().getFullYear()} Gridiron Analytics</b>
            {page !== "News" && page !== "Accuracy" && page !== "Profiles" && (
              <span
                role="status"
                className={status.includes("unavailable") ? "warn" : "health"}
              >
                {status}
              </span>
            )}
            <div className="links">
              <a href="https://github.com/nflverse/nflverse-data">
                Data source ↗
              </a>
              <a href="https://github.com/Jakobe6625/gridiron-analytics">
                GitHub ↗
              </a>
              <a href="mailto:humphreyjakobe25@gmail.com?subject=Gridiron%20Analytics%20issue">
                Report an issue ↗
              </a>
            </div>
          </div>
          <small>
            Independent project. Team marks belong to their respective owners.
            Logos via ESPN.
          </small>
        </footer>
      </main>
    </>
  );
}
function Weekly({
  ranked,
  phase,
  metric,
  defensive = false,
  club = "",
  picks,
  select,
  week,
}) {
  const pool = ranked.map((t) => t.team);
  const ids = [
    ...new Set([club, ...picks, ...pool].filter((id) => pool.includes(id))),
  ].slice(0, 3);
  const selected = ids.map((id) => ranked.find((t) => t.team === id));
  return (
    <>
      {" "}
      <div className="legend">
        {selected.map((t, i) => (
          <div key={i}>
            <i style={{ background: colors[i] }} />
            <Logo key={t.team} team={t.team} />
            <select
              aria-label={"Compare team " + (i + 1)}
              value={t.team}
              disabled={t.team === club}
              onChange={(e) =>
                select(ids.map((v, j) => (i === j ? e.target.value : v)))
              }
            >
              {Object.keys(names)
                .filter((id) => ranked.some((r) => r.team === id))
                .map((id) => (
                  <option key={id} disabled={ids.includes(id) && id !== t.team}>
                    {id}
                  </option>
                ))}
            </select>
          </div>
        ))}
      </div>
      <Chart
        week={week}
        defensive={defensive}
        selected={selected}
        metric={metric}
        post={phase === "POST"}
      />
    </>
  );
}
function Dashboard({
  picks,
  select,
  year,
  metric,
  change,
  cat,
  choose,
  season,
  phase,
  page,
  go,
  openPlayer,
}) {
  const { teams, players } = season[phase];
  const [showPace, setPace] = useState(false);
  const current = teams.length < 544;
  const [cutoff, changeCutoff] = useState(current ? "" : "9");
  const [sort, setSort] = useState("total");
  const [query, search] = useState("");
  const ranked = summarize(teams).sort((a, b) => b[metric] - a[metric]);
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
      placeholder={
        page === "Teams" ? "Search teams" : "Search players or teams"
      }
      type="search"
      value={query}
      onChange={(e) => search(e.target.value)}
    />
  );
  const match = (s) => s.toLowerCase().includes(query.toLowerCase().trim());
  if (page !== "Overview") {
    const isTeam = page === "Teams";
    const played = new Map(ranked.map((t) => [t.team, t.games.length]));
    const available = !isTeam && phase === "REG";
    const pace = available && showPace;
    const rows =
      pace && !cutoff
        ? order(cat)
            .map((p) => compare(p, cat, played, season[phase]))
            .sort((a, b) => b.yards[sort] - a.yards[sort])
        : isTeam
          ? ranked
          : order(cat);
    const list = rows
      .map((r, i) => ({ ...r, rank: i + 1 }))
      .filter((r) => match([r.team, r.name, names[r.team]].join(" ")));
    return (
      <section>
        <div className="row tools">
          {available && <Mode pace={pace} setPace={setPace} />}
          {pace && (
            <Cutoff
              season={season.REG}
              week={cutoff}
              change={changeCutoff}
              latest={current}
            />
          )}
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
        {!isTeam && (
          <button
            className="profileLink"
            onClick={() => openPlayer({ query: query.trim() })}
          >
            {query.trim()
              ? "Search all profiles for “" + query.trim() + "”"
              : "Browse all player profiles"}{" "}
            →
          </button>
        )}
        {isTeam || phase === "REG" ? null : (
          <small>Season projections are available under Regular season.</small>
        )}
        {pace && cutoff ? (
          <OffensiveHistory
            {...{ year, cat, week: cutoff, query, openPlayer, Logo, names }}
          />
        ) : pace ? (
          <Comparison
            {...{ list, cat, names, Logo, sort, setSort, openPlayer }}
          />
        ) : (
          <div className="scroll">
            <table className={isTeam ? "teams" : "players"}>
              <thead>
                <tr>
                  {(isTeam
                    ? ["#", "Team", "GP", ...Object.values(metrics)]
                    : ["#", "Player", "Team", "Yards", "TD"]
                  ).map((h) => (
                    <th
                      key={h}
                      className={h === metrics[metric] ? "current" : ""}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.rank}>
                    <td>{r.rank}</td>
                    <td>
                      <div className="entity">
                        <Logo team={r.team.split("/").at(-1)} />
                        <span>
                          {isTeam ? (
                            names[r.team]
                          ) : (
                            <button
                              className="profileLink"
                              onClick={() => openPlayer(r)}
                            >
                              {r.name}
                            </button>
                          )}
                          {!isTeam && (
                            <small className="mobileTeam">{r.team}</small>
                          )}
                        </span>
                      </div>
                    </td>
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
        )}
      </section>
    );
  }
  return (
    <>
      <div className="cards">
        {categories.map((k) => {
          const p = order(k)[0];
          return (
            <button
              key={k}
              className="card"
              style={{ "--club": teamColors[p.team] }}
              onClick={() => {
                choose(k);
                go("Players");
              }}
            >
              <span className="eyebrow">{k} yards</span>
              <h2>{p[k + "_yards"].toLocaleString("en-US")}</h2>
              <b>{p.name}</b>
              <small>{names[p.team] || p.team}</small>
              <Logo large team={p.team} />
            </button>
          );
        })}
      </div>
      <div className="columns">
        <section>
          <div className="row">
            <h3>Weekly offense</h3>
            {dropdown}
          </div>
          <Weekly
            picks={picks}
            select={select}
            ranked={ranked}
            phase={phase}
            metric={metric}
          />
          <small>
            {phase === "POST" ? "Playoff round" : "Week"} · Select a team above
            to change the comparison.
          </small>
        </section>
        <section>
          <div className="row">
            <h3>Top offenses</h3>
            <button className="link" onClick={() => go("Teams")}>
              Rankings →
            </button>
          </div>
          <div className="row caption">
            <label>Team</label>
            <label>{metrics[metric]}</label>
          </div>
          {ranked.slice(0, 8).map((r, i) => (
            <div className="rank" key={r.team}>
              <small>{i + 1}</small>
              <Logo key={r.team} team={r.team} />
              <b>{names[r.team]}</b>
              <span>{fmt(r[metric], metric)}</span>
            </div>
          ))}
        </section>
      </div>
      <div className="columns insights">
        <section className="leaders">
          <div className="row">
            <h3>Player leaders</h3>
            <select
              aria-label="Leaderboard category"
              value={cat}
              onChange={(e) => choose(e.target.value)}
            >
              {categories.map((k) => (
                <option key={k} value={k}>
                  {k[0].toUpperCase() + k.slice(1)}
                </option>
              ))}
            </select>
            <button className="link" onClick={() => go("Players")}>
              All players →
            </button>
          </div>
          <table className="players">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th>Team</th>
                <th>Yards</th>
                <th>TD</th>
              </tr>
            </thead>
            <tbody>
              {order(cat)
                .slice(0, 9)
                .map((p, i) => (
                  <tr key={p.id || p.name + p.team + i}>
                    <td>{i + 1}</td>
                    <td>
                      <div className="entity">
                        <Logo team={p.team.split("/").at(-1)} />
                        <button
                          className="profileLink"
                          onClick={() => openPlayer(p)}
                        >
                          {p.name}
                          <small className="mobileTeam">{p.team}</small>
                        </button>
                      </div>
                    </td>
                    <td>{p.team}</td>
                    <td>{p[cat + "_yards"].toLocaleString("en-US")}</td>
                    <td>{p[cat + "_tds"]}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
        <Scoreboard
          key={year}
          year={year}
          category={cat}
          open={() => go("Accuracy")}
        />
        <News onExpand={() => go("News")} />
      </div>
      <details>
        <summary>How the stats are calculated</summary>
        <p>
          Player leaders show total yards. Team offense combines rushing and net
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
