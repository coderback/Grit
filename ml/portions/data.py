"""What people ate (NHANES food diaries) and the foods GRIT lists.

NHANES asks people to list everything they ate on two days, with amounts, and
codes each food with USDA's survey food codes (FNDDS). Public domain.
"""

import csv
import io
import json
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

ML = Path(__file__).resolve().parents[1]
FOOD_DATA = ML.parent / "packages/food-data"
FOODS = ML / "data/foods.csv"
NHANES = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public"
# August 2021 to August 2023, and 2017 to March 2020
ROUNDS = {
    "2021": ("DR1IFF_L", "DR2IFF_L", "DEMO_L"),
    "2017": ("P_DR1IFF", "P_DR2IFF", "P_DEMO"),
}
ADULT = 18
# Under half a gram is a recording artefact
MIN_GRAMS = 0.5


def download(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)

    def get(year: str, name: str) -> None:
        path = folder / f"{name}.xpt"
        if path.exists():
            return
        part = path.with_suffix(".part")
        with urllib.request.urlopen(f"{NHANES}/{year}/DataFiles/{name}.xpt", timeout=120) as r, open(part, "wb") as out:
            while chunk := r.read(1 << 20):
                out.write(chunk)
        with open(part, "rb") as f:
            if not f.read(13).startswith(b"HEADER RECORD"):
                raise ValueError(f"{name} isn't a data file: has the address changed?")
        part.rename(path)

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda a: get(*a), [(y, n) for y, names in ROUNDS.items() for n in names]))


def read_diaries(folder: Path) -> pd.DataFrame:
    """One row per food per person per sitting: person, food, grams. Adults only."""
    parts = []
    for day1, day2, people in ROUNDS.values():
        ages = pd.read_sas(folder / f"{people}.xpt", format="xport").set_index("SEQN")["RIDAGEYR"]
        for day, name in ((1, day1), (2, day2)):
            d = pd.read_sas(folder / f"{name}.xpt", format="xport")
            d = pd.DataFrame(
                {
                    "person": d.SEQN,
                    "day": day,
                    "time": d[f"DR{day}_020"],
                    "food": d[f"DR{day}IFDCD"],
                    "grams": d[f"DR{day}IGRMS"],
                    # 1: a complete, reliable diary
                    "reliable": d[f"DR{day}DRSTZ"] == 1,
                }
            )
            parts.append(d[d.reliable & (d.grams >= MIN_GRAMS) & (d.person.map(ages) >= ADULT)])
    rows = pd.concat(parts)
    # The same food listed twice in one sitting is one portion
    rows = rows.groupby(["person", "day", "time", "food"], as_index=False).grams.sum()
    rows["food"] = "fndds:" + rows.food.astype(int).astype(str)
    return rows[["person", "food", "grams"]]


def read_foods(path: Path = FOODS) -> pd.DataFrame:
    """The generic foods, from `npm run export-foods` in packages/food-data."""
    if not path.exists():
        raise FileNotFoundError(
            f"{path} is missing. Make it with: npm run export-foods -w packages/food-data -- ../../ml/data/foods.csv"
        )
    foods = pd.read_csv(path)
    return foods.assign(category=foods.category.fillna(""))


def read_links(cache: Path = FOOD_DATA / ".cache") -> pd.DataFrame:
    """Foods from other tables that are a survey food by another name.

    USDA lists what each survey food is made of: one with a single ingredient
    is that ingredient ("Banana, raw"). Canada's table notes the USDA food an
    entry came from. Only used to test predictions against real amounts.
    """
    release = max(cache.glob("FoodData_Central_survey_food_json_*.zip"))
    with zipfile.ZipFile(release) as z:
        survey = json.load(z.open(z.namelist()[0]))["SurveyFoods"]
    ndb = {
        int(f["inputFoods"][0]["ingredientCode"]): f"fndds:{f['foodCode']}"
        for f in survey
        if len(f["inputFoods"]) == 1 and f["inputFoods"][0].get("ingredientCode")
    }
    links = [("fdc", f"ndb:{n}", code) for n, code in ndb.items()]
    with zipfile.ZipFile(FOOD_DATA / "data/cnf-fcen-csv.zip") as z:
        for r in csv.DictReader(io.TextIOWrapper(z.open("FOOD NAME.csv"), "latin-1")):
            if r["CountryCode"].strip().isdigit() and int(r["CountryCode"]) in ndb:
                links.append(("cnf", r["FoodID"], ndb[int(r["CountryCode"])]))
    return pd.DataFrame(links, columns=["source", "id", "food"])


def folds(values, k: int, seed: int) -> np.ndarray:
    """Which of k groups each value is in; equal values always share one."""
    unique, where = np.unique(np.asarray(values), return_inverse=True)
    return np.random.default_rng(seed).permutation(np.arange(len(unique)) % k)[where]
