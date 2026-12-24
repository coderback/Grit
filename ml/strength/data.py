"""OpenPowerlifting's meet results: download, clean and split.

The data is in the public domain (https://www.openpowerlifting.org).
"""

import hashlib
import io
import re
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

URL = "https://openpowerlifting.gitlab.io/opl-csv/files/openpowerlifting-latest.zip"

LIFTS = {"squat": "Best3SquatKg", "bench": "Best3BenchKg", "deadlift": "Best3DeadliftKg"}
SEXES = ("M", "F")

# GRIT is for adults, and older meets had fewer and weaker lifters
MIN_AGE = 18
YEARS = 5
# Meets are split into this many parts, each held out for testing in turn
FOLDS = 5

COLUMNS = [
    "Name", "Sex", "Event", "Equipment", "Age", "BodyweightKg", *LIFTS.values(),
    "Place", "Federation", "Date", "MeetName", "Sanctioned",
]


def download(path: Path) -> Path:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(URL, part)
        part.rename(path)
    return path


def read(path: Path) -> tuple[pd.DataFrame, str]:
    """The raw results, and the date they were published."""
    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist() if n.endswith(".csv"))
        released = re.search(r"\d{4}-\d{2}-\d{2}", name).group()
        with z.open(name) as f:
            df = pd.read_csv(io.BufferedReader(f), usecols=COLUMNS, low_memory=False)
    return df, released


def fold_of(meet: str) -> int:
    """Which test part a meet belongs to. Fixed by its name, so it never moves."""
    return int.from_bytes(hashlib.sha256(meet.encode()).digest()[:4], "big") % FOLDS


def prepare(df: pd.DataFrame, released: str) -> pd.DataFrame:
    """One row per lifter: their latest raw, full-power meet as an adult.

    - Raw: the lifts people do in a gym (knee sleeves at most).
    - Full power: squat, bench press and deadlift on the same day, so the
      three lifts share one group of lifters rather than bench specialists.
    - Latest meet: where each lifter stands now, to compare with what the
      user can do now. Keeping one stops regulars from counting many times.
    """
    since = (pd.Timestamp(released) - pd.DateOffset(years=YEARS)).strftime("%Y-%m-%d")
    lifts = list(LIFTS.values())
    keep = (
        (df.Equipment == "Raw")
        & (df.Event == "SBD")
        & (df.Sanctioned != "No")
        & df.Sex.isin(SEXES)
        & (df.Date >= since)
        & (df.Age >= MIN_AGE)
        & (df.BodyweightKg > 0)
        # Disqualified, failed a drug test, or didn't turn up
        & ~df.Place.astype(str).isin(["DQ", "DD", "NS"])
        & (df[lifts] > 0).all(axis=1)
    )
    latest = (
        df[keep]
        .sort_values(["Date", "MeetName"], kind="stable")
        .drop_duplicates("Name", keep="last")
    )
    meets = latest.Federation + "|" + latest.Date + "|" + latest.MeetName
    folds = {m: fold_of(m) for m in meets.unique()}
    return pd.DataFrame(
        {
            "sex": latest.Sex.to_numpy(),
            "bodyweight": latest.BodyweightKg.to_numpy(float),
            "age": latest.Age.to_numpy(float),
            **{k: latest[c].to_numpy(float) for k, c in LIFTS.items()},
            "fold": meets.map(folds).to_numpy(int),
        }
    )


def small_sample(rows: pd.DataFrame, per_sex: int, seed: int = 9) -> pd.DataFrame:
    """A fixed sample of the lifters for CI, without names or meets."""
    rng = np.random.default_rng(seed)
    parts = []
    for sex in SEXES:
        x = rows[rows.sex == sex]
        parts.append(x.iloc[rng.permutation(len(x))[:per_sex]])
    return pd.concat(parts).drop(columns="fold").reset_index(drop=True)
