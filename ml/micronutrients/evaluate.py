"""The gate, written before any model was trained.

Each nutrient passes or fails on its own, on brands the model never saw. A
model may decline to answer for a food; it's scored on the foods it answers,
and how many that is gets reported.

What counts as a miss. Most foods have next to none of most nutrients, so
"typically within 25%" is easy to pass by answering zero. The miss is therefore
scored only where it matters: foods where the label or the estimate has at
least 5% of a day's worth in 100 g. It's the difference as a share of the
label's amount (or of that 5%, when the label has less).

A nutrient passes if, on the foods answered:
1. the median miss is at most 25%, and below both baselines' on the same foods;
2. "good source" (15% of a day's worth in 100 g) is called right for at least
   85% of foods, and more often than either baseline;
3. at least 70% of the foods it calls a good source are one. Otherwise a
   nutrient few foods have would pass (2) by never being called;
4. its range holds the label's amount for 75% to 95% of foods (80% intended);
5. it answers for at least 30% of foods, or it isn't worth showing.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd

MATTERS = 0.05
GOOD_SOURCE = 0.15

MAX_MISS = 0.25
MIN_RIGHT = 0.85
MIN_PRECISION = 0.70
COVERS = (0.75, 0.95)
MIN_ANSWERED = 0.30


def misses(estimate: np.ndarray, label: np.ndarray, daily: float) -> np.ndarray:
    """The miss for each food where the amount matters."""
    floor = MATTERS * daily
    matters = (estimate >= floor) | (label >= floor)
    return (np.abs(estimate - label) / np.maximum(label, floor))[matters]


def median_miss(estimate, label, daily) -> float:
    m = misses(np.asarray(estimate, float), np.asarray(label, float), daily)
    return float(np.median(m)) if len(m) else np.nan


def good_source(estimate, label, daily) -> tuple[float, float, float]:
    """How often the call is right, how often a "yes" is, and how many it finds."""
    said, true = np.asarray(estimate) >= GOOD_SOURCE * daily, np.asarray(label) >= GOOD_SOURCE * daily
    both = (said & true).sum()
    return (
        float((said == true).mean()),
        float(both / said.sum()) if said.any() else np.nan,
        float(both / true.sum()) if true.any() else np.nan,
    )


@dataclass
class Score:
    nutrient: str
    foods: int
    answered: float
    miss: float
    right: float
    precision: float
    found: float
    covers: float
    baselines: dict[str, tuple[float, float]]  # miss, right
    problems: list[str]


def score(nutrient, daily, label, estimate, low, high, answered, baselines) -> Score:
    """`answered` marks the foods the model speaks for; `baselines` are estimates by name."""
    label, estimate, low, high = (np.asarray(x, float) for x in (label, estimate, low, high))
    a = np.asarray(answered, bool)
    if not a.any():
        return Score(nutrient, len(label), 0.0, *[np.nan] * 5, {}, ["answers for no foods"])
    miss = median_miss(estimate[a], label[a], daily)
    right, precision, found = good_source(estimate[a], label[a], daily)
    # A label rounds, so an amount just outside the range still counts
    slack = 0.01 * daily
    covers = float(((label[a] >= low[a] - slack) & (label[a] <= high[a] + slack)).mean())
    others = {}
    for name, b in baselines.items():
        b = np.asarray(b, float)[a]
        others[name] = (median_miss(b, label[a], daily), good_source(b, label[a], daily)[0])

    problems = []
    if not miss <= MAX_MISS:
        problems.append(f"typical miss {miss:.0%}, over {MAX_MISS:.0%}")
    if not right >= MIN_RIGHT:
        problems.append(f"good source right {right:.0%}, under {MIN_RIGHT:.0%}")
    if np.isnan(precision):
        problems.append("never calls anything a good source")
    elif precision < MIN_PRECISION:
        problems.append(f"{precision:.0%} of its good sources are, under {MIN_PRECISION:.0%}")
    if not COVERS[0] <= covers <= COVERS[1]:
        problems.append(f"range holds the label {covers:.0%} of the time")
    if a.mean() < MIN_ANSWERED:
        problems.append(f"answers for only {a.mean():.0%} of foods")
    for name, (m, r) in others.items():
        if not miss < m:
            problems.append(f"no closer than {name}")
        if not right > r:
            problems.append(f"no better at good sources than {name}")
    return Score(nutrient, len(label), float(a.mean()), miss, right, precision, found, covers, others, problems)


def table(scores: list[Score]) -> pd.DataFrame:
    return pd.DataFrame([
        {
            "nutrient": s.nutrient, "foods": s.foods, "answered": s.answered, "miss": s.miss,
            "right": s.right, "precision": s.precision, "found": s.found, "covers": s.covers,
            **{f"{n} miss": m for n, (m, _) in s.baselines.items()},
            **{f"{n} right": r for n, (_, r) in s.baselines.items()},
            "problems": "; ".join(s.problems) or "passed",
        }
        for s in scores
    ])
