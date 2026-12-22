import { compare } from "./frontend/projection.mjs";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const categories = ["passing", "rushing", "receiving"];
const stats = categories.flatMap((c) => [c + "_yards", c + "_tds"]);

function forecasts(history, week) {
  const list = [];
  const played = new Map(
    Object.entries(week.remaining).map(([team, games]) => [
      team,
      17 - games.length,
    ]),
  );
  for (const [id, log] of history) {
    if (log.length < 3) continue;
    const last = log.at(-1);
    const team = last.team;
    if (!week.remaining[team].some((g) => g.week === week.week)) continue;
    const player = {
      latestTeam: team,
      games: log.length,
      recent: log.slice(-3),
    };
    for (const k of stats) player[k] = log.reduce((sum, r) => sum + r[k], 0);
    for (const cat of categories) {
      if (!player[cat + "_yards"] && !player[cat + "_tds"]) continue;
      const result = compare(player, cat, played, week);
      const g = result.schedule.find((g) => g.week === week.week);
      const values = (k) => [result[k].average, g[k].value, g[k].trend];
      list.push({
        id,
        name: last.player_display_name,
        team,
        opp: g.opponent,
        cat,
        week: week.week,
        yards: values("yards"),
        tds: values("tds"),
      });
    }
  }
  return list;
}

export function evaluate(weeks, locks = {}, now = new Date().toISOString()) {
  const history = new Map(),
    rows = [];
  for (const w of weeks) {
    if (w.week >= 4) {
      const locked = locks[w.week];
      const predictions = locked?.predictions ?? forecasts(history, w);
      // Only archive a full upcoming week with all prior games recorded.
      if (
        !locked &&
        !w.actual.length &&
        now.slice(0, 10) < w.firstDate &&
        predictions.length
      ) {
        locks[w.week] = { saved: now, predictions };
      }
      const actual = new Map(w.actual.map((p) => [p.player_id, p]));
      for (const p of predictions) {
        const a = actual.get(p.id);
        if (
          !a ||
          a.team !== p.team ||
          !w.remaining[p.team].some(
            (g) => g.week === w.week && g.opponent === p.opp,
          )
        )
          continue;
        rows.push({ ...p, actual: [a[p.cat + "_yards"], a[p.cat + "_tds"]] });
      }
    }
    for (const p of w.actual) {
      if (!history.has(p.player_id)) history.set(p.player_id, []);
      history.get(p.player_id).push(p);
    }
  }
  return { rows, locks };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  for (const year of process.argv.slice(2)) {
    const path = "frontend/public/accuracy/" + year + ".json";
    const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
    const previous = fs.existsSync(path) ? read(path) : { rows: [], locks: {} };
    const next = evaluate(
      read("data/" + year + "/history.json"),
      previous.locks,
    );
    if (!next.rows.length || next.rows.length < previous.rows.length)
      throw Error("Incomplete accuracy history");
    fs.mkdirSync("frontend/public/accuracy", { recursive: true });
    fs.writeFileSync(path, JSON.stringify(next));
    console.log(year, next.rows.length, Object.keys(next.locks));
  }
}
