# V4 Wind • 2026 prospective trial

Under Matchups, open a 2026 regular-season game and scroll to **V4 Wind**. Each row shows the archived weekly Average, Matchup and Trend baselines, the experimental change and the resulting QB passing yards. The existing live estimates elsewhere can refresh after those weekly baselines were saved. Neither their formulas nor their accuracy tracker is changed. This experiment does not affect season totals, touchdowns, rushing, receiving or defense.

## Calibration and assumptions

Version `wind-1` is fixed before the first prospective result. Training uses the 2024 and 2025 weekly accuracy rows, matched to nflverse QB logs with an attempt in outdoor regular-season games reporting at least 15 mph. Within each game, average Trend minus actual across those quarterbacks, then weight games equally. Across 62 appearances in 31 games the average overprediction was 27.52 yards. This is a small observational sample. It includes differences in opponents, personnel and playing time. It does not establish a causal wind penalty.

The trial shrinks positive overprediction by multiplying it by games / (games + 30), giving 13.98 yards. The following settings are experimental design choices. They have not been optimized or validated.

- Use sustained Open-Meteo wind in mph. Weight is zero up to 10 mph, grows linearly to 1 at 20 mph and stays at 1 above that.
- At creation, multiply by the smaller of 1 and 24 divided by hours to kickoff. Give full weight to a forecast up to 3 hours old, then reduce linearly to zero at 12 hours. These weights are heuristics, not measured confidence probabilities.
- Subtract the weighted amount from Trend, capped at 10% of positive Trend. Missing, expired or invalid wind, a covered field or unknown roof leaves V4 equal to Trend. The browser also suppresses provisional adjustments after expiry or a roof change. Frozen predictions always retain their original assumptions.
- The calibration and weights are fixed for this trial. Start a separately versioned experiment before changing them. The 2026 results were considered in exploratory planning, so only later predictions actually saved before kickoff count as prospective evidence.

## Prediction lifecycle

The main branch kickoff workflow runs every three hours. It calls `python wind_trial.py` after forecast collection and can use the retained archive during a provider outage. A separate commit updates only [the trial artifact](../frontend/public/weather/v4.json). This script reads the original weekly locks, player profiles, schedule, observed conditions and [pregame archive](forecasts/2026.jsonl). Run it from a clean working copy to generate time-sensitive previews or record eligible locks locally. The live site checks the published trial feed with a bundled fallback.

1. Require an existing weekly lock with the same week, team and opponent, saved by prediction time. Include passing predictions for players listed as QBs. The underlying weekly tracker starts at Week 4 and requires three recorded appearances. Missing weekly locks leave a gap.
2. From seven days before kickoff, preview the latest forecast fetched and available at generation time. Require exact teams, local date and time, venue and UTC kickoff. No observed wind enters a 2026 prediction.
3. Freeze the first eligible run inside the final 24 hours and strictly before kickoff. Save all four forecasts, baseline and snapshot timestamps, forecast retrieval and availability, roof, adjustment weight and reason. Refreshes never overwrite a lock. Rescheduled fixtures require a new match. Late runs never reconstruct a missed prediction.
4. After the NFL refresh publishes final scores and profile logs, the next weather run grades uniquely matched 2026 regular-season player, team, opponent and week records with a pass attempt. Missing appearances stay ungraded. The trial does not identify starters.

## Reading the scorecard

Compare all four methods on the same graded player games. MAE is mean absolute error. RMSE weights large misses more heavily. Lower is better for both. Bias averages prediction minus actual, and Over counts positive errors. Score calculations use unrounded numbers. Displayed changes use the difference of the displayed two-decimal estimates.

**All** includes fallback games. **V4 changed Trend** isolates adjusted cases. The other filters use observed outdoor wind at or above 15 mph and below 15 mph after kickoff. Unknown or disputed observations cannot enter either wind group. Independent game counts matter because opposing QBs share weather. No ranking is claimed while outcomes accumulate. A useful signal would reduce errors against Trend and the other baselines out of sample without degrading ordinary conditions.

## Offline checks

```sh
python -m pytest test_wind_trial.py
node --test frontend/windTrial.test.mjs
npm --prefix frontend run build:pages
```

Sources include [nflverse](https://github.com/nflverse/nflverse-data) and [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for the forecast data. See the [archive methodology](README.md) for kickoff-hour selection and transformations.
