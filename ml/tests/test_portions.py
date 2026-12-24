import json

import numpy as np
import pandas as pd
import pytest

from portions.data import folds
from portions.estimate import MIN_MATCH, Similar, median, survey_portions, tidy, words
from portions.evaluate import interval, miss, related
from portions.train import save


def foods(rows):
    columns = ["id", "name", "serving_g", "kcal", "protein_g", "carbs_g", "fat_g", "alcohol_g"]
    return pd.DataFrame(rows, columns=columns).assign(source="fdc")


FOODS = foods(
    [
        ("fndds:1", "Rice, white, cooked", 120, 130, 3, 28, 0, 0),
        ("fndds:2", "Rice, brown, cooked", 120, 123, 3, 26, 1, 0),
        ("fndds:3", "Beer", 360, 43, 0, 4, 0, 4),
        ("fndds:4", "Oil, olive", 14, 884, 0, 0, 100, 0),
        ("fndds:5", "Apple, raw", 200, 52, 0, 14, 0, np.nan),
    ]
)


def test_median_is_an_amount_someone_ate_and_leans_on_the_default_when_few_did():
    assert median([28, 56, 56, 56, 200]) == 56
    assert median([10, 20]) == 10
    # Three entries' worth of default outweighs two people
    assert median([500, 600], prior=100) == 100
    assert median([500] * 10, prior=100) == 500
    assert median([500], prior=np.nan) == 500


def test_survey_portions_leave_alcohol_and_unknown_foods_alone():
    diaries = pd.DataFrame(
        {"person": range(30), "food": ["fndds:1"] * 10 + ["fndds:3"] * 10 + ["fndds:99"] * 10, "grams": [158.0] * 10 + [720.0] * 20}
    )
    assert survey_portions(diaries, FOODS).to_dict() == {"fndds:1": 158}


def test_words_drop_plurals_and_use_one_name_for_a_food():
    assert words("Courgettes, raw") == ["zucchini", "raw"]
    assert words("Bread with 2% nuts") == ["bread", "nut"]
    assert words("Hummus") == ["hummus"]


def test_guesses_need_a_food_alike_in_name_and_content():
    similar = Similar(FOODS, FOODS.serving_g, [50] * 5)
    asked = foods(
        [
            ("a", "Rice, white, boiled", 0, 131, 3, 29, 0, 0),
            ("b", "Rice, white, raw", 0, 360, 7, 80, 1, 0),
            ("c", "Olive oil", 0, 899, 0, 0, 100, 0),
            ("d", "Zebra", 0, 130, 3, 28, 0, 0),
        ]
    ).set_index("id")
    out = similar.guess(asked)
    assert out.grams["a"] == pytest.approx(120) and out.match["a"] > MIN_MATCH
    assert out.grams["c"] == pytest.approx(14) and out.match["c"] > MIN_MATCH
    assert out.match["b"] < 0.05, "raw rice isn't cooked rice"
    assert out.match["d"] == 0


def test_folds_keep_a_person_or_a_family_of_foods_together():
    f = folds([1, 1, 2, 3, 3, 4, 5, 6], 3, seed=0)
    assert f[0] == f[1] and f[3] == f[4]
    assert set(f) == {0, 1, 2}
    assert list(related(["fndds:63101000", "fndds:63101210"])) == ["63101", "63101"]


def test_a_miss_is_the_same_for_twice_as_much_and_half():
    assert miss([200, 50], [100, 100]) == pytest.approx([np.log(2)] * 2)
    low, high = interval(np.full(50, -0.1))
    assert low == high == pytest.approx(-0.1)


def test_the_file_keeps_every_portion(tmp_path):
    found = pd.DataFrame({"source": ["fdc", "cofid", "fdc"], "id": ["fndds:2", "11-1", "fndds:1"], "grams": [tidy(4.23), 85.0, tidy(157.8)]})
    save(found, tmp_path / "p.json")
    data = json.loads((tmp_path / "p.json").read_text())
    assert data["portions"] == {"cofid": {"11-1": 85}, "fdc": {"fndds:1": 158, "fndds:2": 4.2}}
