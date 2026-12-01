# Reading list (curated, by level)

Don't read all of this. Read the ⭐ items when you reach their level; the rest when a
project needs it.

## Foundations and mindset
* ⭐ David Sumpter, *Soccermatics* (2016): the maths of football, gently
* ⭐ Christoph Biermann, *Football Hackers* (2019): how analytics entered the game, through the people who did it
* Chris Anderson & David Sally, *The Numbers Game* (2013): the classic popular introduction
* James Tippett, *The Expected Goals Philosophy* (2019): xG explained for a general audience
* ⭐ *Friends of Tracking* lecture series (YouTube, 2020): free course by leading researchers and club analysts

## Level 1–2 · Events and metrics
* StatsBomb Open Data specification docs (in the `statsbomb/open-data` repo, `doc/` folder): the event schema, field by field
* `mplsoccer` documentation and gallery: every pitch chart you'll need, with code
* Pass networks: the many public analyses using average positions + pass counts; compare their filtering choices

## Level 3 · Scouting and data engineering
* DuckDB documentation, "Parquet" and "SQL introduction" sections
* Any good guide on percentile radars and their pitfalls (metric selection, scaling, ordering)

## Level 4 · Expected goals and statistics
* ⭐ Rathke (2017), *An examination of expected goals and shot efficiency in soccer*, Journal of Human Sport and Exercise
* Anzer & Bauer (2021), *A goal scoring probability model for shots based on synchronized positional and event data in football and futsal*, Frontiers in Sports and Active Living
* Lundberg & Lee (2017), *A Unified Approach to Interpreting Model Predictions* (SHAP), NeurIPS
* Efron & Morris (1975), *Data analysis using Stein's estimator and its generalizations*: the original shrinkage-in-sport paper (baseball batting averages)

## Level 5 · Valuing actions
* ⭐ Karun Singh (2018), *Introducing Expected Threat (xT)*, blog post: the clearest explanation of xT
* ⭐ Decroos, Bransen, Van Haaren & Davis (2019), *Actions Speak Louder than Goals: Valuing Player Actions in Soccer*, KDD: VAEP and SPADL
* `socceraction` documentation: reference implementations of SPADL, VAEP, Atomic-VAEP and xT
* Bransen & Van Haaren (2018), *Measuring football players' on-the-ball contributions from passes during games*

## Level 6 · Tracking data
* ⭐ Spearman (2018), *Beyond Expected Goals*, MIT Sloan Sports Analytics Conference: the pitch control model used in `footlab`
* Fernández & Bornn (2018), *Wide Open Spaces: A statistical technique for measuring space creation in professional soccer*, MIT Sloan
* Fernández, Bornn & Cervone (2021), *A framework for the fine-grained evaluation of the instantaneous expected value of soccer possessions*, Machine Learning: EPV
* ⭐ Laurie Shaw's *LaurieOnTracking* code + Friends of Tracking tutorials: the Python tracking tutorials many analysts learned from

## Level 7 · Frontier
* Wang et al. (2024), *TacticAI: an AI assistant for football tactics*, Nature Communications: graph neural networks for corner kicks (DeepMind × Liverpool FC)
* Le, Carr, Yue & Lucey (2017), *Data-Driven Ghosting using Deep Imitation Learning*, MIT Sloan: what *should* defenders have done?
* Robberechts, Van Haaren & Davis (2021), *A Bayesian Approach to In-Game Win Probability in Soccer*, KDD
* Dixon & Coles (1997), *Modelling Association Football Scores and Inefficiencies in the Football Betting Market*, JRSS C: the match-outcome classic
* Pappalardo et al. (2019), *A public data set of spatio-temporal match events in soccer competitions*, Scientific Data: the Wyscout open dataset
* SoccerNet papers (2018–): benchmarks for action spotting, tracking and game-state reconstruction from video
