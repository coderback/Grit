"""Trains the micronutrient estimator, tests it, and writes what passes.

    python -m micronutrients.train

Each nutrient passes or fails on its own; only those that pass are written, with
the cases the backend's test compares against, the sample CI uses and the report.
The rules are in evaluate.py.
"""

import argparse
import json
import sys
import time
from textwrap import shorten
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from portions.data import read_foods

from .baselines import category_median, nearest_name
from .data import DAILY, FOLDS, MACROS, NAME, RELEASE, TEST, TUNE, download, prepare, read, split
from .evaluate import COVERS, MATTERS, MAX_MISS, MIN_ANSWERED, MIN_PRECISION, MIN_RIGHT, Score, median_miss, score, table
from .features import all_terms, matrix, vocabulary
from .ingredients import shares
from .model import KNOWN_WORDS, MIN_READ, PATH, PARTS, Model, fit, telling_terms, to_scale, width

ML = Path(__file__).resolve().parents[1]
REPORT = ML / "reports/micronutrients.md"
SAMPLE_SIZE = 1000
SAMPLE = ML / "samples/micronutrients.csv"
CASES = PATH.parents[1] / "src/food/__fixtures__/micronutrients.json"

# The widest ranges worth answering with, tried on the tuning brands. The typical
# miss there must be this much, to leave room for brands that turn out harder
WIDTHS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2]
TUNED_MISS = MAX_MISS - 0.03
NAMES = {
    "calcium_mg": "Calcium", "iron_mg": "Iron", "potassium_mg": "Potassium",
    "vit_c_mg": "Vitamin C", "vit_d_ug": "Vitamin D",
}

_x = _y = _names = None


def _start(x, y, names):
    global _x, _y, _names
    _x, _y, _names = x, y, names


def _terms(nutrient):
    has = ~np.isnan(_y[nutrient])
    return nutrient, telling_terms(_x[has], _y[nutrient][has])


def _fit(job):
    nutrient, part, kept = job
    has = ~np.isnan(_y[nutrient])
    return nutrient, part, fit(_x[has][:, kept], _y[nutrient][has], [_names[j] for j in kept], part)


def forests(rows, products, mask) -> dict[str, dict]:
    rows, products = rows[mask], [products[i] for i in np.flatnonzero(mask)]
    vocab = vocabulary(products)
    x = matrix(rows, products, vocab)
    y = {k: to_scale(rows[k].to_numpy(), daily) for k, daily in DAILY.items()}
    with ProcessPoolExecutor(4, initializer=_start, initargs=(x, y, [*MACROS, *vocab])) as pool:
        kept = dict(pool.map(_terms, DAILY))
        out = {k: {} for k in DAILY}
        for k, part, forest in pool.map(_fit, [(k, part, kept[k]) for k in DAILY for part in PARTS]):
            out[k][part] = forest
    return out


def common_words(products) -> list[str]:
    seen = Counter(t for p in products for t in p if " " not in t and ":" not in t)
    return [w for w, _ in seen.most_common(KNOWN_WORDS)]


def scores(model: Model, rows, products, others, widest=None) -> dict[str, list[Score]]:
    """Each nutrient's score at each width, or at the model's own."""
    x = model.table(rows, products)
    readable = np.array([model.read(i) for i in rows.ingredients]) >= MIN_READ
    out = {}
    for k in model.data["nutrients"]:
        daily = DAILY[k]
        has = rows[k].notna().to_numpy()
        middle, low, high = (a[has] for a in model.predict(x, k))
        wide = width(low, high, daily)
        tried = widest or [model.data["nutrients"][k]["widest"]]
        out[k] = [
            score(k, daily, rows[k].to_numpy()[has], middle, low, high, readable[has] & (wide <= w),
                  {n: b[k].to_numpy()[has] for n, b in others.items()})
            for w in tried
        ]
    return out


def choose(tried: list[Score]) -> int:
    """The widest range that still does well; if none does, the closest."""
    good = [i for i, s in enumerate(tried) if s.miss <= TUNED_MISS and not s.problems]
    if good:
        return good[-1]
    enough = [i for i, s in enumerate(tried) if s.answered >= 0.3] or range(len(tried))
    return min(enough, key=lambda i: tried[i].miss)


def example_cases(model: Model, rows) -> dict:
    """What the backend's copy must read and estimate the same."""
    rows = rows[rows.ingredients.str.len() < 900].sample(120, random_state=3).reset_index(drop=True)
    x = model.table(rows)
    guesses = {k: model.predict(x, k) for k in model.data["nutrients"]}
    out = []
    for i, r in rows.iterrows():
        estimates = {}
        if model.read(r.ingredients) >= MIN_READ:
            for k, (middle, low, high) in guesses.items():
                if width(low[i], high[i], DAILY[k]) <= model.data["nutrients"][k]["widest"]:
                    estimates[k] = [float(f"{v[i]:.6g}") for v in (middle, low, high)]
        out.append({
            "name": r["name"], "ingredients": r.ingredients,
            "nutrients": {m: float(r[m]) for m in MACROS if not np.isnan(r[m])},
            "estimates": estimates,
        })
    lists = [[t, [[" ".join(w), round(s, 6)] for w, s in shares(t)]] for t in TRICKY]
    return {"lists": lists, "foods": out}


# Ways lists are written that the two readers could take differently
TRICKY = [
    "Enriched flour (wheat flour, niacin, reduced iron), water, contains 2% or less of: salt, yeast. Contains: wheat",
    "Wheat Flour (Wheat Flour, Calcium Carbonate, Iron, Niacin, Thiamin), Water, Oats (12%), Salt 1.2%",
    "Tomates 62,5 %, eau, crème fraîche (lait), sel",
    "Potatoes, contains less than 2% of salt, oil.",
    "Ingredients: 2% milk, 70% cocoa, sugar; vitamin D3",
    "Sugar, vegetable oil (may contain soybean oil, palm oil), salt. May contain nuts",
    "(water, salt), tomato [puree {tomato}], ))",
    "",
]


def report(result: dict[str, Score], model: Model, rows, products, counts) -> str:
    pct = lambda v: "–" if np.isnan(v) else f"{v:.0%}"
    three = lambda v: f"{float(f'{v:.3g}'):,.10g}"
    lower = lambda k: NAMES[k][0].lower() + NAMES[k][1:]
    line = lambda cells: "| " + " | ".join(map(str, cells)) + " |"
    grid = lambda head, body: "\n".join([line(head), "|" + "---|" * len(head), *map(line, body)])
    passed = [k for k, s in result.items() if not s.problems]
    failed = [k for k in result if k not in passed]
    main_table = grid(
        ["", "Labels", "Answers for", "Typical miss", "Good source right", "Its good sources that are", "Good sources it finds", "Range holds the label", "Result"],
        [[NAMES[k], f"{s.foods:,}", pct(s.answered), pct(s.miss), pct(s.right), pct(s.precision), pct(s.found), pct(s.covers),
          "**passed**" if not s.problems else "failed"] for k, s in result.items()],
    )
    simpler = grid(
        ["", "Miss: GRIT", "Category", "Nearest food", "Good source: GRIT", "Category", "Nearest food"],
        [[NAMES[k], pct(s.miss), pct(s.baselines["category"][0]), pct(s.baselines["nearest"][0]),
          f"{s.right:.1%}", f"{s.baselines['category'][1]:.1%}", f"{s.baselines['nearest'][1]:.1%}"] for k, s in result.items()],
    )
    why = "\n".join(f"- **{NAMES[k]}:** {'; '.join(result[k].problems)}." for k in failed)

    x = model.table(rows, products)
    readable = np.array([model.read(i) for i in rows.ingredients]) >= MIN_READ
    kinds = rows.category.value_counts().index[:15]
    by_kind, examples = {c: [c] for c in kinds}, []
    for k in passed:
        daily, label = DAILY[k], rows[k].to_numpy()
        middle, low, high = model.predict(x, k)
        ok = readable & (width(low, high, daily) <= model.data["nutrients"][k]["widest"]) & ~np.isnan(label)
        for c in kinds:
            here = ok & (rows.category == c).to_numpy()
            matters = here & ((middle >= MATTERS * daily) | (label >= MATTERS * daily))
            by_kind[c].append(f"{median_miss(middle[here], label[here], daily):.0%} of {matters.sum():,}" if matters.sum() >= 50 else "–")
        pick = np.random.default_rng(5).choice(np.flatnonzero(ok & (label >= MATTERS * daily)), 5, replace=False)
        unit = k.rsplit("_", 1)[1]
        examples += [[shorten(rows.name[i].title(), 50, placeholder="…"), NAMES[k], f"{three(label[i])} {unit}", f"≈ {three(middle[i])} ({three(low[i])} to {three(high[i])})"] for i in pick]

    return f"""# Micronutrient estimates: accuracy report

Written by `python -m micronutrients.train`. Don't edit the numbers by hand.

Labels leave most vitamins and minerals out. This works out likely amounts from
the ingredients list, the product's name and the calories and macros, and gives
a range. A value from a label or a lab always wins.

- **Data:** USDA FoodData Central's branded foods, {RELEASE} release (public
  domain): {counts["products"]:,} US products from {counts["all_brands"]:,} brands.
- **Test:** {counts["test"]:,} products from {counts["brands"]:,} brands the model never saw. A product
  whose ingredients list matches one in the test was kept out of training too.
- **Shipped:** {", ".join(lower(k) for k in passed) or "nothing"}. **Stays hidden:** {", ".join(lower(k) for k in failed) or "none of the five tested"}.

## The test

{main_table}

- **Answers for:** the model says nothing when its range is wide or it can't
  read the list. Everything to the right is on the foods it answers for.
- **Typical miss:** half of foods are closer than this. Counted only where the
  label or the estimate has at least {MATTERS:.0%} of a day's worth in 100 g, because most
  foods have next to none and answering zero would look accurate.
- **Good source:** 15% of a day's worth in 100 g.
- **Range:** meant to hold the label's amount for 80% of foods or more.

To pass, a nutrient needs a typical miss of at most {MAX_MISS:.0%}, good source right for
at least {MIN_RIGHT:.0%}, at least {MIN_PRECISION:.0%} of the foods it calls a good source to be one, a range
that holds {COVERS[0]:.0%} to {COVERS[1]:.0%} of labels, an answer for at least {MIN_ANSWERED:.0%} of foods, and to beat
both simpler methods.

{f"Why the others failed:{chr(10)}{chr(10)}{why}" if failed else ""}

## Against simpler methods

On the same foods: the middle value for the product's USDA category, and the
lab-tested USDA food with the closest name.

{simpler}

## By kind of food

The typical miss, and how many foods it's over (at least 50), for the test's
most common categories.

{grid(["", *(NAMES[k] for k in passed)], by_kind.values())}

## Examples

Picked at random from the test, per 100 g.

{grid(["Product", "", "Label", "Estimate"], examples)}

## Limits

- **US labels only.** Trained and tested on them, and on English ingredients
  lists. How well it does elsewhere isn't measured. The UK, for one, adds
  calcium and iron to most white flour by law.
- **Labels aren't lab results.** They're rounded, and US rules let a food have
  up to 20% less of a nutrient it naturally contains than its label says. The
  miss includes that.
- **Magnesium, zinc, phosphorus, selenium, and vitamins A, B, E and K aren't
  tested.** At most 7% of labels give each, mostly foods with it added, so a
  test on those would say nothing about the rest. They stay hidden.
- Amounts of ingredients are guessed from their order in the list.

## How the test was settled

The rules were committed before any model was trained. One brand in {FOLDS} was held
out for the test and another for tuning; the settings, and how wide a range is
worth answering with, were chosen on the tuning brands alone.
"""


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", type=Path, default=ML / f"data/branded/{NAME}.zip")
    p.add_argument("--no-test", action="store_true", help="stop after tuning")
    args = p.parse_args()
    t = time.time()
    say = lambda *a: print(f"[{time.time() - t:4.0f} s]", *a, flush=True)

    rows = prepare(*read(download(args.data)))
    generic = read_foods()
    generic = generic[generic.source == "fdc"].reset_index(drop=True)
    products = all_terms(rows)
    say(f"{len(rows):,} products, {rows.brand.nunique():,} brands")

    def baselines(train, asked):
        asked = asked.reset_index(drop=True)
        return {"category": category_median(train, asked), "nearest": nearest_name(generic, asked)}

    def subset(mask):
        return rows[mask].reset_index(drop=True), [products[i] for i in np.flatnonzero(mask)]

    # 1. How wide a range is worth answering with, on the tuning brands
    train, tune = split(rows, TUNE, without=(TEST,))
    asked, asked_products = subset(tune)
    words = common_words(subset(train)[1])
    tuning = Model.build(forests(rows, products, train), dict.fromkeys(DAILY, 0.0), words, RELEASE)
    tried = scores(tuning, asked, asked_products, baselines(rows[train], asked), WIDTHS)
    widths = {k: WIDTHS[choose(s)] for k, s in tried.items()}
    say("Tuning brands")
    print(table([s[choose(s)] for s in tried.values()]).assign(widest=list(widths.values())).round(3).T.to_string())
    if args.no_test:
        return

    # 2. The test: brands neither trained on nor tuned on
    train, test = split(rows, TEST)
    asked, asked_products = subset(test)
    trained = subset(train)
    fitted = forests(rows, products, train)
    model = Model.build(fitted, widths, common_words(trained[1]), RELEASE)
    result = {k: s[0] for k, s in scores(model, asked, asked_products, baselines(rows[train], asked)).items()}
    say("Held-out brands")
    print(table(list(result.values())).round(3).T.to_string())
    passed = [k for k, s in result.items() if not s.problems]
    counts = {"products": len(rows), "train": train.sum(), "test": test.sum(), "brands": rows.brand[test].nunique(), "all_brands": rows.brand.nunique()}
    REPORT.write_text(report(result, model, asked, asked_products, counts))
    say(f"Report: {REPORT}")
    if not passed:
        print("Nothing passed, so nothing is shipped")
        sys.exit(1)

    shipped = Model.build({k: fitted[k] for k in passed}, widths, common_words(trained[1]), RELEASE)
    shipped.save()
    shipped = Model.load()
    CASES.write_text(json.dumps(example_cases(shipped, asked), indent=1) + "\n")
    few = asked.sample(SAMPLE_SIZE, random_state=9)
    others = baselines(rows[train], few)
    few = few.reset_index(drop=True)[["name", "ingredients", *MACROS, *passed]]
    for name, guess in others.items():
        few = few.join(guess[passed].add_prefix(f"{name}:"))
    few.to_csv(SAMPLE, index=False, float_format="%.5g")
    say(f"Shipped: {', '.join(passed)} ({PATH.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
