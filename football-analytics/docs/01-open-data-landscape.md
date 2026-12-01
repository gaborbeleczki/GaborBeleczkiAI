# 01 · The open football data landscape (December 2026)

> Analyst's rule: **know your source's provenance, coverage and licence before you write a
> line of code.** Most bad analysis is a data-understanding failure, not a modelling failure.

The lab is built on the two sources that are free, well documented and reliably downloadable
from GitHub: **StatsBomb Open Data** (events + 360) and **Metrica Sports** (tracking). Everything
else below is catalogued so you know where to go next, and the scaling roadmap (doc 03)
shows how to plug each one in.

---

## Tier 1: used in this lab

### StatsBomb Open Data (Hudl StatsBomb): event data + 360 freeze frames
* **Where:** `github.com/statsbomb/open-data` (raw JSON). `footlab` downloads and caches it.
* **What:** every on-ball event with x/y, plus nested detail (pass height, body part, shot
  technique, pressure flags) and, for every shot, a **freeze frame** of all players' positions.
  Selected competitions also have **360 data**: positions of all visible players for *every* event.
* **Coverage that matters for learning** (counted from the live catalogue, Dec 2026):

| Preset key | Competition | Matches | 360 | Why it's in the lab |
|---|---|---|---|---|
| `wc2022` | FIFA World Cup 2022 | 64 | ✅ | the starter set; the final is Level 1's case study |
| `euro2024` | UEFA Euro 2024 | 51 | ✅ | Lamine Yamal, Spain's title, modern tournament football |
| `euro2020` | UEFA Euro 2020 | 51 | ✅ | more tournament volume for models |
| `afcon2023` | Africa Cup of Nations 2023 | 52 | flagged, ~no frames | different style profile |
| `copa2024` | Copa América 2024 | 32 | — | South American styles |
| `leverkusen2324` | Bundesliga 2023/24 (Leverkusen's matches) | 34 | ✅ | an unbeaten season: team case study |
| `pl1516` | Premier League 2015/16, **full season** | 380 | — | Leicester's title; the bulk of model training data |
| `wwc2023` / `weuro2025` | Women's World Cup 2023 / Women's Euro 2025 | 64 / 31 | ✅ | generalisation test (bundle `women`) |

  Also available: full **big-five 2015/16** seasons (La Liga, Serie A, Bundesliga, Ligue 1),
  Messi's entire Barcelona career (La Liga 2004/05–2020/21), Champions League finals, Ligue 1
  2021–23 (PSG matches, with 360), MLS 2023 (6 matches, 360), FA WSL, NWSL, Liga F and more. Run
  `footlab competitions` to list everything.
* **Coordinates:** 120 × 80 pitch; each event is recorded from the acting team's point of view
  (always attacking towards x = 120).
* **Licence:** free for non-commercial research and learning; you must credit StatsBomb and
  accept their user agreement (in the repo). Fine for a portfolio; not for a commercial product.

### Metrica Sports sample data: tracking + events
* **Where:** `github.com/metrica-sports/sample-data`
* **What:** 3 anonymised full matches. Games 1–2: CSV tracking at **25 fps** for all 22 players +
  ball, plus an event file synchronised to frame numbers. Game 3: the FIFA EPTS XML format
  (good practice for "real" provider formats).
* **Used for:** Level 6: velocities, physical output, Voronoi, pitch control, space value.
* **Licence:** free for learning and research; credit Metrica Sports.

---

## Tier 2: next sources to add (ordered by value to you)

| Source | Data | Why add it | Notes |
|---|---|---|---|
| **SkillCorner Open Data** (`github.com/SkillCorner/opendata`) | **10 A-League 2024/25 matches**: broadcast tracking at 10 fps, *dynamic events* (off-ball runs, pressure, passing options), phases of play, an **EPV** column, season aggregates (physical, off-ball runs, passing); **3D body pose** (29 joints) for 2 matches on Hugging Face | Modern, *commercial-grade* tracking derived from TV video, the same product clubs buy. Lets you benchmark your own pitch control / EPV against theirs | Coordinates in metres, centred at the pitch centre. Credit SkillCorner. Load with `kloppy` |
| **PFF FC World Cup 2022** | Event + broadcast tracking for all 64 matches | Pairs with StatsBomb's WC 2022 events: the *same tournament from two providers*. Excellent for a provider-comparison study | Released publicly in 2024 after registration; check PFF FC's current terms |
| **Wyscout public dataset** (Pappalardo et al., *Scientific Data*, 2019) | ~1,900 matches: 2017/18 top-5 leagues, WC 2018, Euro 2016; events + player/team metadata | A whole season of five leagues: big enough for league-wide xG/VAEP and player rankings | On figshare (CC BY 4.0). Different event taxonomy (good SPADL practice) |
| **Understat** | Shot-level xG for the top-5 leagues + Russian league since 2014/15 | Long multi-season history: the data you need for finishing-skill and aging curves | Scrape politely (`soccerdata` or the `understat` package); personal use |
| **FBref** | Season and match aggregates for many leagues | Fast screening across leagues | Availability of the advanced (Opta-sourced) metrics has changed over time, so check what's currently published. Respect rate limits; use `soccerdata` |
| **football-data.co.uk** | Results + closing betting odds for 20+ leagues since the 1990s | Match-outcome models (Poisson / Dixon–Coles), market efficiency, Elo | Plain CSVs, very stable |
| **Transfermarkt** (via the `transfermarkt-datasets` project) | Market values, transfers, appearances | Recruitment value models ("performance per €") | Use the published dataset rather than scraping |
| **ClubElo** (`api.clubelo.com`) | Daily Elo ratings for European clubs since the 1940s | Strength-of-opposition adjustment | Simple CSV API |
| **SoccerNet** | Broadcast video + annotations (action spotting, tracking, camera calibration, game-state reconstruction) | The entry point to **computer vision**: building tracking data from video yourself | Videos need an NDA; annotations are open |

---

## The open-source toolbox

| Library | What it gives you | When to reach for it |
|---|---|---|
| **mplsoccer** | Pitch plots, heatmaps, radars, pizza charts in any provider's coordinates | From day 1 (the lab uses it) |
| **kloppy** (PySport) | One loader + one data model for StatsBomb, Opta, Wyscout, Metrica, SkillCorner, Sportec, Tracab… | As soon as you touch a second provider |
| **socceraction** (KU Leuven) | SPADL action language, VAEP, Atomic-VAEP, xT reference implementations | After Level 5: compare your VAEP to the reference |
| **statsbombpy** | Official StatsBomb API client (open + paid data) | If you ever get paid StatsBomb access |
| **soccerdata** | Polite scrapers for FBref, Understat, ClubElo, ESPN, Sofascore, WhoScored… | Tier-2 aggregate sources |
| **databallpy** / **floodlight** | Synchronising tracking with events; physical and spatial metrics | Level 6+ with real provider feeds |
| **penaltyblog** | Match-outcome models (Poisson, Dixon–Coles, Bayesian), rating systems, odds tools | A betting/forecasting side project |
| **unravelsports** | Converts tracking data into graphs for graph neural networks | Level 7 frontier work |
| **Friends of Tracking** (YouTube + GitHub) | The 2020 lecture series by Sumpter, Shaw, Fernández, Spearman and others; Laurie Shaw's tracking code | The best free course on tracking data ever made |

**Coach's note.** You'll be tempted to collect sources. Don't. Depth on StatsBomb +
Metrica gets you through Level 6. Add **one** Tier-2 source per project, and only when a
question needs it.

---

## Which source for which question?

| Question | Start with | Upgrade to |
|---|---|---|
| How did a match unfold? | StatsBomb events | + 360 / tracking |
| Who are the best chance creators in a league? | StatsBomb (PL 2015/16) | Wyscout (5 leagues), FBref |
| Is a player's finishing real? | StatsBomb shots | Understat (multi-season) |
| How do teams press? | StatsBomb (PPDA, pressures) | SkillCorner dynamic events |
| Which runs create space? | Metrica tracking | SkillCorner off-ball runs, PFF FC |
| Who should we sign for the money? | StatsBomb + Transfermarkt | + video, + more leagues |
| Will we win on Saturday? | football-data.co.uk | + ClubElo, + xG-based ratings |

---

## Ethics, licences and good citizenship

* **Credit the provider** in every chart and post ("Data: StatsBomb Open Data").
* **Non-commercial** means a portfolio, a blog, research and learning. It does not cover a paid app.
* **Scrape gently**, or not at all if there's a dataset or API. Cache everything (as `footlab`
  does) so you hit each server once.
* **Tracking data is personal data** (it's biometric-adjacent movement data). With anonymised
  open samples you're fine; with a club's data, GDPR applies.
* **Be careful with claims about individuals.** "Player X is bad at Y" from 300 minutes is not
  analysis; it's gossip with a chart.
