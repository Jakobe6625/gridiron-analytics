# Defensive projection results

This snapshot includes 2024, 2025 and 2026 through Week 15. Reproduce
the tables with `node defense-report.mjs`. Each cell shows **MAE / RMSE**
in units of the stat. MAE measures the average absolute miss. RMSE
penalizes large misses more. Lower is better. Winners use full precision.
Pooled scores weight each eligible observation equally. These are historical
replays using published logs, not archived picks. A small lead may be noise.

- All models require at least three previous recorded games that season
  and positive prior production for the stat. This excludes first occurrences.
  The same eligible rows are scored for each model.
- For each upcoming game, Average uses credits per appearance. Matchup
  adjusts that rate by the opponent's prior credits conceded relative to
  the league, shrinking halfway toward neutral and capping the factor at
  0.75–1.25. Trend applies that adjustment to an equal blend of the season
  and last three appearances. No target-week results enter the predictions.
- Single games count recorded zeroes and fractional sacks. Byes, missing
  appearances and a different team from the last appearance are excluded.
  Only finished weeks count. Log coverage may differ from actual snaps.
- Season totals use results through Week 9 plus unrounded projections for
  the remaining schedule with rates fixed at that cutoff. Final credits
  across all teams include later trades. Players who miss the rest of the
  year remain in the sample. Only complete regular seasons qualify.

### Single game

| Season | Statistic | N | Average | Matchup | Trend | Lowest MAE | Lowest RMSE |
|---|---|---:|---:|---:|---:|---|---|
| Pooled | Solo tackles | 26171 | 0.98224 / 1.39498 | 0.98301 / 1.39510 | 0.99101 / 1.41017 | Average | Average |
| Pooled | Sacks | 9460 | 0.35969 / 0.49955 | 0.35636 / 0.49712 | 0.35837 / 0.50993 | Matchup | Matchup |
| Pooled | Interceptions | 4411 | 0.24256 / 0.34075 | 0.24058 / 0.34057 | 0.24363 / 0.35301 | Matchup | Matchup |
| Pooled | Passes defended | 12461 | 0.47400 / 0.64029 | 0.47328 / 0.64002 | 0.47950 / 0.65526 | Matchup | Matchup |
| Pooled | Forced fumbles | 5308 | 0.19870 / 0.27076 | 0.19816 / 0.27279 | 0.19694 / 0.28453 | Trend | Average |
| Pooled | Tackles for loss | 13880 | 0.47736 / 0.62485 | 0.47552 / 0.62373 | 0.47747 / 0.63664 | Matchup | Matchup |
| Pooled | QB hits | 11926 | 0.55892 / 0.77929 | 0.55411 / 0.77329 | 0.55817 / 0.78711 | Matchup | Matchup |
| Pooled | Tackle assists | 22818 | 0.98551 / 1.35980 | 0.98548 / 1.35844 | 1.00004 / 1.37640 | Matchup | Matchup |
| 2024 | Solo tackles | 9101 | 0.99184 / 1.42380 | 0.99309 / 1.42535 | 1.00411 / 1.44444 | Average | Average |
| 2024 | Sacks | 3447 | 0.37056 / 0.50911 | 0.36652 / 0.50533 | 0.36620 / 0.51823 | Trend | Matchup |
| 2024 | Interceptions | 1611 | 0.23336 / 0.33065 | 0.23233 / 0.33011 | 0.23454 / 0.34332 | Matchup | Matchup |
| 2024 | Passes defended | 4518 | 0.45637 / 0.59957 | 0.45449 / 0.59800 | 0.45660 / 0.61121 | Matchup | Matchup |
| 2024 | Forced fumbles | 2058 | 0.19029 / 0.26162 | 0.18934 / 0.26307 | 0.18945 / 0.27633 | Matchup | Average |
| 2024 | Tackles for loss | 5061 | 0.47701 / 0.62938 | 0.47591 / 0.62897 | 0.47783 / 0.64253 | Matchup | Matchup |
| 2024 | QB hits | 4255 | 0.54479 / 0.76437 | 0.53905 / 0.75412 | 0.54450 / 0.76861 | Matchup | Matchup |
| 2024 | Tackle assists | 7757 | 0.95948 / 1.31953 | 0.95902 / 1.31813 | 0.97200 / 1.33344 | Matchup | Matchup |
| 2025 | Solo tackles | 9621 | 0.97064 / 1.37119 | 0.97109 / 1.37041 | 0.97997 / 1.38841 | Average | Matchup |
| 2025 | Sacks | 3411 | 0.35202 / 0.49506 | 0.34764 / 0.49137 | 0.35069 / 0.50494 | Matchup | Matchup |
| 2025 | Interceptions | 1579 | 0.23700 / 0.33069 | 0.23414 / 0.33033 | 0.23958 / 0.34539 | Matchup | Matchup |
| 2025 | Passes defended | 4468 | 0.47799 / 0.64875 | 0.47738 / 0.64932 | 0.48564 / 0.66654 | Matchup | Average |
| 2025 | Forced fumbles | 1756 | 0.18821 / 0.25871 | 0.18886 / 0.26259 | 0.19145 / 0.27691 | Average | Average |
| 2025 | Tackles for loss | 5078 | 0.47026 / 0.61463 | 0.46811 / 0.61288 | 0.46908 / 0.62618 | Matchup | Matchup |
| 2025 | QB hits | 4235 | 0.56972 / 0.79714 | 0.56329 / 0.79138 | 0.56499 / 0.80461 | Matchup | Matchup |
| 2025 | Tackle assists | 8422 | 0.99151 / 1.38295 | 0.99256 / 1.38247 | 1.01201 / 1.40081 | Average | Matchup |
| 2026 W15 | Solo tackles | 7449 | 0.98549 / 1.38986 | 0.98608 / 1.38932 | 0.98925 / 1.39561 | Average | Matchup |
| 2026 W15 | Sacks | 2602 | 0.35536 / 0.49257 | 0.35435 / 0.49365 | 0.35807 / 0.50534 | Matchup | Average |
| 2026 W15 | Interceptions | 1221 | 0.26189 / 0.36579 | 0.25980 / 0.36623 | 0.26086 / 0.37468 | Matchup | Average |
| 2026 W15 | Passes defended | 3475 | 0.49181 / 0.67941 | 0.49243 / 0.67961 | 0.50138 / 0.69478 | Average | Average |
| 2026 W15 | Forced fumbles | 1494 | 0.22261 / 0.29582 | 0.22126 / 0.29667 | 0.21371 / 0.30384 | Trend | Average |
| 2026 W15 | Tackles for loss | 3741 | 0.48747 / 0.63242 | 0.48503 / 0.63119 | 0.48837 / 0.64268 | Matchup | Matchup |
| 2026 W15 | QB hits | 3436 | 0.56311 / 0.77532 | 0.56143 / 0.77418 | 0.56670 / 0.78795 | Matchup | Matchup |
| 2026 W15 | Tackle assists | 6639 | 1.00830 / 1.37642 | 1.00742 / 1.37399 | 1.01763 / 1.39444 | Matchup | Matchup |

### Season total

| Season | Statistic | N | Average | Matchup | Trend | Lowest MAE | Lowest RMSE |
|---|---|---:|---:|---:|---:|---|---|
| Pooled | Solo tackles | 1909 | 5.64233 / 8.36256 | 5.64341 / 8.36401 | 5.75416 / 8.48901 | Average | Average |
| Pooled | Sacks | 637 | 1.68075 / 2.23033 | 1.66258 / 2.20728 | 1.78767 / 2.40512 | Matchup | Matchup |
| Pooled | Interceptions | 264 | 1.27761 / 1.61134 | 1.27267 / 1.60041 | 1.36402 / 1.74994 | Matchup | Matchup |
| Pooled | Passes defended | 815 | 2.09418 / 2.79745 | 2.08140 / 2.76815 | 2.17857 / 2.92389 | Matchup | Matchup |
| Pooled | Forced fumbles | 321 | 1.29203 / 1.52377 | 1.28696 / 1.51652 | 1.33525 / 1.65403 | Matchup | Matchup |
| Pooled | Tackles for loss | 958 | 2.11560 / 2.78472 | 2.12135 / 2.79702 | 2.23773 / 3.01610 | Average | Average |
| Pooled | QB hits | 803 | 2.73104 / 3.71026 | 2.70577 / 3.66357 | 2.85689 / 3.92005 | Matchup | Matchup |
| Pooled | Tackle assists | 1669 | 4.98218 / 6.96496 | 4.99639 / 6.97998 | 5.27947 / 7.36386 | Average | Average |
| 2024 | Solo tackles | 944 | 5.67127 / 8.64457 | 5.67841 / 8.65871 | 5.83615 / 8.83079 | Average | Average |
| 2024 | Sacks | 328 | 1.69398 / 2.22363 | 1.68270 / 2.20181 | 1.75636 / 2.33083 | Matchup | Matchup |
| 2024 | Interceptions | 135 | 1.31715 / 1.64790 | 1.32532 / 1.65799 | 1.35682 / 1.72783 | Average | Average |
| 2024 | Passes defended | 417 | 2.04127 / 2.73216 | 2.02764 / 2.70442 | 2.11821 / 2.78368 | Matchup | Matchup |
| 2024 | Forced fumbles | 177 | 1.25618 / 1.46558 | 1.23943 / 1.44888 | 1.30728 / 1.63302 | Matchup | Matchup |
| 2024 | Tackles for loss | 493 | 2.12883 / 2.71107 | 2.13272 / 2.71499 | 2.20942 / 2.88744 | Average | Average |
| 2024 | QB hits | 412 | 2.70301 / 3.73254 | 2.66640 / 3.66360 | 2.82198 / 3.98103 | Matchup | Matchup |
| 2024 | Tackle assists | 815 | 4.98761 / 6.99178 | 4.99682 / 6.99561 | 5.20698 / 7.34641 | Average | Average |
| 2025 | Solo tackles | 965 | 5.61402 / 8.07716 | 5.60917 / 8.06532 | 5.67396 / 8.14081 | Matchup | Matchup |
| 2025 | Sacks | 309 | 1.66670 / 2.23743 | 1.64123 / 2.21307 | 1.82091 / 2.48155 | Matchup | Matchup |
| 2025 | Interceptions | 129 | 1.23623 / 1.57217 | 1.21757 / 1.53784 | 1.37156 / 1.77279 | Matchup | Matchup |
| 2025 | Passes defended | 398 | 2.14961 / 2.86425 | 2.13772 / 2.83339 | 2.24182 / 3.06392 | Matchup | Matchup |
| 2025 | Forced fumbles | 144 | 1.33610 / 1.59239 | 1.34538 / 1.59574 | 1.36963 / 1.67951 | Average | Average |
| 2025 | Tackles for loss | 465 | 2.10157 / 2.86074 | 2.10930 / 2.88143 | 2.26775 / 3.14676 | Average | Average |
| 2025 | QB hits | 391 | 2.76059 / 3.68664 | 2.74726 / 3.66355 | 2.89367 / 3.85476 | Matchup | Matchup |
| 2025 | Tackle assists | 854 | 4.97700 / 6.93927 | 4.99599 / 6.96502 | 5.34865 / 7.38048 | Average | Average |
