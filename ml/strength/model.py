"""The strength model the backend ships: lift by sex, bodyweight, age and percentile.

`packages/backend/src/workouts/strength-levels.ts` reads the same file the
same way, and a test there checks that both give the same answers.
"""

import json
from pathlib import Path

import numpy as np
import pandas as pd

from .data import LIFTS, SEXES
from .quantiles import Surface, fit

PATH = Path(__file__).resolve().parents[2] / "packages/backend/data/strength-levels.json"

# Starts at 5: below that there are too few lifters to tell apart, and "stronger
# than 1%" would only put people off. The app says "under 5%" instead.
LEVELS = [*range(5, 100, 5), 97.5, 99]
# Outside these GRIT gives no level rather than a guess: too few people compete
AGES = (18, 75)
BODYWEIGHTS = {"M": (55, 160), "F": (45, 130)}

AGE_KNOTS = [18, 23, 30, 45, 75]
# Inner bodyweight knots, as shares of lifters
BW_KNOT_SHARES = [0.1, 0.3, 0.5, 0.7, 0.9]


class Model:
    def __init__(self, levels, ages, bodyweights, knots, coefficients):
        self.levels = np.asarray(levels, float)
        self.ages = tuple(ages)
        self.bodyweights = {s: tuple(v) for s, v in bodyweights.items()}
        # knots[sex] = (bodyweight in kg, age)
        self.knots = knots
        self.surfaces = {s: Surface(*k) for s, k in knots.items()}
        # coefficients[sex][lift][level][term], for log(kg)
        self.coefficients = {s: {k: np.asarray(v, float) for k, v in x.items()} for s, x in coefficients.items()}

    @classmethod
    def load(cls, path=PATH):
        d = json.loads(Path(path).read_text())
        sexes = d["sexes"]
        return cls(
            d["levels"],
            d["ages"],
            {s: v["bodyweights"] for s, v in sexes.items()},
            {s: (v["bodyweightKnots"], v["ageKnots"]) for s, v in sexes.items()},
            {s: v["lifts"] for s, v in sexes.items()},
        )

    def save(self, released: str, path=PATH):
        sexes = {
            s: {
                "bodyweights": self.bodyweights[s],
                "bodyweightKnots": self.knots[s][0],
                "ageKnots": self.knots[s][1],
                "lifts": {k: v.round(5).tolist() for k, v in self.coefficients[s].items()},
            }
            for s in SEXES
        }
        d = {
            "source": "OpenPowerlifting",
            "released": released,
            "levels": self.levels.tolist(),
            "ages": self.ages,
            "sexes": sexes,
        }
        Path(path).write_text(json.dumps(d, separators=(",", ":")) + "\n")

    def covers(self, sex, bodyweight, age):
        lo, hi = self.bodyweights[sex]
        return (bodyweight >= lo) & (bodyweight <= hi) & (age >= self.ages[0]) & (age <= self.ages[1])

    def quantiles(self, sex, lift, bodyweight, age) -> np.ndarray:
        """The lift in kg at each level, one row per person."""
        return np.exp(self.surfaces[sex].basis(bodyweight, age) @ self.coefficients[sex][lift].T)

    def percentile(self, sex, lift, bodyweight, age, kg) -> np.ndarray:
        """The share of lifters below `kg`, from 5 (or less) to 99 (or more)."""
        q = self.quantiles(sex, lift, np.atleast_1d(bodyweight), np.atleast_1d(age))
        return np.array([np.interp(x, row, self.levels) for x, row in zip(np.atleast_1d(kg), q)])


def build(rows: pd.DataFrame) -> Model:
    """Fits every percentile for each sex and lift."""
    knots, coefficients = {}, {}
    for sex in SEXES:
        lo, hi = BODYWEIGHTS[sex]
        r = rows[rows.sex == sex]
        # Lifters just past the ends still say something about them
        r = r[r.bodyweight.between(lo * 0.9, hi * 1.1) & (r.age <= AGES[1] + 5)]
        inner = np.quantile(r.bodyweight, BW_KNOT_SHARES).round(1).tolist()
        knots[sex] = ([lo, *inner, hi], AGE_KNOTS)
        x = Surface(*knots[sex]).basis(r.bodyweight, r.age)
        coefficients[sex] = {}
        for lift in LIFTS:
            y = np.log(r[lift].to_numpy())
            out, b = [], None
            for level in LEVELS:
                b = fit(x, y, level / 100, start=b)
                out.append(b)
            coefficients[sex][lift] = np.stack(out)
    return Model(LEVELS, AGES, BODYWEIGHTS, knots, coefficients)
