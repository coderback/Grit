"""Turns products into the numbers the model reads."""

from collections import Counter
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd
from scipy import sparse

from .data import MACROS
from .ingredients import terms

# A word or pair must be in this many products, and the most common are kept
MIN_PRODUCTS = 150
MAX_TERMS = 3000


def _terms(pairs):
    return [terms(n, i) for n, i in pairs]


def all_terms(rows: pd.DataFrame, workers: int = 4) -> list[dict[str, float]]:
    pairs = list(zip(rows.name.fillna(""), rows.ingredients.fillna("")))
    parts = [pairs[i : i + 5000] for i in range(0, len(pairs), 5000)]
    with ProcessPoolExecutor(workers) as pool:
        return [t for part in pool.map(_terms, parts) for t in part]


def vocabulary(products: list[dict[str, float]]) -> list[str]:
    seen = Counter(t for p in products for t in p)
    return sorted(t for t, n in seen.most_common(MAX_TERMS) if n >= MIN_PRODUCTS)


def matrix(rows: pd.DataFrame, products: list[dict[str, float]], vocab: list[str]) -> sparse.csr_matrix:
    """The label's macros (blank when not given), then each term's share."""
    column = {t: j for j, t in enumerate(vocab)}
    data, indices, starts = [], [], [0]
    for p in products:
        for t, share in p.items():
            j = column.get(t)
            if j is not None:
                indices.append(j)
                data.append(share)
        starts.append(len(indices))
    found = sparse.csr_matrix((data, indices, starts), shape=(len(products), len(vocab)), dtype=np.float32)
    macros = sparse.csr_matrix(rows[list(MACROS)].to_numpy(np.float32))
    return sparse.hstack([macros, found], format="csr")
