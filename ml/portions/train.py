"""Works out the portion defaults, tests them, and writes them only if they pass.

    python -m portions.train

Writes the file the food importers read, the sample CI uses, and the report.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .data import FOOD_DATA, ML, download, read_diaries, read_foods, read_links
from .estimate import ALCOHOL, MIN_MATCH, Similar, survey_portions, tidy
from .evaluate import MARGIN, Result, evaluate, scored_foods

PATH = FOOD_DATA / "data/portions.json"
GUESSES = ML / "samples/portion-guesses.csv"
SAMPLE = ML / "samples/portions.csv"
REPORT = ML / "reports/portion-defaults.md"


def portions(diaries: pd.DataFrame, foods: pd.DataFrame, sources: list[str]) -> pd.DataFrame:
    """Every food that gets a new portion: source, id, name, grams, and how."""
    survey = foods[foods.id.str.startswith("fndds:")].drop_duplicates("id").set_index("id", drop=False)
    eaten = survey_portions(diaries, survey)
    direct = survey.loc[eaten.index].assign(grams=eaten, match=np.inf)

    learn = survey.assign(grams=eaten.reindex(survey.index).fillna(survey.serving_g))
    learn["entries"] = diaries.groupby("food").size().reindex(survey.index).fillna(0)
    learn = learn[learn.grams > 0]
    wanted = [s.strip() for group in sources for s in group.split(",")]
    rest = foods[foods.source.isin(wanted) & ~foods.id.str.startswith("fndds:")]
    # One drink, not a sitting's worth: see ALCOHOL
    rest = rest[rest.alcohol_g.fillna(0) < ALCOHOL].reset_index(drop=True)
    guesses = rest.join(Similar(learn, learn.grams, learn.entries).guess(rest))
    out = pd.concat([direct, guesses[guesses.match >= MIN_MATCH]], ignore_index=True)
    return out.assign(grams=out.grams.map(tidy))[["source", "id", "name", "grams", "match"]]


def save(found: pd.DataFrame, path: Path = PATH) -> None:
    by_source = {s: dict(zip(g.id, g.grams)) for s, g in found.groupby("source")}
    lines = []
    for source, grams in by_source.items():
        # One line per food, so a retrained file can be compared with the last
        rows = ",\n".join(
            f"   {json.dumps(i)}: {int(v) if v == int(v) else v}" for i, v in sorted(grams.items())
        )
        lines.append(f"  {json.dumps(source)}: {{\n{rows}\n  }}")
    about = "Grams people typically eat at one go. Made by ml/portions; see ml/reports/portion-defaults.md"
    path.write_text(f'{{\n "about": {json.dumps(about)},\n "portions": {{\n' + ",\n".join(lines) + "\n }\n}\n")


def sample(diaries: pd.DataFrame, foods: pd.DataFrame, n=8_000) -> pd.DataFrame:
    """Diary entries without who they belong to, next to USDA's defaults."""
    survey = scored_foods(foods)
    rows = diaries[diaries.food.isin(survey.index)].sample(n, random_state=9)
    rows = pd.DataFrame({"food": rows.food, "usda": rows.food.map(survey.serving_g), "eaten": rows.grams.round(1)})
    return rows.sort_values(["food", "eaten"])


def table(columns, rows) -> str:
    out = ["| " + " | ".join(columns) + " |", "|" + "---|" * len(columns)]
    return "\n".join(out + ["| " + " | ".join(str(c) for c in r) + " |" for r in rows])


def times(m: float) -> str:
    return f"{np.exp(m):.2f}×"


def report(r: Result, found: pd.DataFrame, foods: pd.DataFrame) -> str:
    counts = foods.assign(kind=np.where(foods.id.str.startswith("fndds:"), "survey", foods.source))
    total = counts.kind.value_counts()
    have = found.assign(kind=np.where(found.id.str.startswith("fndds:"), "survey", found.source)).kind.value_counts()
    labels = {
        "survey": "USDA survey foods",
        "fdc": "USDA's other foods",
        "cofid": "UK (CoFID)",
        "ciqual": "France (CIQUAL)",
        "cnf": "Canada (CNF)",
    }
    verdict = "**It passed.**" if not r.problems else "**It failed:** " + "; ".join(r.problems) + "."
    survey_rows = [(n, times(v.miss), f"{v.close:.0%}") for n, v in r.survey.iterrows()]
    ai_rows = [
        (n, times(v.miss), "" if n == "AI's guess" else f"{v.difference:+.2f} ({v.low:+.2f} to {v.high:+.2f})", "" if n == "AI's guess" else f"{v.wins:.0%}")
        for n, v in r.ai.iterrows()
    ]
    band_rows = [
        (f"{max(b.left, 0):g} to {b.right:g}" if np.isfinite(b.right) else f"over {b.left:g}", int(v.foods), times(v.ours), times(v.hundred), "yes" if b.left >= MIN_MATCH else "no")
        for b, v in r.bands.iterrows()
    ]
    names = {"cofid, ciqual": "UK, France", "fdc": "USDA's other foods", "cnf": "Canada"}
    replaced_rows = [
        (names[n], v.replaces, v.foods, times(v.before), times(v.after), "yes" if v.used else "no") for n, v in r.replaced.iterrows()
    ]
    return f"""# Portion defaults

How many grams a food starts on in search and Smart log, so logging "rice"
starts from what people really eat instead of 100 g. Written by
`python -m portions.train`; don't edit by hand.

{verdict}

## What it's made from

- **The amounts:** NHANES, the US health survey, 2017 to March 2020 and August
  2021 to August 2023. {r.people:,} adults listed everything they ate on two days;
  {r.entries:,} entries are used here. Public domain.
- **Survey foods** get the middle amount people ate at one go. USDA's own
  default counts as three more entries, which steadies rarely eaten foods.
- **Other foods** get a guess: the middle portion of the 15 surveyed foods most
  alike in name, calories and macros. A food with no close match gets no guess
  and keeps the default it had.
- **Alcohol** is left at USDA's default, one drink. The survey's middle amount
  for beer is 600 g, and GRIT shouldn't suggest that.

{table(["Foods", "In the table", "Given a portion"], [(labels[k], f"{total[k]:,}", f"{have.get(k, 0):,}") for k in labels])}

## The tests

A miss of 1.5× means the default is typically one and a half times too much or
too little. Even a perfect default misses, because people eat different amounts.

### Survey foods, on people the medians weren't worked out from

{table(["Starting on", "Typical miss", "Within 25%"], survey_rows)}

### Next to the AI's guesses

Smart log's own instructions and model were given {r.ai_foods} food names without an
amount (`samples/portion-guesses.csv`). Each food counts once. A difference below zero
is better than the AI; the range is 95%.

{table(["Starting on", "Typical miss", "Difference (log)", "Closer for"], ai_rows)}

So Smart log uses the survey's portion when someone says nothing about how much.
It keeps the AI's reading whenever they do, or when there's a photo.

The survey's own wording is stiffer than anything people type, so the whole of
Smart log was also run on everyday phrases ("cucumber", "white bread") in
December 2026, for US and UK users:

| Phrases | Portion changed | Closer when changed | Average miss before | After |
|---|---|---|---|---|
| 63, used to fix the matching | 39 to 41 | 79% to 80% | 0.62 | 0.58 |
| 60 new ones | 28 to 33 | 73% to 82% | 0.71 | 0.67 to 0.68 |

All 20 phrases that said how much ("some almonds", "a big bowl of cereal") kept
the AI's reading. The misses left are mostly the wrong food: "hot dog" finds the
sausage without its bun, and "cabbage" finds it raw.

### Guesses, on foods unlike any they learned from

Each survey food was guessed with it and every related food left out (all apples
are guessed without any apple). The stronger the match, the better the guess;
only {MIN_MATCH:g} and over is used.

{table(["Match", "Foods", "Guess misses by", "100 g misses by", "Used"], band_rows)}

A guess replaces a table's own default only if it's at least {MARGIN:.0%} closer. For
USDA's other foods and Canada's, this is tested on those that are a survey food by
another name.

{table(["Foods", "What a guess replaces", "Tested on", "Before", "After", "Used"], replaced_rows)}

## Limits

- **These are American portions.** Drinks and restaurant dishes especially may be
  larger than elsewhere. GRIT's own Nigerian recipes keep their own portions.
- Guesses for UK and French foods are tested on American foods, as no diaries
  with those tables' foods are public. Their names differ more, so expect them
  to do somewhat worse than the table says.
- The settings (15 foods, how strong a match) were chosen on this same data.
  Several others were tried and gave similar results.
- Splitting by meal or by sex was tried too. Neither helped by more than 1%.
- A guess still loses to the AI's in general, so Smart log only uses the
  survey's own portions.
- People under-report what they eat in diaries, though mostly by leaving foods out.
"""


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, default=ML / "data/nhanes", help="folder of NHANES files (downloaded if missing)")
    args = p.parse_args(argv)
    download(args.data)
    diaries, foods = read_diaries(args.data), read_foods()
    result = evaluate(diaries, foods, read_links(), pd.read_csv(GUESSES))
    for t in (result.survey, result.ai, result.bands, result.replaced):
        print(t.round(3).to_string(), "\n")
    found = portions(diaries, foods, result.sources)
    REPORT.write_text(report(result, found, foods))
    if result.problems:
        print("Failed, so nothing ships:", *result.problems, sep="\n- ")
        return 1
    save(found)
    sample(diaries, foods).to_csv(SAMPLE, index=False)
    print(f"Passed: {len(found):,} portions written to {PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
