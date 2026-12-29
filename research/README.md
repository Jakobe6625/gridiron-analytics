# Weather research

Open Matchups, scroll below the player projections and choose **League study**. The study describes historical games. None of the three projection models or their accuracy calculations reads these results.

## Findings through 2026 Week 16

Outdoor regular-season games, 2015–2026. Differences are net passing yards per team, relative to the comparison group in the same seasons.

| Condition | Comparison | Games in each group | Difference |
|---|---|---:|---:|
| Wind ≥15 mph | Under 15 mph | 199 / 1,753 | −16.7 |
| Below 32°F | 50–79°F | 85 / 1,186 | −21.5 |
| Heat ≥85°F | 50–79°F | 122 / 1,186 | −4.6 |
| Rain | Clear or fair | 152 / 792 | −31.0 |
| Snow or mix | Clear or fair | 19 / 462 | −51.0 |

In higher wind, teams averaged 210.7 net passing yards compared with 227.4. The approximate 95% interval for the difference was −25.7 to −7.7 yards. The difference was −15.9 in 2015–2023 and −19.6 in 2024–2026. Rush share rose 1.3 percentage points, while the rushing yardage difference of +3.8 had an interval from −1.2 to +8.8. Snow has only five recent games. These observations cannot establish causation or tell us whether a pregame forecast improves predictions.

[Comparison data](associations.csv) contains 12 metrics, five comparisons and three time periods. Each game contributes once. Counting stats average the two teams. Rates combine both teams' numerators and denominators within a game, then average across games. Rush share uses carries divided by carries plus pass attempts. Net passing deducts sack losses. Missing inputs and zero denominators exclude that metric.

For each metric, both groups need at least two games in the same season. Both means use the exposed group's season weights. The difference is exposed minus comparison, in percentage points for rates. Intervals use 1.96 standard errors from the weighted within-season sample variances and assume independent games. They are exploratory, especially for small groups. Repeated teams, venue, opponent, game script, overlapping weather and multiple comparisons can all affect interpretation.

## Coverage and provenance

The [season audit](coverage.csv) covers regular season and playoffs. Of 3,268 finals, 2,334 were outdoors, 924 covered and [10 excluded](excluded.json) because of roof or venue uncertainty. Historical teams use current franchise codes for relocations. Only the league study restricts comparisons to outdoor regular-season games.

The [nflverse](https://github.com/nflverse/nflverse-data) structured values are checked against explicitly labeled readings in game descriptions. Missing readings can be recovered, including zero. Disagreements retain both readings for audit and omit that field from analysis. Across outdoor games we recovered 292 winds and 295 temperatures. We set aside 291 disputed winds and 258 disputed temperatures. Seven winds and four temperatures remained unknown. Wind coverage in 2026 rose from 44 structured readings to 165 usable readings in 166 outdoor games. Report wording and missingness vary across seasons. Unreported precipitation never counts as clear weather.

## Forecast archive

[Pregame records](forecasts/2026.jsonl) begin in December 2026. Each line contains a fixture, forecast values, kickoff, fetch time, earliest documented availability and source. Historical Git snapshots use the commit time for availability. New snapshots use collection completion. The same fixture and fetch time can appear only once. For retrospective use, pass a timezone-aware cutoff to `forecast_archive.select`. It selects the latest available record by that cutoff, strictly before kickoff. Match date, time, teams and venue exactly. Rescheduling can leave unmatched records. A missing forecast stays missing. Historical observations cannot substitute for forecasts.

Forecast data from [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), selected around kickoff and processed into Fahrenheit, mph, precipitation probability and weather codes.

## Reproduce from the repository root

With the project Python requirements installed, regenerate the reports offline from the checked-in history and exclusions.

```sh
python weather_study.py
python -m pytest test_weather.py test_weather_research.py
node --test frontend/weather.test.mjs
```

To rebuild the source cache from nflverse, run the following. Upstream corrections may change results.

```sh
python weather_sources.py
python weather_history.py --cached 2015 2016 2017 2018 2019 2020 2021 2022 2023 2024 2025 2026
python weather_study.py
```

Run `python forecast_archive.py` in a full Git clone to recover committed snapshots. Run `python kickoff_weather.py` to fetch current forecasts. After merge, the kickoff workflow collects every three hours and the NFL refresh regenerates 2026 history and the study. Older seasons use the separate research cache and require no database migration.
