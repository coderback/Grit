# Portion defaults

How many grams a food starts on in search and Smart log, so logging "rice"
starts from what people really eat instead of 100 g. Written by
`python -m portions.train`; don't edit by hand.

**It passed.**

## What it's made from

- **The amounts:** NHANES, the US health survey, 2017 to March 2020 and August
  2021 to August 2023. 13,076 adults listed everything they ate on two days;
  353,781 entries are used here. Public domain.
- **Survey foods** get the middle amount people ate at one go. USDA's own
  default counts as three more entries, which steadies rarely eaten foods.
- **Other foods** get a guess: the middle portion of the 15 surveyed foods most
  alike in name, calories and macros. A food with no close match gets no guess
  and keeps the default it had.
- **Alcohol** is left at USDA's default, one drink. The survey's middle amount
  for beer is 600 g, and GRIT shouldn't suggest that.

| Foods | In the table | Given a portion |
|---|---|---|
| USDA survey foods | 5,432 | 4,621 |
| USDA's other foods | 8,005 | 5,632 |
| UK (CoFID) | 2,887 | 1,605 |
| France (CIQUAL) | 3,484 | 2,002 |
| Canada (CNF) | 5,690 | 3,944 |

## The tests

A miss of 1.5× means the default is typically one and a half times too much or
too little. Even a perfect default misses, because people eat different amounts.

### Survey foods, on people the medians weren't worked out from

| Starting on | Typical miss | Within 25% |
|---|---|---|
| 100 g | 3.32× | 11% |
| USDA's default | 1.79× | 30% |
| Survey median | 1.71× | 34% |

### Next to the AI's guesses

Smart log's own instructions and model were given 133 food names without an
amount (`samples/portion-guesses.csv`). Each food counts once. A difference below zero
is better than the AI; the range is 95%.

| Starting on | Typical miss | Difference (log) | Closer for |
|---|---|---|---|
| AI's guess | 1.87× |  |  |
| USDA's default | 1.73× | -0.08 (-0.12 to -0.04) | 62% |
| Survey median | 1.65× | -0.12 (-0.17 to -0.08) | 77% |

So Smart log uses the survey's portion when someone says nothing about how much.
It keeps the AI's reading whenever they do, or when there's a photo.

The survey's own wording is stiffer than anything people type, so the whole of
Smart log was also run on everyday phrases ("cucumber", "white bread") in
December 2026, for US and UK users:

| Phrases | Portion changed | Closer when changed | Average miss before | After |
|---|---|---|---|---|
| 63, used to fix the matching | 39 to 41 | 79% to 80% | 0.62 | 0.58 |
| 60 new ones | 28 to 33 | 73% to 82% | 0.71 | 0.67 to 0.68 |

All 20 phrases that said how much ("some almonds", "a big bowl of cereal") kept
the AI's reading. The misses left are mostly the wrong food: "hot dog" finds the
sausage without its bun, and "cabbage" finds it raw.

### Guesses, on foods unlike any they learned from

Each survey food was guessed with it and every related food left out (all apples
are guessed without any apple). The stronger the match, the better the guess;
only 0.3 and over is used.

| Match | Foods | Guess misses by | 100 g misses by | Used |
|---|---|---|---|---|
| 0 to 0.1 | 173 | 3.07× | 3.87× | no |
| 0.1 to 0.3 | 222 | 2.23× | 3.01× | no |
| 0.3 to 0.6 | 324 | 2.07× | 2.59× | yes |
| 0.6 to 1 | 320 | 1.88× | 2.52× | yes |
| 1 to 2 | 505 | 1.77× | 2.41× | yes |
| over 2 | 468 | 1.76× | 2.42× | yes |

A guess replaces a table's own default only if it's at least 15% closer. For
USDA's other foods and Canada's, this is tested on those that are a survey food by
another name.

| Foods | What a guess replaces | Tested on | Before | After | Used |
|---|---|---|---|---|---|
| UK, France | 100 g | 1617 | 2.47× | 1.84× | yes |
| USDA's other foods | its first serving | 334 | 2.41× | 2.09× | yes |
| Canada | its own serving | 248 | 2.49× | 2.14× | yes |

## Limits

- **These are American portions.** Drinks and restaurant dishes especially may be
  larger than elsewhere. GRIT's own Nigerian recipes keep their own portions.
- Guesses for UK and French foods are tested on American foods, as no diaries
  with those tables' foods are public. Their names differ more, so expect them
  to do somewhat worse than the table says.
- The settings (15 foods, how strong a match) were chosen on this same data.
  Several others were tried and gave similar results.
- Splitting by meal or by sex was tried too. Neither helped by more than 1%.
- A guess still loses to the AI's in general, so Smart log only uses the
  survey's own portions.
- People under-report what they eat in diaries, though mostly by leaving foods out.
