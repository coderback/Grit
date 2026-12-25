"""USDA's branded foods: download, clean and split.

FoodData Central is in the public domain (https://fdc.nal.usda.gov). Makers
submit their US labels, so the amounts are what the packet says.
"""

import hashlib
import re
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow as pa
from pyarrow import csv

RELEASE = "2026-10-29"
NAME = f"FoodData_Central_branded_food_csv_{RELEASE}"
URL = f"https://fdc.nal.usda.gov/fdc-datasets/{NAME}.zip"

MACROS = {
    "kcal": 1008, "protein_g": 1003, "carbs_g": 1005, "sugars_g": 2000,
    "fat_g": 1004, "sat_fat_g": 1258, "fibre_g": 1079, "sodium_mg": 1093,
}
VITAMIN_D_IU = 1110
# Per 100 g, and FDA's daily value for each
NUTRIENTS = {
    "calcium_mg": (1087, 1300.0),
    "iron_mg": (1089, 18.0),
    "potassium_mg": (1092, 4700.0),
    "vit_c_mg": (1162, 90.0),
    "vit_d_ug": (1114, 20.0),
}
DAILY = {k: v for k, (_, v) in NUTRIENTS.items()}
# On 3 to 6% of labels, mostly foods with them added. Tested on those alone, an
# estimate would look right and still be too high for every other food
TOO_RARE = {
    "magnesium_mg": 1090, "zinc_mg": 1095, "phosphorus_mg": 1091, "selenium_ug": 1103,
    "b1_mg": 1165, "b2_mg": 1166, "b3_mg": 1167, "b6_mg": 1175, "b12_ug": 1178,
    "folate_ug": 1177, "vit_a_ug": 1106, "vit_k_ug": 1185,
}

# One brand in this many is held out for the final test, and one for tuning
FOLDS = 5
TEST, TUNE = 0, 1


def download(path: Path) -> Path:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(URL, part)
        part.rename(path)
    return path


def _read(z: zipfile.ZipFile, file: str, columns: dict) -> pd.DataFrame:
    with z.open(f"{NAME}/{file}") as f:
        return csv.read_csv(
            f,
            parse_options=csv.ParseOptions(newlines_in_values=True),
            convert_options=csv.ConvertOptions(
                include_columns=list(columns), column_types=columns, strings_can_be_null=True
            ),
        ).to_pandas()


def read(path: Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Every product, and every amount on its label (per 100 g or 100 ml)."""
    text, whole = pa.string(), pa.int32()
    with zipfile.ZipFile(path) as z:
        foods = _read(z, "branded_food.csv", {
            "fdc_id": whole, "brand_owner": text, "gtin_upc": text, "ingredients": text,
            "serving_size_unit": text, "branded_food_category": text,
            "preparation_state_code": text,
        })
        names = _read(z, "food.csv", {"fdc_id": whole, "description": text, "publication_date": text})
        amounts = _read(z, "food_nutrient.csv", {"fdc_id": whole, "nutrient_id": whole, "amount": pa.float64()})
    return foods.merge(names, on="fdc_id"), amounts


def key(text: pd.Series) -> pd.Series:
    """Letters only, so punctuation doesn't make two products of one."""
    return text.fillna("").str.lower().str.replace(r"[^a-z]+", " ", regex=True).str.strip()


COMPANY = re.compile(r"\b(inc|llc|ltd|co|corp|corporation|company|limited|the|usa|foods?|brands?)\b")


def brand_key(owner: pd.Series) -> pd.Series:
    return key(owner).str.replace(COMPANY, "", regex=True).str.split().str.join(" ")


def fold_of(brand: str) -> int:
    """Which part a brand belongs to. Fixed by its name, so it never moves."""
    return int.from_bytes(hashlib.sha256(brand.encode()).digest()[:4], "big") % FOLDS


def prepare(foods: pd.DataFrame, amounts: pd.DataFrame) -> pd.DataFrame:
    """One row per product: its name, ingredients, macros and label micronutrients."""
    foods = foods.assign(gtin=foods.gtin_upc.fillna("").str.lstrip("0"))
    foods = foods.sort_values(["publication_date", "fdc_id"]).drop_duplicates("gtin", keep="last")
    foods = foods[
        foods.serving_size_unit.isin(["g", "GRM", "ml", "MLT"])
        # Values "as prepared" include the milk or eggs people add
        & (foods.preparation_state_code != "PREPARED")
        & (foods.ingredients.str.len() >= 3)
    ]
    wanted = {**MACROS, **{k: i for k, (i, _) in NUTRIENTS.items()}, "vit_d_iu": VITAMIN_D_IU}
    code = {i: k for k, i in wanted.items()}
    amounts = amounts[amounts.nutrient_id.isin(code) & amounts.fdc_id.isin(foods.fdc_id)]
    wide = amounts.assign(code=amounts.nutrient_id.map(code)).pivot_table(
        index="fdc_id", columns="code", values="amount", aggfunc="first"
    )
    wide["vit_d_ug"] = wide.vit_d_ug.fillna(wide.vit_d_iu / 40)
    rows = foods.set_index("fdc_id").join(wide.drop(columns="vit_d_iu"), how="inner").reset_index()

    # Labels typed in wrong: grams that don't fit in 100 g, calories that don't
    # match the macros, more than ten days' worth of a nutrient
    grams = rows[["protein_g", "carbs_g", "fat_g"]].sum(axis=1)
    by_macros = 4 * rows.protein_g + 4 * rows.carbs_g + 9 * rows.fat_g
    rows = rows[
        rows[["kcal", "protein_g", "carbs_g", "fat_g"]].notna().all(axis=1)
        & (rows.kcal <= 902) & (grams <= 105) & (abs(rows.kcal - by_macros) <= 40 + 0.25 * by_macros)
    ].copy()
    for k, daily in DAILY.items():
        rows.loc[(rows[k] < 0) | (rows[k] > 10 * daily), k] = np.nan
    rows = rows[rows[list(DAILY)].notna().any(axis=1)]

    rows["recipe"] = key(rows.ingredients)
    rows["brand"] = brand_key(rows.brand_owner)
    # The same product in another size
    rows = rows.drop_duplicates(["brand", "recipe", "description"], keep="last")
    folds = {b: fold_of(b) for b in rows.brand.unique()}
    rows["fold"] = rows.brand.map(folds).to_numpy(int)
    out = rows[[
        "fdc_id", "description", "ingredients", "branded_food_category",
        "brand", "recipe", "fold", *MACROS, *DAILY,
    ]].rename(columns={"description": "name", "branded_food_category": "category"})
    return out.reset_index(drop=True)


def split(rows: pd.DataFrame, held: int, without: tuple[int, ...] = ()) -> tuple[np.ndarray, np.ndarray]:
    """Masks for training and for the held-out brands.

    A shop's own brand is often another brand's product under a new label, so a
    training food with the same ingredients list as a held-out one is dropped.
    """
    test = (rows.fold == held).to_numpy()
    seen = rows.recipe[test | rows.fold.isin(without).to_numpy()]
    train = ~test & ~rows.fold.isin(without).to_numpy() & ~rows.recipe.isin(set(seen)).to_numpy()
    return train, test
