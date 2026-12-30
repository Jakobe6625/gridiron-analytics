# Forecast accuracy and player sensitivity

Open **Matchups** and scroll below the player projections. The two views use separate datasets. Neither feeds a projection or changes the model accuracy tracker.

## Forecast accuracy

Choose wind, temperature or precipitation. Open **Game observations** to audit forecast and report pairs, with actual lead time measured from retrieval. The first number in each game label is the week, followed by away and home teams.

The 2026 tracker scores completed outdoor games. Each scheduled fixture must match the archived date, local start time, away team, home team, venue and UTC kickoff. For each cutoff (7 days, 72, 24, 6 and 1 hours), take the latest record available by that instant. Exclude forecasts retrieved more than six hours before the cutoff, equivalent to two collection intervals. Older snapshots cannot fill a later window indefinitely. No forecast is reconstructed from observations. Use **Same games** to restrict the final three windows to their intersection for the chosen field.

- MAE averages absolute errors. RMSE squares errors before averaging and taking the square root. Lower values indicate smaller errors. Bias averages forecast minus observed, so positive values indicate overestimates.
- For precipitation, compare the hourly probability with explicit rain or snow/mix versus clear/fair reports. Other descriptions remain ungraded. Brier score is the mean squared difference between probability on a 0–1 scale and a binary outcome. Zero is best. Correct counts use a 50% threshold. Game descriptions have limited timing information and are only a proxy for precipitation during that hour.
- Report fields are scored separately. Missing or disputed observations do not count. Forecast windows can contain different games or share a snapshot. Counts across windows must never be added to estimate independent games.

Through Week 16, 2026, wind MAE was 2.13 mph (6 games) at 24h, 1.57 (7) at 6h and 1.90 (4) at 1h. Only two games qualified at all three cutoffs. There were no qualifying 7-day or 72-hour forecasts. Precipitation had one distinct qualifying game, reported clear. These samples are too small to rank forecast windows.

## Sensitivity

Choose a position, statistic, period, team and optionally a player. Expand a condition for year-by-year differences. The default uses 2015–2026 outdoor regular-season games. The five contrasts and exclusions follow the [league study](README.md). An individual player-season needs valid observations on both sides for the chosen metric. A team filter restricts both sides to that team. A traded player can contribute across teams when all teams are selected.

For counting stats, each exposed appearance receives the same player's average in comparison games that season as a baseline. For completion and field goal percentages, weight the comparison rate by exposed attempts instead. The displayed difference is observed minus matched baseline, in percentage points for rates. Counts beside each comparison are distinct games, while expanded rows show the player games or attempts behind the averages. Games with multiple players share weather. Small samples, selection, opponents, injuries and usage can all affect the estimates.

- QB requires a pass attempt and uses individual gross passing yards. The league study uses team net passing yards. These quantities are different.
- RB, WR, TE and defensive stats use recorded nflverse weekly rows. Missing appearances are never padded with zeroes. Defense pools defensive line, linebackers and defensive backs. Recorded solo tackles exclude assists.
- K uses field goal distance lists under 40, 40–49 and 50+ yards. Blocks count as attempts. Incomplete distance totals are excluded.

Through Week 16, 127 quarterbacks contributed 449 matched high-wind appearances across 199 games. Their mean passing yardage was 195.70 versus a matched 212.24, a difference of −16.54 yards. This is an association with observed wind. It does not establish an individual penalty or a gain in projection accuracy.

## Reproduction

The checked-in JSON supports offline use. Run from the repository root with the project requirements.

```sh
python -m pytest test_weather_review.py
node --test frontend/weatherReview.test.mjs
npm --prefix frontend run build:pages
```

The NFL refresh runs `python weather_review.py` after updating the schedule and history. It reads the [forecast archive](forecasts/2026.jsonl) and current nflverse player parquet file and writes `frontend/public/weather/review.json`. To rebuild the six historical position files as well, run `python weather_review.py --full` with player data in `data/<season>/players.parquet` for 2015–2026. The existing profile archive export caches those files. Use `--current PATH` to supply a different current-season parquet file. Only the selected position's historical file loads when opening Sensitivity.

Forecasts come from [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Forecasts are sampled near kickoff and paired with [nflverse](https://github.com/nflverse/nflverse-data) observations.
