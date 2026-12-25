"""The model: boosted trees that give a middle, a low and a high per nutrient.

Trained with LightGBM, then written as plain lists the backend can walk. The
file is what gets tested, so rounding in it can't hide a difference.
"""

import json
from pathlib import Path

import numpy as np
from scipy import sparse

from .data import DAILY, MACROS
from .ingredients import shares, terms

PATH = Path(__file__).resolve().parents[2] / "packages/backend/data/micronutrients.json"

PARTS = {"middle": 0.5, "low": 0.1, "high": 0.9}
# Amounts are learned on log(1 + SCALE x share of a day): even for small and large
SCALE = 20.0
KEEP_TERMS = 300
ROUNDS = 300
SETTINGS = dict(
    objective="quantile", learning_rate=0.1, num_leaves=31, min_data_in_leaf=40,
    feature_fraction=0.3, bagging_fraction=0.5, bagging_freq=1, verbose=-1,
    num_threads=1, seed=9, deterministic=True, force_row_wise=True,
)
# A list counts as read when this much of it is words the model knows: other
# languages, and lists with a typing slip on every line, aren't
MIN_READ = 0.8
KNOWN_WORDS = 1500


def to_scale(amount, daily):
    return np.log1p(SCALE * np.asarray(amount, float) / daily)


def from_scale(y, daily):
    return np.maximum(0, np.expm1(y)) * daily / SCALE


def telling_terms(x: sparse.csr_matrix, y: np.ndarray) -> list[int]:
    """The macros, and the terms that tell the most about one nutrient."""
    import lightgbm as lgb

    first = lgb.train({**SETTINGS, "alpha": 0.5}, lgb.Dataset(x, y), 80)
    n = len(MACROS)
    gain = first.feature_importance("gain")
    best = [j for j in np.argsort(-gain, kind="stable") if j >= n and gain[j] > 0][:KEEP_TERMS]
    return [*range(n), *sorted(int(j) for j in best)]


def fit(x: sparse.csr_matrix, y: np.ndarray, names: list[str], part: str) -> list:
    """One forest: a nutrient's middle, low or high."""
    import lightgbm as lgb

    return flatten(lgb.train({**SETTINGS, "alpha": PARTS[part]}, lgb.Dataset(x, y), ROUNDS), names)


def flatten(booster, names: list[str]) -> list:
    """Each tree as nested lists: [name, threshold, blank goes left, left, right] or a number."""

    def walk(node):
        if "leaf_value" in node:
            return round(node["leaf_value"], 5)
        threshold = float(f"{node['threshold']:.4g}")
        # Without blanks in training, a blank is read as zero
        blank_left = node["default_left"] if node["missing_type"] == "NaN" else 0 <= threshold
        return [names[node["split_feature"]], threshold, int(blank_left), walk(node["left_child"]), walk(node["right_child"])]

    return [walk(t["tree_structure"]) for t in booster.dump_model()["tree_info"]]


def pack(forest: list, column: dict[str, int]) -> dict:
    """Trees end to end, each split before its left side: `f` is the column x 2,
    plus 1 if a blank goes left (-1 for an end), `v` the threshold or the end's
    value, `r` how far on the right side starts."""
    f, v, r = [], [], []

    def add(node):
        if not isinstance(node, list):
            f.append(-1), v.append(node), r.append(0)
            return
        at = len(f)
        f.append(column[node[0]] * 2 + node[2]), v.append(node[1]), r.append(0)
        add(node[3])
        r[at] = len(f) - at
        add(node[4])

    for tree in forest:
        add(tree)
    return {"f": f, "v": v, "r": r}


class Model:
    def __init__(self, data: dict):
        self.data = data
        self.columns = [*MACROS, *data["terms"]]
        self.at = {t: j for j, t in enumerate(self.columns)}
        self.known = set(data["words"])

    @classmethod
    def build(cls, forests: dict[str, dict], widths: dict[str, float], words: list[str], release: str) -> "Model":
        used = set()

        def names(node):
            if isinstance(node, list):
                used.add(node[0])
                names(node[3]), names(node[4])

        for parts in forests.values():
            for forest in parts.values():
                for tree in forest:
                    names(tree)
        terms_used = sorted(used - set(MACROS))
        column = {t: j for j, t in enumerate([*MACROS, *terms_used])}
        return cls({
            "released": release, "scale": SCALE, "minRead": MIN_READ,
            "macros": list(MACROS), "terms": terms_used, "words": sorted(words),
            "nutrients": {
                k: {"daily": DAILY[k], "widest": widths[k], **{p: pack(t, column) for p, t in parts.items()}}
                for k, parts in forests.items()
            },
        })

    @classmethod
    def load(cls, path: Path = PATH) -> "Model":
        return cls(json.loads(path.read_text()))

    def save(self, path: Path = PATH) -> None:
        path.write_text(json.dumps(self.data, separators=(",", ":"), ensure_ascii=True) + "\n")

    def read(self, ingredients: str) -> float:
        """How much of the list is words the model knows, 0 to 1."""
        found = shares(ingredients)
        whole = sum(s for _, s in found)
        if not whole:
            return 0.0
        return sum(s * sum(w in self.known for w in item) / len(item) for item, s in found) / whole

    def table(self, rows, products=None) -> np.ndarray:
        """The model's columns for many products; blanks are NaN."""
        products = products or [terms(n, i) for n, i in zip(rows.name.fillna(""), rows.ingredients.fillna(""))]
        x = np.zeros((len(rows), len(self.columns)))
        x[:, : len(MACROS)] = rows[list(MACROS)].to_numpy(float)
        for i, p in enumerate(products):
            for t, share in p.items():
                j = self.at.get(t)
                if j is not None:
                    x[i, j] = share
        return x

    def _forest(self, forest: dict, x: np.ndarray) -> np.ndarray:
        f, v, r = (np.asarray(forest[k]) for k in "fvr")
        total = np.zeros(len(x))
        rows = np.arange(len(x))
        start = 0
        while start < len(f):
            # Where this tree ends: every split adds one more end to find
            end, open_ = start, 1
            while open_:
                open_ += 1 if f[end] >= 0 else -1
                end += 1
            at = np.full(len(x), start)
            live = rows
            while len(live):
                node = at[live]
                live = live[f[node] >= 0]
                if not len(live):
                    break
                node = at[live]
                value = x[live, f[node] // 2]
                left = np.where(np.isnan(value), f[node] % 2 == 1, value <= v[node])
                at[live] = np.where(left, node + 1, node + r[node])
            total += v[at]
            start = end
        return total

    def predict(self, x: np.ndarray, nutrient: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Middle, low and high per 100 g, in order: low <= middle <= high."""
        m = self.data["nutrients"][nutrient]
        middle, low, high = (from_scale(self._forest(m[p], x), m["daily"]) for p in PARTS)
        return middle, np.minimum(low, middle), np.maximum(high, middle)


def width(low, high, daily):
    """How unsure a range is: 0.7 when the high is about twice the low."""
    floor = daily / SCALE
    return np.log((np.asarray(high) + floor) / (np.asarray(low) + floor))
