// Six chances from the 2022 World Cup final, as Matchday Lab has them (its Level 4 data, from
// StatsBomb's open data): where the shot was taken, everyone in the freeze frame, StatsBomb's xG,
// the lab's own model (gradient boosting with the freeze frame) and what weighed most for it.
// Pitch coordinates are StatsBomb's: 120 x 80 yards, attacking towards x = 120.

export interface XgShot {
  label: string;
  player: string;
  team: string;
  minute: string;
  x: number;
  y: number;
  head: boolean;
  technique: string;
  outcome: 'Goal' | 'Saved' | 'Blocked' | 'Off T' | string;
  /** StatsBomb's xG */
  sb: number;
  /** Matchday Lab's model */
  model: number;
  /** the freeze frame: [x, y, teammate (1) or opponent (0), goalkeeper] */
  frame: [number, number, number, number][];
  /** the three features that weighed most in the lab's model for this shot */
  why: string[];
}

export const xgShots: XgShot[] = [
  {
    "label": "Di María's goal",
    "player": "Ángel Di María",
    "team": "Argentina",
    "minute": "36'",
    "x": 111.8,
    "y": 32.1,
    "head": false,
    "technique": "Normal",
    "outcome": "Goal",
    "sb": 0.303,
    "model": 0.318,
    "frame": [
      [
        91.0,
        50.1,
        1,
        0
      ],
      [
        111.7,
        51.7,
        0,
        0
      ],
      [
        107.5,
        48.1,
        0,
        0
      ],
      [
        110.4,
        37.7,
        0,
        0
      ],
      [
        101.6,
        48.0,
        0,
        0
      ],
      [
        93.8,
        59.2,
        0,
        0
      ],
      [
        114.6,
        35.1,
        0,
        1
      ],
      [
        109.2,
        53.3,
        1,
        0
      ]
    ],
    "why": [
      "Keeper distance to shooter",
      "Nearest defender distance",
      "Goal opening angle"
    ]
  },
  {
    "label": "Mbappé's volley",
    "player": "Kylian Mbappé",
    "team": "France",
    "minute": "81'",
    "x": 104.8,
    "y": 30.1,
    "head": false,
    "technique": "Volley",
    "outcome": "Goal",
    "sb": 0.102,
    "model": 0.041,
    "frame": [
      [
        117.7,
        37.9,
        0,
        1
      ],
      [
        102.8,
        41.9,
        0,
        0
      ],
      [
        100.3,
        45.1,
        0,
        0
      ],
      [
        99.5,
        46.5,
        0,
        0
      ],
      [
        103.5,
        36.0,
        0,
        0
      ],
      [
        99.0,
        35.3,
        0,
        0
      ],
      [
        102.2,
        27.0,
        0,
        0
      ],
      [
        94.0,
        37.7,
        0,
        0
      ],
      [
        98.1,
        65.9,
        1,
        0
      ],
      [
        104.2,
        42.6,
        1,
        0
      ],
      [
        101.1,
        37.1,
        1,
        0
      ]
    ],
    "why": [
      "Technique: volley",
      "Keeper distance to shooter",
      "Nearest defender distance"
    ]
  },
  {
    "label": "Messi's extra-time goal",
    "player": "Lionel Messi",
    "team": "Argentina",
    "minute": "108'",
    "x": 116.6,
    "y": 43.0,
    "head": false,
    "technique": "Half Volley",
    "outcome": "Goal",
    "sb": 0.488,
    "model": 0.339,
    "frame": [
      [
        118.3,
        43.7,
        0,
        1
      ],
      [
        103.5,
        42.2,
        0,
        0
      ],
      [
        108.9,
        48.5,
        0,
        0
      ],
      [
        109.9,
        39.7,
        0,
        0
      ],
      [
        112.0,
        42.1,
        0,
        0
      ],
      [
        119.0,
        50.8,
        0,
        0
      ],
      [
        120.0,
        40.6,
        0,
        0
      ],
      [
        93.5,
        28.4,
        1,
        0
      ],
      [
        115.5,
        34.6,
        1,
        0
      ],
      [
        115.6,
        50.8,
        1,
        0
      ]
    ],
    "why": [
      "Goal opening angle",
      "Keeper distance to shooter",
      "Keeper in shooting cone"
    ]
  },
  {
    "label": "Lautaro, blocked",
    "player": "Lautaro Martínez",
    "team": "Argentina",
    "minute": "105'",
    "x": 108.8,
    "y": 45.3,
    "head": false,
    "technique": "Normal",
    "outcome": "Blocked",
    "sb": 0.233,
    "model": 0.329,
    "frame": [
      [
        113.5,
        39.0,
        0,
        0
      ],
      [
        116.7,
        42.2,
        0,
        1
      ],
      [
        110.3,
        43.3,
        0,
        0
      ],
      [
        105.6,
        42.2,
        0,
        0
      ],
      [
        106.2,
        39.0,
        0,
        0
      ],
      [
        98.6,
        38.1,
        0,
        0
      ],
      [
        98.3,
        39.2,
        1,
        0
      ],
      [
        99.5,
        30.6,
        1,
        0
      ],
      [
        110.4,
        37.7,
        1,
        0
      ]
    ],
    "why": [
      "Keeper distance to shooter",
      "Goal opening angle",
      "Defenders in shooting cone"
    ]
  },
  {
    "label": "Kolo Muani, saved by Martínez",
    "player": "Randal Kolo Muani",
    "team": "France",
    "minute": "120+3'",
    "x": 103.7,
    "y": 45.1,
    "head": false,
    "technique": "Half Volley",
    "outcome": "Saved",
    "sb": 0.278,
    "model": 0.147,
    "frame": [
      [
        102.3,
        41.2,
        0,
        0
      ],
      [
        101.9,
        36.7,
        0,
        0
      ],
      [
        93.5,
        52.9,
        0,
        0
      ],
      [
        95.0,
        43.8,
        0,
        0
      ],
      [
        109.7,
        43.5,
        0,
        1
      ],
      [
        94.5,
        38.9,
        1,
        0
      ],
      [
        103.2,
        36.1,
        1,
        0
      ],
      [
        89.7,
        60.5,
        1,
        0
      ]
    ],
    "why": [
      "Keeper distance to shooter",
      "Technique: half volley",
      "Goal opening angle"
    ]
  },
  {
    "label": "Messi, off target",
    "player": "Lionel Messi",
    "team": "Argentina",
    "minute": "60'",
    "x": 109.7,
    "y": 46.0,
    "head": false,
    "technique": "Normal",
    "outcome": "Off T",
    "sb": 0.116,
    "model": 0.123,
    "frame": [
      [
        109.8,
        45.4,
        0,
        0
      ],
      [
        118.0,
        42.7,
        0,
        1
      ],
      [
        95.0,
        20.1,
        1,
        0
      ],
      [
        106.3,
        34.4,
        1,
        0
      ],
      [
        110.8,
        38.3,
        1,
        0
      ],
      [
        107.0,
        26.8,
        1,
        0
      ],
      [
        108.0,
        36.1,
        0,
        0
      ],
      [
        107.4,
        32.9,
        0,
        0
      ],
      [
        109.0,
        28.1,
        0,
        0
      ],
      [
        111.2,
        37.4,
        0,
        0
      ],
      [
        102.8,
        32.9,
        0,
        0
      ],
      [
        110.1,
        44.1,
        0,
        0
      ],
      [
        109.1,
        45.5,
        0,
        0
      ]
    ],
    "why": [
      "Goal opening angle",
      "Nearest defender distance",
      "Keeper off the shot line"
    ]
  }
];

/** How the lab's model did over every non-penalty shot (5-fold cross-validation, grouped by match). */
export const xgModel = { shots: 16596, logLoss: 0.2567, statsbomb: 0.2525 };
