"""Pitch geometry helpers.

StatsBomb coordinates: a 120 x 80 pitch (yards-ish), origin at the top-left, and
**every event is recorded from the acting team's point of view**: the team on the
ball always attacks towards x = 120. The goal being attacked spans y = 36..44 at
x = 120 (posts are 8 yards apart).
"""
from __future__ import annotations

import numpy as np

PITCH_LENGTH = 120.0
PITCH_WIDTH = 80.0
GOAL_X = 120.0
GOAL_Y = 40.0
POST_LEFT_Y = 36.0
POST_RIGHT_Y = 44.0
PENALTY_BOX_X = 102.0
PENALTY_BOX_Y = (18.0, 62.0)
SIX_YARD_X = 114.0

# Metres per StatsBomb unit (StatsBomb pitch is 120 x 80 yards; real pitches vary).
YARD_TO_M = 0.9144


def distance_to_goal(x, y):
    """Euclidean distance from (x, y) to the centre of the attacked goal."""
    return np.hypot(GOAL_X - np.asarray(x, float), GOAL_Y - np.asarray(y, float))


def goal_angle(x, y):
    """Opening angle (radians) between the two posts as seen from (x, y).

    This is the classic xG feature: big when central and close, tiny from wide.
    Computed with atan2 so it is well defined even on the goal line.
    """
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    a1 = np.arctan2(POST_LEFT_Y - y, GOAL_X - x)
    a2 = np.arctan2(POST_RIGHT_Y - y, GOAL_X - x)
    ang = np.abs(a2 - a1)
    return np.where(ang > np.pi, 2 * np.pi - ang, ang)


def in_penalty_box(x, y):
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    return (x >= PENALTY_BOX_X) & (y >= PENALTY_BOX_Y[0]) & (y <= PENALTY_BOX_Y[1])


def flip(x, y):
    """Mirror coordinates to the other team's point of view."""
    return PITCH_LENGTH - np.asarray(x, float), PITCH_WIDTH - np.asarray(y, float)


def zone_index(x, y, nx: int = 16, ny: int = 12):
    """Map coordinates to (col, row) cells of an nx * ny grid (used by xT)."""
    x = np.clip(np.asarray(x, float), 0, PITCH_LENGTH - 1e-9)
    y = np.clip(np.asarray(y, float), 0, PITCH_WIDTH - 1e-9)
    return (x / PITCH_LENGTH * nx).astype(int), (y / PITCH_WIDTH * ny).astype(int)


def point_in_triangle(px, py, ax, ay, bx, by, cx, cy):
    """Vectorised barycentric test: is point P inside triangle ABC (edges included)?"""
    px, py = np.asarray(px, float), np.asarray(py, float)
    d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by)
    d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy)
    d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay)
    has_neg = (d1 < 0) | (d2 < 0) | (d3 < 0)
    has_pos = (d1 > 0) | (d2 > 0) | (d3 > 0)
    return ~(has_neg & has_pos)
