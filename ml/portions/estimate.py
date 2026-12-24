"""Portions: the survey's median, and a guess from similar foods for the rest."""

import re

import numpy as np
import pandas as pd

# USDA's own default counts as this many diary entries, so a food eaten by two
# or three people in the survey isn't decided by them alone
PRIOR = 3
# Drinks and foods with this much alcohol (g per 100 g) keep USDA's default,
# one drink: people often have several at a sitting, and GRIT shouldn't
# suggest that
ALCOHOL = 1.0
# How strong a match to surveyed foods a guess needs (see the report)
MIN_MATCH = 0.3

NEIGHBOURS = 15
# How alike in calories and macros a similar food must be
WIDTH = 0.3

STOP = set("a and as for from in made nfs no not ns of or other the to type with without".split())
# Britain's names for what the survey calls something else. Only used on
# foods, never on what a person types, so "biscuit" and "crisps" are safe
SAME = {
    "aubergine": "eggplant", "beetroot": "beet", "biscuit": "cookie", "chilli": "chili",
    "coriander": "cilantro", "courgette": "zucchini", "crisp": "chip", "grilled": "broiled",
    "houmous": "hummus", "mince": "ground", "minced": "ground", "porridge": "oatmeal",
    "prawn": "shrimp", "rocket": "arugula", "semi": "reduced", "skimmed": "skim",
    "swede": "rutabaga", "sweetcorn": "corn", "yoghurt": "yogurt",
}  # fmt: skip


def median(values, prior=None) -> float:
    """The middle amount: always one somebody ate, or the prior."""
    v = np.asarray(values, float)
    if prior is not None and prior > 0:
        v = np.r_[v, [prior] * PRIOR]
    return float(np.sort(v)[(len(v) - 1) // 2])


def survey_portions(diaries: pd.DataFrame, foods: pd.DataFrame) -> pd.Series:
    """Grams by survey food, for the foods in the diaries that GRIT lists."""
    foods = foods.set_index("id")
    own = foods.serving_g
    fixed = set(foods.index[foods.alcohol_g.fillna(0) >= ALCOHOL])
    out = {
        food: median(grams, own.get(food))
        for food, grams in diaries.groupby("food").grams
        if food in own.index and food not in fixed
    }
    return pd.Series(out, dtype=float)


def words(name: str) -> list[str]:
    out = []
    for w in re.findall(r"[a-z]{2,}", str(name).lower()):
        if w in STOP:
            continue
        if len(w) > 3 and w.endswith("s") and w[-2] not in "su":
            w = w[:-1]
        out.append(SAME.get(w, w))
    return out


def content(foods: pd.DataFrame) -> np.ndarray:
    """Calories and macros on a scale where 0.3 apart is noticeably different."""
    f = foods.fillna(0)
    return np.column_stack([np.log(f.kcal + 20), f.protein_g / 20, f.carbs_g / 40, f.fat_g / 20])


class Similar:
    """Guesses a food's portion from surveyed foods alike in name and content.

    The guess is the middle portion of the 15 closest foods, weighted by how
    close they are and how many diary entries each has. The total weight says
    how much to trust it: raw rice is like cooked rice in name but not in
    calories, so nothing is close and there's no guess.
    """

    def __init__(self, foods: pd.DataFrame, grams, entries):
        names = [words(n) for n in foods.name]
        self.vocabulary = {w: i for i, w in enumerate(sorted({w for n in names for w in n}))}
        self.rarity = np.ones(len(self.vocabulary))
        present = self._terms(names) > 0
        self.rarity = np.log(len(names) / (1 + present.sum(0))).clip(0)
        self.terms = self._terms(names)
        self.content = content(foods)
        self.log = np.log(np.asarray(grams, float))
        self.trust = (np.minimum(np.asarray(entries, float), 50) + PRIOR) / (50 + PRIOR)

    def _terms(self, names) -> np.ndarray:
        x = np.zeros((len(names), len(self.vocabulary)), np.float32)
        for i, name in enumerate(names):
            for j, w in enumerate(name):
                k = self.vocabulary.get(w)
                if k is not None:
                    # The first word says what the food is
                    x[i, k] = max(x[i, k], 1.5 if j == 0 else 1.0)
        x *= self.rarity
        return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)

    def guess(self, foods: pd.DataFrame, batch=1000) -> pd.DataFrame:
        parts = [self._guess(foods.iloc[i : i + batch]) for i in range(0, len(foods), batch)]
        return pd.concat(parts)

    def _guess(self, foods: pd.DataFrame) -> pd.DataFrame:
        alike = self._terms([words(n) for n in foods.name]) @ self.terms.T
        c = content(foods)
        apart = (c**2).sum(1)[:, None] + (self.content**2).sum(1)[None] - 2 * c @ self.content.T
        weight = alike**2 * np.exp(-apart.clip(0) / (2 * WIDTH**2)) * self.trust
        near = np.argsort(-weight, axis=1)[:, :NEIGHBOURS]
        w, y = np.take_along_axis(weight, near, 1), self.log[near]
        order = np.argsort(y, axis=1, kind="stable")
        w, y = np.take_along_axis(w, order, 1), np.take_along_axis(y, order, 1)
        total = w.cumsum(1)
        middle = (total >= total[:, -1:] / 2).argmax(1)
        return pd.DataFrame({"grams": np.exp(y[np.arange(len(y)), middle]), "match": total[:, -1]}, index=foods.index)


def tidy(grams: float) -> float:
    return round(grams, 1) if grams < 10 else float(round(grams))
