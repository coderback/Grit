"""The gate: are the portions closer to what people eat than what they replace?

Everything is scored on amounts eaten by people, or for foods, that the
estimate didn't see. A miss is the average of |log(portion / eaten)|: 0.5
means typically 1.65 times too much or too little.
"""

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from .data import folds
from .estimate import ALCOHOL, MIN_MATCH, Similar, survey_portions

FOLDS = 5
# A food is scored if it has this many diary entries
MIN_ENTRIES = 20
# A guess must beat what it replaces by this much, or it isn't worth making
MARGIN = 0.15
BANDS = [0, 0.1, 0.3, 0.6, 1, 2, np.inf]


def miss(portion, eaten) -> np.ndarray:
    return np.abs(np.log(np.asarray(portion, float) / np.asarray(eaten, float)))


def close(misses) -> float:
    """The share within 25%."""
    return float((np.asarray(misses) < np.log(1.25)).mean())


def interval(differences, seed=0) -> tuple[float, float]:
    """A 95% range for the mean difference, from resampling the foods."""
    d = np.asarray(differences, float)
    picks = np.random.default_rng(seed).integers(0, len(d), (4000, len(d)))
    return tuple(np.percentile(d[picks].mean(1), [2.5, 97.5]))


@dataclass
class Result:
    people: int
    entries: int
    survey: pd.DataFrame  # portion used, miss, within 25%
    ai: pd.DataFrame
    ai_foods: int
    bands: pd.DataFrame
    replaced: pd.DataFrame
    problems: list[str] = field(default_factory=list)

    @property
    def sources(self) -> list[str]:
        """The tables whose foods get a guess."""
        return [*self.replaced.index[self.replaced.used]]


def scored_foods(foods: pd.DataFrame) -> pd.DataFrame:
    own = foods[foods.id.str.startswith("fndds:") & (foods.serving_g > 0) & (foods.alcohol_g.fillna(0) < ALCOHOL)]
    return own.drop_duplicates("id").set_index("id", drop=False)


def held_out_people(diaries: pd.DataFrame, survey: pd.DataFrame) -> pd.DataFrame:
    """Each entry with the portion the other four fifths of people give."""
    rows = diaries[diaries.food.isin(survey.index)].copy()
    fold = folds(rows.person, FOLDS, seed=1)
    rows["usda"] = rows.food.map(survey.serving_g)
    rows["ours"] = rows.usda
    for k in range(FOLDS):
        learned = survey_portions(rows[fold != k], survey)
        here = fold == k
        rows.loc[here, "ours"] = rows.food[here].map(learned).fillna(rows.usda[here])
    return rows


def related(food_ids) -> pd.Series:
    """USDA codes related foods alike: 63101 is every apple."""
    return pd.Series(food_ids).str.slice(len("fndds:"), len("fndds:") + 5)


def held_out_foods(survey: pd.DataFrame, links: pd.DataFrame, foods: pd.DataFrame) -> pd.DataFrame:
    """A guess for each survey food, and each food linked to one, made without
    that survey food or any related to it."""
    group = folds(related(survey.index), FOLDS, seed=2)
    linked = foods.merge(links, on=["source", "id"])
    linked = linked[linked.food.isin(survey.index)]
    asked = pd.concat([survey.assign(source="survey", food=survey.index), linked], ignore_index=True)
    asked_group = asked.food.map(pd.Series(group, index=survey.index)).to_numpy()
    out = []
    for k in range(FOLDS):
        train = survey[group != k]
        out.append(Similar(train, train.grams, train.entries).guess(asked[asked_group == k]))
    return asked.join(pd.concat(out).rename(columns={"grams": "guess"}))


def evaluate(diaries: pd.DataFrame, foods: pd.DataFrame, links: pd.DataFrame, ai: pd.DataFrame) -> Result:
    survey = scored_foods(foods)
    problems = []

    # 1. The survey's medians, on people they weren't worked out from
    rows = held_out_people(diaries, survey)
    portions = {"100 g": 100.0, "USDA's default": rows.usda, "Survey median": rows.ours}
    table = pd.DataFrame(
        {n: {"miss": miss(p, rows.grams).mean(), "close": close(miss(p, rows.grams))} for n, p in portions.items()}
    ).T
    if not table.miss["Survey median"] < table.miss["USDA's default"]:
        problems.append("The survey's medians aren't closer than USDA's defaults")

    # 2. The same, next to the AI's guesses
    both = rows.merge(ai[["id", "guess"]], left_on="food", right_on="id")
    by_food = pd.DataFrame(
        {n: miss(both[c], both.grams) for n, c in (("AI's guess", "guess"), ("USDA's default", "usda"), ("Survey median", "ours"))}
    ).groupby(both.food).mean()
    versus = []
    for name in by_food:
        d = by_food[name] - by_food["AI's guess"]
        low, high = interval(d)
        versus.append((name, by_food[name].mean(), d.mean(), low, high, (d < 0).mean()))
    versus = pd.DataFrame(versus, columns=["portion", "miss", "difference", "low", "high", "wins"]).set_index("portion")
    if not versus.high["Survey median"] < 0:
        problems.append("The survey's medians aren't clearly closer than the AI's guesses")

    # 3. Guesses for foods outside the survey, on foods unlike any they learned from
    survey["grams"] = survey_portions(diaries, survey).reindex(survey.index).fillna(survey.serving_g)
    survey["entries"] = diaries.groupby("food").size().reindex(survey.index).fillna(0)
    guesses = held_out_foods(survey, links, foods)
    eaten = {f: g.to_numpy() for f, g in rows.groupby("food").grams if len(g) >= MIN_ENTRIES}
    guesses = guesses[guesses.food.isin(eaten)].copy()

    def food_miss(portion):
        return [miss(p, eaten[f]).mean() if p > 0 else np.nan for p, f in zip(portion, guesses.food)]

    guesses["ours"] = food_miss(guesses.guess)
    guesses["hundred"] = food_miss(np.full(len(guesses), 100.0))
    guesses["own"] = food_miss(guesses.serving_g)
    s = guesses[guesses.source == "survey"]
    bands = s.groupby(pd.cut(s.match, BANDS, include_lowest=True), observed=False)
    bands = bands[["ours", "hundred"]].mean().assign(foods=bands.size())
    for band, r in bands.iterrows():
        if band.left >= MIN_MATCH and not r.ours <= r.hundred * (1 - MARGIN):
            problems.append(f"Guesses with a match of {band} aren't clearly closer than 100 g")

    # CoFID and CIQUAL give no servings, so 100 g is what a guess replaces
    strong = guesses[guesses.match >= MIN_MATCH]
    replaced = {"cofid, ciqual": (strong[strong.source == "survey"], "hundred", "100 g")}
    replaced["fdc"] = (strong[strong.source == "fdc"], "own", "its first serving")
    replaced["cnf"] = (strong[strong.source == "cnf"], "own", "its own serving")
    out = []
    for name, (g, column, what) in replaced.items():
        g = g.dropna(subset=[column])
        low, high = interval(g.ours - g[column])
        used = bool(high < 0 and g.ours.mean() <= g[column].mean() * (1 - MARGIN))
        out.append((name, what, len(g), g[column].mean(), g.ours.mean(), low, high, used))
    columns = ["source", "replaces", "foods", "before", "after", "low", "high", "used"]
    replaced = pd.DataFrame(out, columns=columns).set_index("source")
    if not replaced.used["cofid, ciqual"]:
        problems.append("Guesses aren't clearly closer than starting at 100 g")
    return Result(rows.person.nunique(), len(rows), table, versus, len(by_food), bands, replaced, problems)
