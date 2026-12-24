"""Smoothed quantile regression on splines, in plain numpy.

Fits log(lift) at a given percentile as smooth curves over bodyweight and age.
The usual quantile loss has a corner that makes it slow to fit; rounding
that corner over a small bandwidth (Fernandes, Guerre and Horta, 2021) lets
Newton's method fit hundreds of thousands of lifters in a second or two.
"""

import numpy as np


def bspline(x: np.ndarray, knots: np.ndarray, degree: int = 3) -> np.ndarray:
    """The B-spline basis at x. `knots` includes both ends of the range."""
    t = np.concatenate([[knots[0]] * degree, knots, [knots[-1]] * degree])
    x = np.clip(np.asarray(x, float), knots[0], knots[-1])
    # The last span includes its right end
    span = np.clip(np.searchsorted(t, x, side="right") - 1, degree, len(t) - degree - 2)
    b = (np.arange(len(t) - 1) == span[:, None]).astype(float)
    for d in range(1, degree + 1):
        n = len(t) - 1 - d
        left, right = t[d : d + n] - t[:n], t[d + 1 : d + 1 + n] - t[1 : 1 + n]
        with np.errstate(divide="ignore", invalid="ignore"):
            a = np.where(left > 0, (x[:, None] - t[:n]) / left, 0)
            c = np.where(right > 0, (t[d + 1 : d + 1 + n] - x[:, None]) / right, 0)
        b = a * b[:, :n] + c * b[:, 1 : n + 1]
    return b


class Surface:
    """How a lift changes with bodyweight and age.

    One curve for each, plus one term that lets the effect of age differ
    between lighter and heavier lifters. More terms fit no better, and swing
    wildly where there are few lifters.
    """

    def __init__(self, bw_knots, age_knots):
        self.bw_knots = np.log(np.asarray(bw_knots, float))
        self.age_knots = np.asarray(age_knots, float)

    def basis(self, bodyweight, age) -> np.ndarray:
        w, a = np.log(np.asarray(bodyweight, float)), np.asarray(age, float)
        both = _centred(w, self.bw_knots) * _centred(a, self.age_knots)
        # The first age column is left out: both curves sum to one
        return np.column_stack([bspline(w, self.bw_knots), bspline(a, self.age_knots)[:, 1:], both])


def _centred(x, knots):
    lo, hi = knots[0], knots[-1]
    return (np.clip(x, lo, hi) - (lo + hi) / 2) / ((hi - lo) / 2)


def _normal_cdf(z):
    # Zelen and Severo's approximation: within 1e-7, and needs no SciPy
    t = 1 / (1 + 0.2316419 * np.abs(z))
    poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
    upper = np.exp(-z * z / 2) / np.sqrt(2 * np.pi) * poly
    return np.where(z > 0, 1 - upper, upper)


def fit(x, y, tau, start=None, bandwidth=0.02, max_steps=200):
    """Coefficients b so that a share `tau` of y falls below x @ b.

    `bandwidth` is in log units, so 0.02 rounds the corner over about 2% of the
    lift: much narrower than the spread between lifters.
    """
    n = len(y)
    ridge = 1e-9 * np.eye(x.shape[1])
    if start is None:
        start = np.linalg.solve(x.T @ x / n + ridge, x.T @ y / n)
        start = start + np.quantile(y - x @ start, tau)

    def loss(z, cdf, pdf):
        # The quantile loss, averaged over a normal curve of this bandwidth
        return bandwidth * float(np.mean(z * (cdf - tau) + pdf))

    def state(b):
        z = (x @ b - y) / bandwidth
        cdf, pdf = _normal_cdf(z), np.exp(-z * z / 2) / np.sqrt(2 * np.pi)
        return loss(z, cdf, pdf), cdf, pdf

    b = start
    now, cdf, pdf = state(b)
    for _ in range(max_steps):
        g = x.T @ (cdf - tau) / n
        h = (x * pdf[:, None]).T @ x / (n * bandwidth) + ridge
        step = np.linalg.solve(h, g)
        slope = float(g @ step)
        # Half the slope is how much better the loss could still get
        if slope < 1e-10:
            return b
        size = 1.0
        while True:
            new = state(b - size * step)
            # The loss is convex, so insisting that it falls always gets there
            if new[0] <= now - 1e-4 * size * slope:
                break
            size /= 2
            if size < 1e-8:
                return b
        b = b - size * step
        now, cdf, pdf = new
    raise RuntimeError(f"no fit at {tau:.1%} after {max_steps} steps")


def pinball(y, q, tau) -> float:
    """The quantile loss: lower is better, and lowest at the true percentile."""
    d = y - q
    return float(np.mean(np.maximum(tau * d, (tau - 1) * d)))
