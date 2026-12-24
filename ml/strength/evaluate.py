"""Do the strength levels pass their gate on lifters they haven't seen?

The gate:
1. calibrated on held-out meets: within 3 points at every level, for each sex
   and lift, overall and in every bodyweight and age band with at least 1,000
   lifters;
2. rising: a heavier lift always gives a higher percentile;
3. useful: a lower quantile loss than every baseline.

Meets are split into five parts. Each part is scored by a model fitted on the
other four, so every lifter is judged by one that never saw their meet.
"""

import os
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from .data import FOLDS, LIFTS, SEXES
from .quantiles import pinball
from .model import LEVELS, Model, build

TOLERANCE = 3.0
MIN_GROUP = 1000
AGE_BANDS = [(18, 24), (24, 30), (30, 40), (40, 50), (50, 60), (60, 76)]
BW_BANDS = {
    "M": [(55, 67), (67, 75), (75, 83), (83, 93), (93, 105), (105, 120), (120, 161)],
    "F": [(45, 52), (52, 57), (57, 63), (63, 69), (69, 76), (76, 84), (84, 131)],
}


def sex_only(train, test, lift, taus):
    """Everyone of the same sex, whatever they weigh."""
    return np.tile(np.quantile(train[lift], taus), (len(test), 1))


def allometric(train, test, lift, taus):
    """Lift per kg of bodyweight to the power 2/3, the textbook scaling."""
    q = np.quantile(train[lift] / train.bodyweight ** (2 / 3), taus)
    return np.outer(test.bodyweight ** (2 / 3), q)


def weight_class(train, test, lift, taus):
    """A table by weight class with no ages, as most strength charts are."""
    bands = BW_BANDS[train.sex.iloc[0]]
    edges = [b[0] for b in bands[1:]]
    cls = np.digitize(train.bodyweight, edges)
    q = np.stack([np.quantile(train[lift][cls == i], taus) for i in range(len(bands))])
    return q[np.digitize(test.bodyweight, edges)]


BASELINES = {"sex only": sex_only, "bodyweight to the 2/3": allometric, "weight-class table": weight_class}


@dataclass
class Result:
    # A row per sex, lift and group: how far off the worst level is, in points
    calibration: pd.DataFrame
    # A row per sex, lift and fold: the same, before the folds are put together
    folds: pd.DataFrame
    # A row per sex and lift: quantile loss in kg, for GRIT and the baselines
    losses: pd.DataFrame
    problems: list[str] = field(default_factory=list)

    @property
    def passed(self):
        return not self.problems


def covered(model: Model, rows: pd.DataFrame) -> pd.DataFrame:
    ok = np.zeros(len(rows), bool)
    for sex in SEXES:
        ok |= ((rows.sex == sex) & model.covers(sex, rows.bodyweight, rows.age)).to_numpy()
    return rows[ok]


def not_rising(model: Model) -> list[str]:
    """Checked at every year of age and 60 bodyweights, corners included."""
    out = []
    for sex in SEXES:
        (lo, hi), (young, old) = model.bodyweights[sex], model.ages
        bw, age = (m.ravel() for m in np.meshgrid(np.linspace(lo, hi, 60), np.arange(young, old + 1), indexing="ij"))
        for lift in LIFTS:
            if not (np.diff(model.quantiles(sex, lift, bw, age), axis=1) > 0).all():
                out.append(f"{sex} {lift}: a heavier lift doesn't always give a higher percentile")
    return out


def offsets(y, q, levels):
    """Points between the share of lifters really below each line and its level."""
    y = np.asarray(y)[:, None]
    # Lifts come in 2.5 kg steps, so some sit exactly on a line; half count as below
    return ((y < q) + 0.5 * (y == q)).mean(axis=0) * 100 - levels


def groups_of(sex, rows):
    yield "all", np.ones(len(rows), bool)
    for a, b in BW_BANDS[sex]:
        yield f"{a}–{b} kg", rows.bodyweight.between(a, b, inclusive="left").to_numpy()
    for a, b in AGE_BANDS:
        yield f"age {a}–{b - 1}", rows.age.between(a, b, inclusive="left").to_numpy()


def calibration(sex, lift, rows, q, levels) -> list[dict]:
    out = []
    for name, m in groups_of(sex, rows):
        if m.any():
            off = offsets(rows[lift].to_numpy()[m], q[m], levels)
            i = int(np.abs(off).argmax())
            out.append(
                dict(sex=sex, lift=lift, group=name, lifters=int(m.sum()), worst=off[i], level=levels[i],
                     gated=bool(m.sum() >= MIN_GROUP))
            )
    return out


def too_far(rows: list[dict], tolerance=TOLERANCE) -> list[str]:
    return [
        f"{r['sex']} {r['lift']}, {r['group']}: {r['worst']:+.1f} points at {r['level']:g}%"
        for r in rows
        if r["gated"] and abs(r["worst"]) > tolerance
    ]


def cross_validate(rows: pd.DataFrame) -> tuple[Result, Model]:
    """The test result, and the model to ship: the same method on every lifter."""
    with ProcessPoolExecutor(os.cpu_count() or 1) as pool:
        *models, final = pool.map(build, [*(rows[rows.fold != f] for f in range(FOLDS)), rows])
    rows = covered(models[0], rows)
    levels = np.asarray(LEVELS, float)
    taus = levels / 100
    cal, folds, losses, problems = [], [], [], []
    for f, t in enumerate(models):
        problems += [f"round {f + 1}, {p}" for p in not_rising(t)]
    for sex in SEXES:
        parts = [rows[(rows.sex == sex) & (rows.fold == f)] for f in range(FOLDS)]
        others = [rows[(rows.sex == sex) & (rows.fold != f)] for f in range(FOLDS)]
        together = pd.concat(parts)
        for lift in LIFTS:
            y = together[lift].to_numpy()
            qs = [t.quantiles(sex, lift, p.bodyweight, p.age) for t, p in zip(models, parts)]
            for f, (p, q) in enumerate(zip(parts, qs)):
                off = offsets(p[lift], q, levels)
                i = int(np.abs(off).argmax())
                folds.append(dict(sex=sex, lift=lift, fold=f + 1, lifters=len(p), worst=off[i]))
            q = np.concatenate(qs)
            found = calibration(sex, lift, together, q, levels)
            cal += found
            problems += too_far(found)
            loss = lambda q: float(np.mean([pinball(y, q[:, i], p) for i, p in enumerate(taus)]))
            row = {"sex": sex, "lift": lift, "GRIT": loss(q)}
            for name, baseline in BASELINES.items():
                row[name] = loss(np.concatenate([baseline(o, p, lift, taus) for o, p in zip(others, parts)]))
                if row["GRIT"] >= row[name]:
                    problems.append(f"{sex} {lift}: no better than '{name}'")
            losses.append(row)
    return Result(pd.DataFrame(cal), pd.DataFrame(folds), pd.DataFrame(losses), problems), final


def check(model: Model, rows: pd.DataFrame, tolerance=TOLERANCE) -> tuple[pd.DataFrame, list[str]]:
    """Checks one model, such as the shipped file, against lifters."""
    rows = covered(model, rows)
    cal = []
    for sex in SEXES:
        r = rows[rows.sex == sex]
        for lift in LIFTS:
            cal += calibration(sex, lift, r, model.quantiles(sex, lift, r.bodyweight, r.age), model.levels)
    return pd.DataFrame(cal), too_far(cal, tolerance) + not_rising(model)
