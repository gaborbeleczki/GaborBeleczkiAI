# Glossary

| Term | Meaning | Where in the lab |
|---|---|---|
| **Event data** | Human-tagged on-ball actions with location, outcome and qualifiers | L1 |
| **Freeze frame** | Positions of players at the instant of an event (all shots in StatsBomb; every event with 360) | L4 |
| **360 data** | StatsBomb's freeze frames for *every* event, limited to players visible on the broadcast | L4, L7 |
| **Tracking data** | x/y of all players and the ball at 10–25 Hz | L6 |
| **Broadcast tracking** | Tracking reconstructed from TV video by computer vision (SkillCorner, PFF) | doc 01 |
| **Possession (StatsBomb)** | A sequence of events while one team has control; `possession` id groups them | L2 |
| **Play pattern** | How a possession started: regular play, counter, corner, free kick, throw-in, goal kick… | L4 |
| **Per 90** | A count divided by minutes played × 90; compares players with different playing time | L2 |
| **xG (expected goals)** | Probability that a shot becomes a goal, given its characteristics | L4 |
| **npxG** | Non-penalty xG (penalties are ~0.78 each and distort comparisons) | L2, L4 |
| **xA (expected assists)** | xG of the shot that a pass directly set up | L2 |
| **xG chain / xG buildup** | Possession xG credited to everyone involved (buildup excludes shooter and key passer) | L2 |
| **Progressive pass/carry** | Moves the ball substantially towards goal (definition varies; ours: ≥25% closer and into the opponent half, or into the box) | L2 |
| **Box entry** | Pass/carry from outside into the penalty area | L2 |
| **PPDA** | Passes allowed per defensive action in the opponent's first 60%; lower = more pressing | L2 |
| **Field tilt** | Share of the match's final-third passes made by a team; a territory measure | L2 |
| **Pass network** | Average positions (nodes) and pass frequencies (edges) of a starting XI | L2 |
| **Percentile rank** | Position of a value within a reference group (always: same position, minimum minutes) | L3 |
| **Radar / pizza chart** | Multi-metric percentile profile; beware of metric choice and ordering | L3 |
| **Calibration** | Whether predicted probabilities match observed frequencies | L4 |
| **Log loss / Brier score** | Proper scoring rules for probability forecasts (lower is better) | L4 |
| **ROC AUC** | Ranking quality: probability a random goal gets higher xG than a random miss | L4 |
| **Grouped cross-validation** | Folds split by match so no match appears in both train and test | L4 |
| **SHAP** | Additive per-feature contributions explaining one prediction | L4 |
| **Shrinkage / empirical Bayes** | Pulling noisy individual estimates towards the group average in proportion to sample size | L4 |
| **Split-half reliability** | Correlation of a metric between two random halves of the same players' data: does it repeat? | L4 |
| **xT (expected threat)** | Value of ball possession in each pitch zone via a Markov model; actions valued by xT gained | L5 |
| **SPADL** | Soccer Player Action Description Language: one provider-agnostic action format | L5 |
| **VAEP** | Valuing Actions by Estimating Probabilities: action value = ΔP(score) − ΔP(concede) | L5 |
| **EPV** | Expected Possession Value: the expected outcome of a possession given the full game state (usually tracking-based) | L6, L7 |
| **Savitzky–Golay filter** | Local polynomial smoothing used to get clean velocities from noisy positions | L6 |
| **HSR / sprint** | High-speed running (> 5.5 m/s, 19.8 km/h) / sprinting (> 7 m/s, 25.2 km/h) | L6 |
| **Voronoi / dominant region** | Pitch partition by nearest player | L6 |
| **Pitch control** | Probability each team would control the ball at each location (Spearman 2018) | L6 |
| **kloppy** | Library standardising many providers' event and tracking formats | doc 01 |
