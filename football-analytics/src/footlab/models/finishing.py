"""Is finishing a skill? Empirical-Bayes shrinkage of goals vs xG (Level 4).

"Player X scored 8 from 4 xG, elite finisher!" is the most common bad take in
football analytics. Goals are noisy; over a few dozen shots, luck dominates.

Model
    goals_i ~ Poisson(theta_i * xG_i)      theta_i = finishing multiplier
    theta_i ~ Gamma(alpha, beta)           league-wide prior

The marginal likelihood is negative-binomial, so (alpha, beta) are estimated
from all players at once. Each player's posterior is then
``Gamma(alpha + goals, beta + xG)``: low-volume players are pulled hard towards
the league average, high-volume players keep more of their signal.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import optimize, special, stats


def _neg_marginal_loglik(log_params, goals, xg):
    a, b = np.exp(log_params)
    ll = (special.gammaln(a + goals) - special.gammaln(a) - special.gammaln(goals + 1)
          + a * np.log(b / (b + xg)) + goals * np.log(xg / (b + xg)))
    return -ll.sum()


def fit_prior(goals, xg) -> tuple[float, float]:
    goals = np.asarray(goals, float)
    xg = np.asarray(xg, float)
    res = optimize.minimize(_neg_marginal_loglik, x0=np.log([20.0, 20.0]), args=(goals, xg),
                            method="Nelder-Mead", options={"xatol": 1e-6, "fatol": 1e-6, "maxiter": 5000})
    a, b = np.exp(res.x)
    return float(a), float(b)


def shrink(df: pd.DataFrame, goals: str = "goals", xg: str = "xg", ci: float = 0.9,
           prior_sd: float | None = None) -> pd.DataFrame:
    """Add raw ratio, posterior mean multiplier and a credible interval.

    ``prior_sd=None`` estimates the prior from the data (empirical Bayes). If the
    data show no detectable spread in finishing skill, that estimate collapses
    towards zero variance and every player is pulled to the average - a real
    finding, but it understates uncertainty about the prior itself. Pass e.g.
    ``prior_sd=0.15`` (a multiplier of 0.85-1.15 for most players, in line with
    multi-season public research) to keep honest intervals.
    """
    if prior_sd is None:
        a, b = fit_prior(df[goals], df[xg])
    else:
        mean = df[goals].sum() / df[xg].sum()
        a, b = (mean / prior_sd) ** 2, mean / prior_sd ** 2
    out = df.copy()
    out["raw_ratio"] = out[goals] / out[xg]
    post_a = a + out[goals]
    post_b = b + out[xg]
    out["posterior_mean"] = post_a / post_b
    lo, hi = (1 - ci) / 2, 1 - (1 - ci) / 2
    out["ci_low"] = stats.gamma.ppf(lo, post_a, scale=1 / post_b)
    out["ci_high"] = stats.gamma.ppf(hi, post_a, scale=1 / post_b)
    out["prob_above_avg"] = 1 - stats.gamma.cdf(a / b, post_a, scale=1 / post_b)
    out.attrs["prior"] = {"alpha": a, "beta": b, "mean": a / b, "sd": float(np.sqrt(a) / b)}
    return out


def split_half_reliability(shots: pd.DataFrame, player_col: str = "player_id",
                           xg_col: str = "shot_statsbomb_xg", min_shots: int = 40,
                           seed: int = 0, n_rep: int = 50) -> float:
    """Correlation of (goals - xG) per shot between random halves of each player's shots.

    Near 0  -> over this sample, "overperformance" does not repeat (mostly noise).
    """
    rng = np.random.default_rng(seed)
    s = shots[[player_col, "goal", xg_col]].dropna()
    counts = s.groupby(player_col).size()
    s = s[s[player_col].isin(counts[counts >= min_shots].index)]
    rs = []
    for _ in range(n_rep):
        half = rng.random(len(s)) < 0.5
        d = s.assign(res=s["goal"] - s[xg_col], half=half)
        g = d.groupby([player_col, "half"])["res"].mean().unstack()
        rs.append(g[True].corr(g[False]))
    return float(np.nanmean(rs))
