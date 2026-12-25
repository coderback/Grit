# GRIT's models

Training and testing for the models GRIT ships (Phase 9 of the
[plan](../docs/PLAN_PHASES_5_TO_9.md)). Nothing here runs in production: each
model is exported to a small file the backend reads.

**The rule:** a model ships only if it passes its gate on data it wasn't
trained on, and beats simpler methods. Each one's report is in `reports/`.

| Model | Ships as | Report |
|---|---|---|
| Strength levels | `packages/backend/data/strength-levels.json` (17 KB) | [strength-levels.md](reports/strength-levels.md) |
| Portion defaults | `packages/food-data/data/portions.json` (350 KB) | [portion-defaults.md](reports/portion-defaults.md) |
| Name matcher | rules in `packages/backend/src/food/food-match.ts` | [name-matcher.md](reports/name-matcher.md) |
| Micronutrient estimates | `packages/backend/data/micronutrients.json` (2.2 MB) | [micronutrients.md](reports/micronutrients.md) |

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

## Name matcher

Which food someone means by "steak" or "chips". Rules, not a trained model, so
there's nothing to train: [the report](reports/name-matcher.md) says how to run
the test. `samples/food-names.csv` holds the graded phrases, and
`samples/food-name-readings.json` what the AI read for each.

## Micronutrient estimates

Likely calcium, iron and potassium for a packaged food whose label leaves them
out, from its ingredients list, name and macros. Always with a range.

```bash
npm run export-foods -w packages/food-data -- ../../ml/data/foods.csv   # from the repository root
cd ml && python -m micronutrients.train    # about 15 minutes on 4 cores, plus a 450 MB download
```

The first command writes the lab-tested foods one baseline uses. The second
downloads USDA's branded foods to `ml/data/branded/` (not committed), trains,
tests, and writes the report. Each nutrient passes or fails on its own. **Only
those that pass** go in the model, with the cases the backend's test compares
against and the CI sample. Commit them together. USDA has a new release twice a
year: set `RELEASE` in `data.py`. Once a year is enough.

| File | What it does |
|---|---|
| `micronutrients/data.py` | Downloads, cleans, and splits products by brand |
| `micronutrients/ingredients.py` | Reads an ingredients list into rough shares |
| `micronutrients/features.py` | Products as numbers: macros, ingredients, name |
| `micronutrients/model.py` | Fits the trees, and writes and reads the model |
| `micronutrients/baselines.py` | The two simpler methods to beat |
| `micronutrients/evaluate.py` | The gate, for each nutrient |
| `micronutrients/train.py` | Runs it all and writes the report |

The backend reads the model in `packages/backend/src/food/micronutrients.ts`,
when a product is saved. `ingredients.py` and that file must read a list the same
way: change both, then train again. Products saved before a new model keep the
estimates they have.

**Data:** U.S. Department of Agriculture, Agricultural Research Service.
FoodData Central, <https://fdc.nal.usda.gov>, public domain.
`samples/micronutrients.csv` holds 1,000 products from held-out brands.

## Portion defaults

How many grams a food starts on: 56 g (2 slices) of bread, 9 g of olive oil.

```bash
npm run export-foods -w packages/food-data -- ../../ml/data/foods.csv   # from the repository root
cd ml && python -m portions.train    # about 15 seconds, plus a 360 MB download
```

The first command writes the foods GRIT imports, with each table's own default.
The second downloads the NHANES food diaries to `ml/data/nhanes/` (not
committed), works out the portions, tests them, and writes the report. **Only if
the gate passes** does it write the portions and the CI sample. Run both again
after a new USDA survey release (every two years) or a new food table, then
re-import the tables.

| File | What it does |
|---|---|
| `portions/data.py` | Downloads and reads the diaries and the foods |
| `portions/estimate.py` | The survey's median, and guesses from similar foods |
| `portions/evaluate.py` | The gate: held-out people, the AI's guesses, held-out foods |
| `portions/train.py` | Runs it all and writes the report |

The importers read the file in `packages/food-data/src/portions.ts`.

**Data:** the National Health and Nutrition Examination Survey (CDC, National
Center for Health Statistics), 2017 to March 2020 and August 2021 to August
2023, public domain. `samples/portions.csv` holds 8,000 entries' food and grams,
without the person. `samples/portion-guesses.csv` holds the AI's guesses for 135
food names.
