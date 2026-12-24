# GRIT's models

Training and testing for the models GRIT ships (Phase 9 of the
[plan](../docs/PLAN_PHASES_5_TO_9.md)). Nothing here runs in production: each
model is exported to a small file the backend reads.

**The rule:** a model ships only if it passes its gate on data it wasn't
trained on, and beats simpler methods. Each one's report is in `reports/`.

| Model | Ships as | Report |
|---|---|---|
| Strength levels | `packages/backend/data/strength-levels.json` (17 KB) | [strength-levels.md](reports/strength-levels.md) |

## Set up

Python 3.13:

```bash
cd ml
pip install -r requirements.txt
python -m pytest     # unit tests, seconds
python eval.py       # checks each shipped model on a small sample; CI runs both
```

## Strength levels

"Stronger than about 62% of men who compete", for squat, bench press and
deadlift, by sex, bodyweight and age.

```bash
python -m strength.train    # about a minute, plus a 170 MB download
```

It downloads OpenPowerlifting's latest results to `ml/data/` (not committed;
delete the file to get a newer release), trains, tests, and writes the report.
**Only if the gate passes** does it write the model, the cases the backend's
test compares against and the CI sample. Commit them together. Once or twice a
year is enough.

| File | What it does |
|---|---|
| `strength/data.py` | Downloads, cleans, and splits lifters by meet |
| `strength/quantiles.py` | Smoothed quantile regression on splines, in NumPy |
| `strength/model.py` | Fits, saves and reads the model |
| `strength/evaluate.py` | The gate: calibration, order, and three baselines |
| `strength/train.py` | Runs it all and writes the report |

The backend reads the model in
`packages/backend/src/workouts/strength-levels.ts`.

**Data:** the OpenPowerlifting project, <https://www.openpowerlifting.org>,
public domain. A copy is at <https://gitlab.com/openpowerlifting/opl-data>.
`samples/strength.csv` holds 10,000 lifters' sex, bodyweight, age and lifts,
without names or meets.
