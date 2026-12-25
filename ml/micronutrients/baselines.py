"""What the model has to beat: simple ways to guess the same thing."""

import numpy as np
import pandas as pd

from .data import DAILY
from .ingredients import words


def category_median(train: pd.DataFrame, asked: pd.DataFrame) -> pd.DataFrame:
    """The middle value for foods in the same USDA category."""
    middle = train.groupby("category")[list(DAILY)].median()
    out = middle.reindex(asked.category).reset_index(drop=True)
    return out.fillna(train[list(DAILY)].median())


def nearest_name(generic: pd.DataFrame, asked: pd.DataFrame, batch: int = 4000) -> pd.DataFrame:
    """The USDA generic food (lab-tested) whose name shares the most telling words."""
    from scipy import sparse

    foods = [set(words(n)) for n in generic.name]
    vocab = {w: j for j, w in enumerate(sorted(set().union(*foods)))}
    counts = np.bincount([vocab[w] for f in foods for w in f], minlength=len(vocab))
    weight = np.log(len(foods) / counts)

    def matrix(names):
        rows = [[vocab[w] for w in n if w in vocab] for n in names]
        cols = np.array([j for r in rows for j in r], int)
        starts = np.concatenate([[0], np.cumsum([len(r) for r in rows])])
        m = sparse.csr_matrix((weight[cols], cols, starts), shape=(len(rows), len(vocab)))
        size = np.sqrt(np.asarray(m.multiply(m).sum(1)).ravel())
        return sparse.diags(1 / np.where(size > 0, size, 1)) @ m

    known = matrix(foods).T.tocsr()
    best = []
    names = [set(words(n)) for n in asked.name.fillna("")]
    for i in range(0, len(names), batch):
        best.append(np.asarray((matrix(names[i : i + batch]) @ known).argmax(1)).ravel())
    return generic[list(DAILY)].fillna(0).iloc[np.concatenate(best)].reset_index(drop=True)
