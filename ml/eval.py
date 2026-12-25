"""Checks every model GRIT ships against a small sample of real data. CI runs it.

The full tests, on all the data, are in reports/. This one catches a model file
that was edited, truncated or built by code that has since changed.
"""

import json
import sys
from pathlib import Path

import pandas as pd

from micronutrients.data import DAILY
from micronutrients.evaluate import median_miss
from micronutrients.model import MIN_READ, width
from micronutrients.model import Model as Micronutrients
from portions.evaluate import miss
from portions.train import PATH as PORTIONS
from strength.evaluate import check
from strength.model import Model

SAMPLES = Path(__file__).parent / "samples"
# Small groups wander by a few points by chance, so this is looser than the
# 3 points the full test allows
SAMPLE_TOLERANCE = 6.0
# The full test allows a typical miss of 25%
SAMPLE_MISS = 0.30


def strength() -> list[str]:
    cal, problems = check(Model.load(), pd.read_csv(SAMPLES / "strength.csv"), SAMPLE_TOLERANCE)
    overall = cal[cal.group == "all"]
    print("Strength levels: largest miss in points, all sample lifters")
    print(overall[["sex", "lift", "lifters", "worst", "level"]].round(1).to_string(index=False))
    return problems


def portion_defaults() -> list[str]:
    rows = pd.read_csv(SAMPLES / "portions.csv")
    shipped = json.loads(PORTIONS.read_text())["portions"]["fdc"]
    ours = miss(rows.food.map(shipped).fillna(rows.usda), rows.eaten).mean()
    usda = miss(rows.usda, rows.eaten).mean()
    print(f"\nPortion defaults: average miss {ours:.3f} on {len(rows):,} diary entries, {usda:.3f} with USDA's defaults")
    return [] if ours < usda * 0.95 else ["Portion defaults aren't closer than USDA's"]


def micronutrients() -> list[str]:
    rows = pd.read_csv(SAMPLES / "micronutrients.csv")
    model, problems = Micronutrients.load(), []
    x = model.table(rows)
    readable = [model.read(i) >= MIN_READ for i in rows.ingredients]
    print("\nMicronutrients: typical miss on sample products from held-out brands")
    for k, m in model.data["nutrients"].items():
        middle, low, high = model.predict(x, k)
        a = readable & (width(low, high, DAILY[k]) <= m["widest"]) & rows[k].notna().to_numpy()
        ours = median_miss(middle[a], rows[k][a], DAILY[k])
        others = {n: median_miss(rows[f"{n}:{k}"][a], rows[k][a], DAILY[k]) for n in ("category", "nearest")}
        print(f"  {k}: {ours:.0%} on {a.sum()} foods; category {others['category']:.0%}, nearest food {others['nearest']:.0%}")
        if not (ours <= SAMPLE_MISS and ours < min(others.values())):
            problems.append(f"Micronutrient estimates for {k} are too far out")
    return problems


if __name__ == "__main__":
    failed = strength() + portion_defaults() + micronutrients()
    if failed:
        print("\nFailed:", *failed, sep="\n- ")
        sys.exit(1)
    print("\nPassed")
