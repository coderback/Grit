"""Trains the strength levels, tests them, and writes them only if they pass.

    python -m strength.train [--data path/to/openpowerlifting-latest.zip]

Writes the model the backend ships, the cases its test compares against, the
sample CI uses, and the report.
"""

import argparse
import json
import os
import sys
from pathlib import Path

# One process per core, so each does its sums on one thread. Read by NumPy as it loads.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np  # noqa: E402

from .data import LIFTS, SEXES, YEARS, download, prepare, read, small_sample
from .evaluate import MIN_GROUP, TOLERANCE, Result, check, covered, cross_validate
from .model import AGES, BODYWEIGHTS, PATH, Model

ML = Path(__file__).resolve().parents[1]
SAMPLE = ML / "samples/strength.csv"
REPORT = ML / "reports/strength-levels.md"
CASES = PATH.parents[1] / "src/workouts/strength-levels.cases.json"
SEX_NAMES = {"M": "Men", "F": "Women"}


def example_cases(model: Model) -> list[dict]:
    """People and lifts across the range, for the backend to agree with."""
    rng = np.random.default_rng(9)
    cases = []
    for sex in SEXES:
        for lift in LIFTS:
            for _ in range(8):
                bw = round(float(rng.uniform(*BODYWEIGHTS[sex])), 1)
                age = int(rng.integers(AGES[0], AGES[1] + 1))
                middle = model.quantiles(sex, lift, [bw], [age])[0][len(model.levels) // 2]
                kg = round(float(middle * rng.uniform(0.5, 1.6)), 1)
                p = float(model.percentile(sex, lift, bw, age, kg)[0])
                cases.append(dict(sex=sex, lift=lift, bodyweightKg=bw, age=age, kg=kg, percentile=round(p, 2)))
    return cases


def table(columns, rows) -> str:
    out = ["| " + " | ".join(columns) + " |", "|" + "---|" * len(columns)]
    return "\n".join(out + ["| " + " | ".join(str(c) for c in r) + " |" for r in rows])


def report(result: Result, model: Model, rows, released: str) -> str:
    used = covered(model, rows)
    n = used.groupby("sex").size()
    cal = result.calibration.assign(off=lambda d: d.worst.map("{:+.1f}".format))
    wide = cal.pivot(index=["sex", "group", "lifters"], columns="lift", values="off").reset_index()
    order = {g: i for i, g in enumerate(dict.fromkeys(cal.group))}
    wide = wide.sort_values(["sex", "group"], key=lambda c: c.map(order) if c.name == "group" else -c.map(ord))
    folds = result.folds.assign(off=lambda d: d.worst.map("{:+.1f}".format))
    folds = folds.pivot(index=["sex", "lift"], columns="fold", values="off").reset_index()
    baselines = [c for c in result.losses.columns if c not in ("sex", "lift", "GRIT")]
    gain = [
        [SEX_NAMES[r.sex], r.lift, f"{r['GRIT']:.2f}", *(f"{r[b]:.2f} ({(r['GRIT'] / r[b] - 1) * 100:+.0f}%)" for b in baselines)]
        for _, r in result.losses.iterrows()
    ]
    middle = list(model.levels).index(50)
    examples = [
        [SEX_NAMES[s], f"{bw} kg", age, *(f"{model.quantiles(s, k, [bw], [age])[0][middle]:.0f}" for k in LIFTS)]
        for s, bw, age in [("M", 70, 25), ("M", 90, 25), ("M", 90, 45), ("M", 90, 65), ("F", 60, 25), ("F", 75, 25), ("F", 75, 45), ("F", 75, 65)]
    ]
    worst = result.calibration[result.calibration.gated].worst.abs().max()
    status = "**passed**" if result.passed else "**failed**: " + "; ".join(result.problems)
    return f"""# Strength levels: accuracy report

Written by `python -m strength.train`. Don't edit the numbers by hand.

- **Data:** OpenPowerlifting, {released} release (public domain).
- **Lifters:** {n["M"]:,} men and {n["F"]:,} women. Raw, full-power meets in the {YEARS} years
  before the release; adults; each lifter once, at their latest meet.
- **Covers:** ages {AGES[0]}–{AGES[1]}; bodyweights {BODYWEIGHTS["M"][0]}–{BODYWEIGHTS["M"][1]} kg (men) and
  {BODYWEIGHTS["F"][0]}–{BODYWEIGHTS["F"][1]} kg (women). Outside these GRIT gives no level.
- **Result:** {status}. The worst group with {MIN_GROUP:,}+ lifters is {worst:.1f} points out
  (limit {TOLERANCE:g}).

## Calibration

If GRIT says "stronger than 40%", are 40% of lifters really below that? Each
number is the largest miss at any percentile, in points. Every lifter is scored
by a model that never saw their meet (five rounds, a fifth of the meets each).

{table(["", "Group", "Lifters", *LIFTS], [[SEX_NAMES[r.sex], r.group, f"{r.lifters:,}", *(r[k] for k in LIFTS)] for _, r in wide.iterrows()])}

A minus means lifters are stronger than the model expects. The lightest groups
lean that way because lifters just under a weight-class limit have cut weight
to make it. The model smooths over that on purpose: GRIT's users haven't.

### Round by round

Each round's largest miss for all lifters of that sex, before the five are put
together, where highs and lows partly cancel out. This is how much the crowd at
one set of meets differs from another, so read a level as "about", give or take
a few points.

{table(["", "Lift", *(f"Round {i}" for i in sorted(result.folds.fold.unique()))], [[SEX_NAMES[r.iloc[0]], r.iloc[1], *r.iloc[2:]] for _, r in folds.iterrows()])}

## Against simpler methods

Average quantile loss in kg on held-out meets; lower is better.

{table(["", "Lift", "GRIT", *baselines], gain)}

## What the middle lifter lifts (kg)

{table(["", "Bodyweight", "Age", *LIFTS], examples)}

## Limits

- **People who compete are stronger than people who train.** A low level here
  isn't weak. The app says so wherever it shows one.
- **Estimated against real:** users' numbers are one-rep maxes estimated from
  sets of up to 10 reps (Epley); these are lifts done in front of judges, to
  competition depth and with a pause on the bench.
- Bench-only and deadlift-only specialists aren't included.
- Lifters whose age isn't recorded (about 1 in 9 entries) are left out.
- There are too few entries in the Mx category to fit, so people who haven't
  given a sex, or chose "other", see both comparisons.

## How the test was settled

The first version was tested on one random quarter of the meets and failed:
groups missed by up to 6.9 points. Two very different models missed by the same
amounts there, yet both were within about 2 points on their training lifters, so
the misses came from which meets landed in that quarter (a national
championship falls entirely on one side). Testing on every meet in turn
replaced it. The 3-point limit, the groups and the baselines didn't change.

Two things were simplified because percentiles crossed in the corners where few
people compete (women over 70 at 115 kg, say): the model has one term for age
and bodyweight together rather than a full grid, and the scale starts at 5%
rather than 1%.
"""


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", type=Path, default=ML / "data/openpowerlifting-latest.zip")
    raw, released = read(download(p.parse_args().data))
    rows = prepare(raw, released)
    print(f"{len(rows):,} lifters, released {released}")

    result, model = cross_validate(rows)
    _, problems = check(model, rows)
    result.problems += [f"final model, {p}" for p in problems]
    REPORT.write_text(report(result, model, rows, released))
    print(f"Report: {REPORT}")
    if not result.passed:
        print("Not shipped:", *result.problems, sep="\n- ")
        sys.exit(1)

    model.save(released)
    CASES.write_text(json.dumps(example_cases(Model.load()), indent=2) + "\n")
    small_sample(rows, per_sex=5000).to_csv(SAMPLE, index=False)
    print(f"Passed. Model: {PATH}")


if __name__ == "__main__":
    main()
