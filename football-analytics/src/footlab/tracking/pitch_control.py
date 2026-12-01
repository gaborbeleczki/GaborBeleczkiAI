"""Space control models: from Voronoi to Spearman's physics-based pitch control.

Step 1: Voronoi / dominant region
    Every location belongs to whichever player is *closest*. Intuitive, but it
    ignores that a player sprinting the other way cannot reach the space in front.

Step 2: Time-to-intercept dominant region
    Every location belongs to whoever can *get there first*, given their
    current velocity, a reaction time and a top speed.

Step 3: Spearman (2018) "Beyond Expected Goals" pitch control
    A probabilistic version of step 2. Arrival times are uncertain (logistic
    distribution), and once players arrive they gain control at a rate lambda.
    Integrating over time gives, for every location, the probability that the
    attacking team would control a ball played there right now.

The reference implementation (Laurie Shaw's Friends-of-Tracking code) loops
over every pitch cell in Python. Here the whole grid is solved at once with
NumPy broadcasting, so a full-pitch surface takes milliseconds instead of
seconds - fast enough to compute for every frame of a match.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from footlab.data.metrica import PITCH_LENGTH, PITCH_WIDTH, players


@dataclass
class PCParams:
    max_player_speed: float = 5.0      # m/s
    reaction_time: float = 0.7         # s
    tti_sigma: float = 0.45            # s, std of arrival time uncertainty
    lambda_att: float = 4.3            # 1/s, control rate of attackers
    lambda_def: float = 4.3            # 1/s, control rate of defenders
    lambda_gk_factor: float = 3.0      # goalkeepers can use hands
    ball_speed: float = 15.0           # m/s, average pass speed
    dt: float = 0.04                   # integration step (s)
    max_int_time: float = 10.0         # s
    time_to_control_veto: float = 3.0


def grid(n_x: int = 50, n_y: int | None = None):
    """Cell-centre coordinates of an n_x by n_y grid over the 106 x 68 pitch."""
    n_y = n_y or int(round(n_x * PITCH_WIDTH / PITCH_LENGTH))
    xs = (np.arange(n_x) + 0.5) * PITCH_LENGTH / n_x
    ys = (np.arange(n_y) + 0.5) * PITCH_WIDTH / n_y
    return xs, ys


def _team_state(frame: pd.Series, team: str):
    ids = [p for p in players(frame.to_frame().T, team) if not np.isnan(frame[f"{p}_x"])]
    pos = np.array([[frame[f"{p}_x"], frame[f"{p}_y"]] for p in ids])
    vel = np.array([[np.nan_to_num(frame.get(f"{p}_vx", 0.0)),
                     np.nan_to_num(frame.get(f"{p}_vy", 0.0))] for p in ids])
    return ids, pos, vel


def time_to_intercept(pos, vel, targets, params: PCParams):
    """(n_targets, n_players) simple time-to-intercept.

    Player keeps running on their current velocity during the reaction time,
    then heads straight for the target at top speed.
    """
    reaction = pos + vel * params.reaction_time
    d = np.linalg.norm(targets[:, None, :] - reaction[None, :, :], axis=-1)
    return params.reaction_time + d / params.max_player_speed


def offside_mask(att_pos, def_pos, ball_x, attack_dir: int):
    """True for attackers in an offside position (would be excluded from play)."""
    if attack_dir > 0:
        second_last = np.sort(def_pos[:, 0])[-2]
        line = max(second_last, ball_x, PITCH_LENGTH / 2)
        return att_pos[:, 0] > line
    second_last = np.sort(def_pos[:, 0])[1]
    line = min(second_last, ball_x, PITCH_LENGTH / 2)
    return att_pos[:, 0] < line


def voronoi_control(frame: pd.Series, attacking: str, n_x: int = 50):
    """Fraction-free baseline: 1 where the nearest player is an attacker, else 0."""
    defending = "Away" if attacking == "Home" else "Home"
    _, a_pos, _ = _team_state(frame, attacking)
    _, d_pos, _ = _team_state(frame, defending)
    xs, ys = grid(n_x)
    gx, gy = np.meshgrid(xs, ys)
    targets = np.column_stack([gx.ravel(), gy.ravel()])
    da = np.linalg.norm(targets[:, None] - a_pos[None], axis=-1).min(1)
    dd = np.linalg.norm(targets[:, None] - d_pos[None], axis=-1).min(1)
    return (da < dd).astype(float).reshape(gy.shape), xs, ys


def pitch_control(frame: pd.Series, attacking: str, params: PCParams | None = None,
                  n_x: int = 50, attack_dir: int | None = None, offside: bool = True):
    """Spearman pitch control surface for one frame.

    Returns ``(pc_att, xs, ys)`` where ``pc_att[j, i]`` is the probability the
    attacking team controls a ball arriving at ``(xs[i], ys[j])``.
    ``frame`` must contain positions and velocities (see ``add_velocities``).
    """
    params = params or PCParams()
    defending = "Away" if attacking == "Home" else "Home"
    _, a_pos, a_vel = _team_state(frame, attacking)
    d_ids, d_pos, d_vel = _team_state(frame, defending)
    ball = np.array([frame["ball_x"], frame["ball_y"]], float)

    if attack_dir is None:
        attack_dir = 1 if attacking == "Home" else -1
    if offside and not np.isnan(ball).any():
        keep = ~offside_mask(a_pos, d_pos, ball[0], attack_dir)
        a_pos, a_vel = a_pos[keep], a_vel[keep]

    # Defending goalkeeper: nearest defender to own goal.
    own_goal_x = 0.0 if attack_dir > 0 else PITCH_LENGTH
    gk = np.argmin(np.abs(d_pos[:, 0] - own_goal_x))
    lam_def = np.full(len(d_pos), params.lambda_def)
    lam_def[gk] *= params.lambda_gk_factor
    lam_att = np.full(len(a_pos), params.lambda_att)

    xs, ys = grid(n_x)
    gx, gy = np.meshgrid(xs, ys)
    targets = np.column_stack([gx.ravel(), gy.ravel()])
    n = len(targets)

    if np.isnan(ball).any():
        ball_tt = np.zeros(n)
    else:
        ball_tt = np.linalg.norm(targets - ball, axis=1) / params.ball_speed

    tti_a = time_to_intercept(a_pos, a_vel, targets, params)
    tti_d = time_to_intercept(d_pos, d_vel, targets, params)

    # Only players who could plausibly matter contribute (as in the original model).
    ttc = params.time_to_control_veto * np.log(10) * (
        np.sqrt(3) * params.tti_sigma / np.pi + 1 / params.lambda_att)
    tau_a = tti_a.min(1, keepdims=True)
    tau_d = tti_d.min(1, keepdims=True)
    rel_a = tti_a - tau_a < ttc
    rel_d = tti_d - tau_d < ttc

    k = np.pi / np.sqrt(3) / params.tti_sigma
    pc_a = np.zeros((n, len(a_pos)))
    pc_d = np.zeros((n, len(d_pos)))
    t0 = ball_tt.min() - params.dt
    steps = int((ball_tt.max() - t0 + params.max_int_time) / params.dt) + 1
    for s in range(steps):
        t = t0 + s * params.dt
        active = (t >= ball_tt - params.dt)[:, None]
        remaining = 1.0 - pc_a.sum(1, keepdims=True) - pc_d.sum(1, keepdims=True)
        if remaining.max() < 1e-3:
            break
        p_arr_a = 1.0 / (1.0 + np.exp(-k * (t - tti_a)))
        p_arr_d = 1.0 / (1.0 + np.exp(-k * (t - tti_d)))
        d_a = np.clip(remaining * p_arr_a * lam_att, 0, None) * rel_a * active
        d_d = np.clip(remaining * p_arr_d * lam_def, 0, None) * rel_d * active
        pc_a += d_a * params.dt
        pc_d += d_d * params.dt

    total_a = pc_a.sum(1)
    total_d = pc_d.sum(1)
    norm = np.where(total_a + total_d > 0, total_a + total_d, 1.0)
    pc_att = (total_a / norm).reshape(gy.shape)
    return pc_att, xs, ys


def space_value(pc_att: np.ndarray, value_surface: np.ndarray) -> float:
    """Expected value of the space the attacking team controls.

    ``value_surface`` has the same shape as ``pc_att``, e.g. an xT grid resampled
    to the tracking grid. This is the idea behind EPV-style "value of space".
    """
    return float((pc_att * value_surface).sum() / pc_att.size)
