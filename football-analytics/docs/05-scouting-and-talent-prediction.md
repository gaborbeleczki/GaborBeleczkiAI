# Scouting platforms, talent prediction and Football Manager

What the Scout Room in Matchday Lab borrows from the tools clubs pay for, from the research on predicting
young players, and from the scouting loop of Football Manager. Written December 2026. Vendor features are as
the vendors describe them; independent validation is rare and is flagged where it exists.

## 1. The platform landscape

| Platform | What it is | Signature features | Borrowed for the Scout Room |
|---|---|---|---|
| **Hudl Wyscout** | Video and event data for most professional leagues | Advanced search by age, role, country and competition; player lists; shadow teams; Scouting Area with the club's own report templates | Player search with filters, shortlist, report template |
| **Hudl StatsBomb** | Event data with freeze frames; analyst platform | Custom radar templates; Similar Player Search; click a radar metric to get the clips; saved searches and CSV export | Radar-style attribute panel, similar players, CSV export of the shortlist |
| **TransferLab** (Analytics FC with LCP) | Recruitment platform built on event data | Goal Difference Added; Age Curve 2.0 (each metric ages differently); ClubStrength+ as an "exchange rate" between leagues; Emerge for youth leagues; API | Age curves by position; league level as an exchange rate |
| **SciSports** | Ratings and transfer-value platform | SciSkill rating updated after every match; SciSkill Potential, the expected level at peak age; Estimated Transfer Value; research on random-forest forecasts and a nearest-neighbour potential model (APROPOS) | Potential as a range, a tree-ensemble model, value forecasts |
| **smarterscout** | Ratings for players in 60+ leagues | Ratings adjusted to a benchmark league chosen by the user; young-prospect profiles calibrated on a decade of debuts in Europe's top leagues; involvement and individual actions weighted for young players | Outcome definition built on reaching a top league |
| **SkillCorner** | Tracking and physical data from broadcast video | Physical benchmarks across leagues; Data On Demand (2025) for youth and friendly matches | Noted as a gap: there is no physical data in open sources beyond height |
| **TransferRoom** | Transfer marketplace and intelligence | Availability and club needs; Expected Transfer Value; partner of Football Manager 26's recruitment revamp | Asking price, budget, availability as game rules |
| **CIES Football Observatory** | Research group publishing rankings | "Experience capital": minutes over the last year weighted by the level of the matches; regression transfer values; U20 prospect rankings using Impect's PxT weighted by level | Experience capital is one of our attributes and model features |
| **Driblab** | Scouting data with large youth coverage | 110+ junior competitions; ELO-style league ranking; 0-100 score with traffic-light colours; automated alerts | League ranking, colour-banded attributes |
| **Impect** | Packing and PxT event data | Expected threat from passes and actions that bypass opponents; supplies CIES | Noted for the next step (needs licensed event data) |

**Common pattern across the paid tools:** search on a wide database, adjust for league strength, compare against
an age curve, find similar players, then confirm with video and live scouting. The data narrows 40,000 players to
a few dozen; people decide.

## 2. What the research says about predicting young players

* **Minutes and league level come first.** A study predicting Transfermarkt values finds total minutes, the
  average value of the league, age, touches in the box and passing among the most important features, and its
  young-player model kept only first-division games ([Baouan et al.](https://arxiv.org/pdf/2212.11041)).
* **Prediction is possible but limited.** An icSPORTS 2025 study reports a moderate ROC AUC of 0.79 for
  early-career models of long-term success ([Feldman 2025](https://www.scitepress.org/PublishedPapers/2025/136710)).
* **Development is non-linear.** The SciSports and TU Delft forecast of skill and transfer value found
  random forests best, partly because they give an uncertainty estimate ([van Arem et al. 2025](https://arxiv.org/html/2502.07528v3)).
* **Youth caps are a weak signal**, under-21 appearances being the most informative; maturation and relative-age
  effects bias academy judgements; most studies have small samples and define "success" differently.

## 3. Football Manager's scouting loop

* **Hidden truth, imperfect view.** Each player has current and potential ability on a 0-200 scale that the
  game never shows; you see 1-20 attributes and half-star ratings, and the stars depend on your staff's judging
  ability and are relative to your squad, so they are imprecise by design.
* **Scouts and knowledge.** Scouts have Judging Player Ability and Judging Player Potential; knowledge is held
  per country and region, assignments raise it, and it decays back after about a month.
* **Recruitment focus.** Since FM23 scouts are sent on assignments with criteria; FM26 merges scouting,
  transfers and squad planning into one Recruitment Hub built with TransferRoom, with more tactical reports
  (in and out of possession, fit with your formation).

## 4. How the Scout Room maps these ideas onto open data

| Concept | Where it comes from | In the Scout Room |
|---|---|---|
| Hidden truth | FM's CA/PA | What actually happened next (2021 save), revealed only at the end |
| 1-20 attributes | FM | 11 data attributes from real numbers: playing time, experience capital, league level, Europe, goal threat, creativity, discipline, height, value trend, price tag, early debut; percentiles within the cohort or the position, each shown with the raw number behind it and the position average; "–" where there is no data |
| Data fingerprint | StatsBomb radars | Radar of the 11 attributes against the average player in the position |
| Scouts and Judging Player Potential | FM | Three scouts with an "eye for talent" (13, 15, 17; +3 in their specialty). Each scout watches one shortlisted player a week, using the player's real games from last season (date, opponent, score, minutes, goals, assists). Each viewing is a noisy read of the real outcome on a five-rung ladder (Elite / top-five starter / top-five squad player / good-league pro / lower level); noise shrinks with the scout's eye, reads are pooled by precision, so confidence grows with viewings. No viewing, no signature. In the live 2026 save nobody knows the outcome, so you make the call yourself |
| Recruitment pipeline | FM26 Recruitment Hub, Wyscout lists | Shortlist → scout booked → scouted → signed, with CSV export |
| Market screen | Wyscout, StatsBomb IQ, Driblab | One-screen data hub: filters, funnel, a market map (price against make-it chance, with the line of what the price alone implies), a sortable table and a selected-player panel |
| Comparables | StatsBomb, smarterscout | The five most similar under-22s from earlier windows (same position; age, price, minutes, league level, experience, output) and what became of them |
| Model explanations | Explainable-AI practice | Per-player LightGBM contributions: the top factors pushing the make-it chance up or down |
| Age curves | TransferLab | Spread of market value by age and position (middle half, typical, top 10%; log scale), the player's real path and the model's peak range |
| Experience capital | CIES | Minutes in the last two seasons weighted by league level and European competition |
| League exchange rate | TransferLab, Driblab | League level = typical value of a league's regulars, relative to the strongest |
| Potential with uncertainty | SciSports | Gradient-boosted quantile model of peak value within four years (10th-90th percentile) |
| Prospect flag | smarterscout, CIES | Probability of a season with 1,800+ minutes in a top-five league within four seasons |
| Hidden gem | Market-vs-model thinking | "Edge": model probability minus what the price alone implies (a logistic fit on price and age) |
| Asking price, budget | TransferRoom, FM | Fee = 1.25 x market value; €40M budget, five signings |

## 5. The talent model and its honest scorecard

* **Data:** [transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets) (CC0), compiled from
  Transfermarkt: every appearance in 14 European first divisions and the European cups since 2012/13, 656k
  market values, 175k transfers.
* **Cohort:** every player under 22 on 1 July at a covered club (about 2,300-2,500 a year).
* **Target:** a season with 1,800+ minutes in a top-five league within the next four seasons (about 12% do).
* **Honest test:** the 2021 model is trained on windows 2014-2017 only, whose outcomes end by 2020/21, then
  scored on what really happened to the 2021 cohort.

| 2021 cohort, out of time | ROC AUC |
|---|---|
| Talent model (LightGBM, 20 features) | **0.900** |
| Market value alone | 0.892 |
| Minutes last season alone | 0.735 |

The market already prices most of a young player's potential. The scouting edge is inside a price band: among
players valued at €0.4-1.5M, value separates who made it barely better than chance (AUC 0.57) while the model
reaches 0.75. That is the game: find the players the price has not caught up with.

## 6. Limits

* Transfermarkt values are community estimates, not fees; they lag and they follow reputation.
* Only 14 European leagues are covered; players developing in South America or second divisions appear late.
* No event or physical data for youth matches, so "talent" here is a pathway signal (minutes, level, value),
  not a skill measurement.
* The scouts are fictional and so is what they "see": a viewing's projection is simulated from the player's real
  outcome plus noise, a stand-in for the eye test that open data can't measure. The match lines they watch are
  real. In the live 2026 save there is no outcome to simulate from, so the projection is the user's own call.
* Outcomes depend on opportunity, injuries and transfers as much as ability; a miss is not a verdict on a person.
  The players are real and many were teenagers in 2021: use the data to learn methods, not to judge individuals.

## Sources

[Hudl Wyscout](https://www.hudl.com/products/wyscout) ·
[Wyscout shortlist workflow](https://www.hudl.com/blog/discovery-to-deal-building-shortlist-wyscout) ·
[Hudl StatsBomb platform](https://www.hudl.com/products/statsbomb/platform) ·
[StatsBomb IQ for recruitment](https://blogarchive.statsbomb.com/articles/soccer/using-statsbomb-iq-for-player-recruitment/) ·
[TransferLab](https://analyticsfc.co.uk/transferlab/) ·
[Age Curves 2.0](https://analyticsfc.co.uk/blog/2019/07/17/age-curves-2-0-a-new-approach-to-projecting-player-potential/) ·
[TransferLab Emerge](https://analyticsfc.co.uk/blog/2025/02/10/revolutionizing-youth-football-scouting-announcing-transferlab-emerge/) ·
[SciSports](https://www.scisports.com/?p=875) ·
[van Arem et al. 2025](https://arxiv.org/html/2502.07528v3) ·
[smarterscout young prospects](https://smarterscout.com/articles/liverpool-harvey-elliott-sepp-van-den-berg-tottenham-troy-parrott-premier-league-efl-championship-talent-spotting-scouting-recruiting) ·
[SkillCorner Data On Demand](https://skillcorner.com/blog/data-on-demand) ·
[TransferRoom intelligence](https://blog.transferroom.com/transferrooms-new-wave-of-intelligence-tools-for-clubs) ·
[CIES glossary](https://football-observatory.com/IMG/pdf/ps_glossary_en.pdf) ·
[Driblab scouting](https://driblab.com/servicios-driblab/scouting) ·
[Baouan et al.](https://arxiv.org/pdf/2212.11041) ·
[Feldman 2025](https://www.scitepress.org/PublishedPapers/2025/136710) ·
[FM26 recruitment revamp](https://footballmanager.com/fm26/features/powered-transferroom-fm26s-recruitment-revamp) ·
[FM26 Recruitment Hub explained](https://realsport101.com/article/fm-26-recruitment-hub-all-new-features-explained) ·
[CA, PA and stars in FM26](https://sortitoutsi.net/content/75752/fm26-current-ability-potential-ability-and-star-ratings) ·
[FM scouting knowledge](https://community.sports-interactive.com/manual/football-manager-2019/scouting-and-transfers-r362)
