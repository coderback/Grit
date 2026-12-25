import numpy as np
import pandas as pd
import pytest

from micronutrients.baselines import category_median, nearest_name
from micronutrients.data import DAILY, FOLDS, MACROS, brand_key, fold_of, key, split
from micronutrients.evaluate import good_source, median_miss, score
from micronutrients.ingredients import shares, terms
from micronutrients.model import Model, from_scale, pack, to_scale


def read(text):
    return {" ".join(w): round(s, 3) for w, s in shares(text)}


def test_shares_follow_the_order_and_brackets_split_their_parent():
    got = read("Flour (wheat, iron), water, sugar")
    assert got["flour"] == pytest.approx(0.457, abs=1e-3)
    assert got["flour"] > got["water"] > got["sugar"]
    assert got["wheat"] + got["iron"] == pytest.approx(got["flour"], abs=2e-3)


def test_two_percent_or_less_caps_the_rest():
    for text in [
        "Potatoes, contains 2% or less of: salt, oil",
        "Potatoes, contains less than 2% of salt, oil.",
        "Potatoes, less than 2% of the following: salt, oil",
    ]:
        assert read(text) == {"potatoes": 1.0, "salt": 0.01, "oil": 0.01}


def test_stated_percentages_are_used_however_theyre_written():
    assert read("Oats (12%), sugar") == {"oats": 0.12, "sugar": 0.88}
    assert read("Oats 12,5%, sugar") == {"oats": 0.125, "sugar": 0.875}
    # These say what the ingredient is, not how much there is
    assert read("2% milk")["milk"] == 1
    assert read("100% whole wheat")["whole wheat"] == 1


def test_warnings_and_headings_arent_ingredients():
    assert read("Ingredients: Milk. Contains milk") == {"milk": 1.0}
    assert read("Sugar, salt. May contain nuts") == read("Sugar, salt")
    assert "salt" in read("Oil (may contain soybean oil), salt")
    assert shares("") == [] and shares("(((") == []


def test_terms_add_repeats_and_mark_the_name():
    t = terms("Wheat Bread", "Wheat flour, wheat bran")
    assert t["wheat"] == pytest.approx(1.0)
    assert t["wheat flour"] < 1 and t["n:bread"] == 1


def test_brands_never_move_and_the_same_recipe_never_leaks():
    assert brand_key(pd.Series(["The Kellogg Company, Inc."]))[0] == "kellogg"
    assert key(pd.Series(["SUGAR, Salt."]))[0] == "sugar salt"
    held = next(b for b in "abcdefghijklmnop" if fold_of(b) == 0)
    other = next(b for b in "abcdefghijklmnop" if fold_of(b) == 1)
    assert 0 <= fold_of(held) < FOLDS
    rows = pd.DataFrame({"fold": [0, 1, 1], "brand": [held, other, other], "recipe": ["x", "x", "y"]})
    train, test = split(rows, 0)
    assert test.tolist() == [True, False, False]
    assert train.tolist() == [False, False, True]


def test_the_miss_ignores_foods_with_next_to_none():
    label = np.array([0, 0, 0, 0, 1000.0])
    # Perfect on the zeros, half on the one that matters
    assert median_miss([0, 0, 0, 0, 500], label, 1300) == pytest.approx(0.5)
    # Inventing some where there's none counts too
    assert median_miss([650, 650, 650, 650, 1000], label, 1300) == pytest.approx(10)


def test_good_source_reports_how_often_a_yes_is_right():
    right, precision, found = good_source([300, 300, 0, 0], [300, 0, 300, 0], 1300)
    assert (right, precision, found) == (0.5, 0.5, 0.5)


def test_answering_zero_never_passes():
    rng = np.random.default_rng(1)
    label = np.where(rng.random(1000) < 0.05, 500.0, 0.0)
    zero = np.zeros(1000)
    s = score("calcium_mg", 1300, label, zero, zero, zero, zero == 0, {"category": label * 0 + 5})
    assert s.right == pytest.approx(0.95, abs=0.02)
    assert any("miss" in p for p in s.problems) and any("good source" in p for p in s.problems)


def test_a_good_model_passes_and_a_baseline_as_good_stops_it():
    rng = np.random.default_rng(2)
    label = rng.uniform(0, 600, 2000)
    guess = label * rng.normal(1, 0.1, 2000)
    # 80% of a normal spread
    low, high = guess * (1 - 0.128), guess * (1 + 0.128)
    poor = {"category": np.full(2000, 100.0)}
    assert score("calcium_mg", 1300, label, guess, low, high, label >= 0, poor).problems == []
    assert score("calcium_mg", 1300, label, guess, low, high, label >= 0, {"nearest": guess}).problems
    few = np.arange(2000) < 100
    assert any("answers for only" in p for p in score("calcium_mg", 1300, label, guess, low, high, few, poor).problems)


def test_baselines():
    train = pd.DataFrame({"category": ["Milk", "Milk", "Bread"], **{k: [1.0, 3.0, 8.0] for k in DAILY}})
    asked = pd.DataFrame({"category": ["Milk", "New"], "name": ["whole milk", "rye bread"]})
    assert category_median(train, asked).calcium_mg.tolist() == [2.0, 3.0]
    generic = pd.DataFrame({"name": ["Milk, whole", "Bread, rye", "Beef, raw"], **{k: [120.0, 70.0, 5.0] for k in DAILY}})
    assert nearest_name(generic, asked).calcium_mg.tolist() == [120.0, 70.0]


def test_packed_trees_split_and_send_blanks_the_right_way():
    column = {m: i for i, m in enumerate(MACROS)} | {"milk": len(MACROS)}
    forest = [["milk", 0.5, 1, 1.0, ["fibre_g", 3.0, 0, 2.0, 3.0]], 10.0]
    model = Model({"macros": list(MACROS), "terms": ["milk"], "words": [], "nutrients": {}})
    x = np.zeros((4, len(column)))
    fibre = column["fibre_g"]
    x[1, column["milk"]] = x[2, column["milk"]] = x[3, column["milk"]] = 1
    x[2, fibre], x[3, fibre] = 5, np.nan
    assert model._forest(pack(forest, column), x).tolist() == [11, 12, 13, 13]


def test_the_scale_goes_there_and_back():
    assert from_scale(to_scale([0, 5, 1300], 1300), 1300) == pytest.approx([0, 5, 1300])
