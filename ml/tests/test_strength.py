import json

import numpy as np
import pandas as pd
import pytest

from strength.data import prepare
from strength.evaluate import check, not_rising, offsets
from strength.model import AGES, BODYWEIGHTS, Model
from strength.quantiles import bspline, fit
from strength.train import CASES


def test_spline_terms_always_sum_to_one():
    b = bspline(np.linspace(-1, 11, 200), np.array([0, 2, 5, 10.0]))
    assert b.shape == (200, 6)
    assert np.allclose(b.sum(axis=1), 1)
    assert (b >= 0).all()


@pytest.mark.parametrize("tau", [0.05, 0.5, 0.95])
def test_fit_finds_the_percentile_even_when_lifts_come_in_steps(tau):
    rng = np.random.default_rng(1)
    age = rng.uniform(0, 1, 20_000)
    kg = np.round(np.exp(4 + 0.3 * age + rng.normal(0, 0.25, 20_000)) / 2.5) * 2.5
    x = np.column_stack([np.ones_like(age), age])
    line = x @ fit(x, np.log(kg), tau)
    for half in (age < 0.5, age >= 0.5):
        assert abs((np.log(kg) < line)[half].mean() - tau) < 0.03


def test_prepare_keeps_one_fair_row_per_lifter():
    ok = dict(Name="A", Sex="F", Event="SBD", Equipment="Raw", Age=30, BodyweightKg=60, Best3SquatKg=100,
              Best3BenchKg=60, Best3DeadliftKg=130, Place="1", Federation="X", Date="2026-01-01", MeetName="M",
              Sanctioned="Yes")
    rows = pd.DataFrame([
        {**ok, "Date": "2025-01-01", "Best3SquatKg": 90},
        ok,
        {**ok, "Name": "teen", "Age": 17},
        {**ok, "Name": "suit", "Equipment": "Single-ply"},
        {**ok, "Name": "bench only", "Event": "B"},
        {**ok, "Name": "failed test", "Place": "DD"},
        {**ok, "Name": "missed", "Best3BenchKg": -60},
        {**ok, "Name": "long ago", "Date": "2015-01-01"},
        {**ok, "Name": "no age", "Age": np.nan},
    ])
    out = prepare(rows, "2026-12-19")
    assert len(out) == 1
    assert out.squat.iloc[0] == 100
    assert "Name" not in out


def test_offsets_count_ties_as_half():
    assert offsets([100, 100], np.array([[100.0], [100.0]]), np.array([50.0])) == 0


def test_the_shipped_model_rises_everywhere_and_covers_its_range():
    m = Model.load()
    assert not_rising(m) == []
    for sex, (lo, hi) in BODYWEIGHTS.items():
        assert m.covers(sex, lo, AGES[0]) and m.covers(sex, hi, AGES[1])
        assert not m.covers(sex, lo - 1, 30) and not m.covers(sex, 80, AGES[1] + 1)


def test_the_backends_cases_come_from_the_shipped_model():
    m = Model.load()
    for c in json.loads(CASES.read_text()):
        p = m.percentile(c["sex"], c["lift"], c["bodyweightKg"], c["age"], c["kg"])[0]
        assert abs(p - c["percentile"]) < 0.02


def test_the_gate_fails_a_model_that_is_off():
    m = Model.load()
    rng = np.random.default_rng(2)
    n = 3000
    people = pd.DataFrame({"sex": "M", "bodyweight": rng.uniform(60, 120, n), "age": rng.integers(18, 60, n)})
    for lift in ("squat", "bench", "deadlift"):
        q = m.quantiles("M", lift, people.bodyweight, people.age)
        # Lifters who follow the model exactly, then 10% stronger
        people[lift] = [np.interp(u, m.levels, row) for u, row in zip(rng.uniform(0, 100, n), q)]
    assert check(m, people, tolerance=6)[1] == []
    people["squat"] *= 1.1
    assert any("M squat, all" in p for p in check(m, people, tolerance=6)[1])
