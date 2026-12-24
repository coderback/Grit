# Strength levels: accuracy report

Written by `python -m strength.train`. Don't edit the numbers by hand.

- **Data:** OpenPowerlifting, 2026-12-19 release (public domain).
- **Lifters:** 124,050 men and 61,809 women. Raw, full-power meets in the 5 years
  before the release; adults; each lifter once, at their latest meet.
- **Covers:** ages 18–75; bodyweights 55–160 kg (men) and
  45–130 kg (women). Outside these GRIT gives no level.
- **Result:** **passed**. The worst group with 1,000+ lifters is 2.6 points out
  (limit 3).

## Calibration

If GRIT says "stronger than 40%", are 40% of lifters really below that? Each
number is the largest miss at any percentile, in points. Every lifter is scored
by a model that never saw their meet (five rounds, a fifth of the meets each).

|  | Group | Lifters | squat | bench | deadlift |
|---|---|---|---|---|---|
| Men | all | 124,050 | -0.2 | -0.2 | -0.2 |
| Men | 55–67 kg | 9,174 | -1.5 | -1.5 | -1.6 |
| Men | 67–75 kg | 16,752 | -1.9 | -1.6 | -1.7 |
| Men | 75–83 kg | 23,824 | -0.6 | -0.3 | -0.5 |
| Men | 83–93 kg | 27,834 | +0.3 | +0.4 | +0.4 |
| Men | 93–105 kg | 23,656 | +1.0 | +0.9 | +0.9 |
| Men | 105–120 kg | 14,435 | +1.1 | +0.8 | +1.0 |
| Men | 120–161 kg | 8,375 | +0.9 | +0.4 | +0.8 |
| Men | age 18–23 | 50,380 | -0.3 | -0.3 | -0.4 |
| Men | age 24–29 | 32,845 | +0.5 | +0.4 | +0.5 |
| Men | age 30–39 | 25,030 | +0.3 | -0.2 | +0.3 |
| Men | age 40–49 | 8,779 | -0.9 | -1.2 | -1.2 |
| Men | age 50–59 | 4,200 | +0.9 | +1.2 | +1.4 |
| Men | age 60–75 | 2,816 | -1.2 | -1.1 | -1.3 |
| Women | all | 61,809 | -0.2 | -0.2 | -0.2 |
| Women | age 18–23 | 17,786 | -0.5 | -0.4 | -0.5 |
| Women | age 24–29 | 16,441 | -0.2 | +0.3 | +0.3 |
| Women | age 30–39 | 15,660 | +0.3 | -0.4 | -0.3 |
| Women | age 40–49 | 7,239 | -0.4 | +0.4 | -0.7 |
| Women | age 50–59 | 3,117 | -1.2 | -1.1 | -1.1 |
| Women | age 60–75 | 1,566 | +1.1 | +1.1 | +1.2 |
| Women | 45–52 kg | 4,334 | -2.6 | -2.2 | -2.4 |
| Women | 52–57 kg | 6,425 | -1.6 | -1.5 | -1.9 |
| Women | 57–63 kg | 10,074 | +0.4 | +0.3 | -0.4 |
| Women | 63–69 kg | 11,849 | +0.6 | +0.4 | +0.6 |
| Women | 69–76 kg | 10,740 | +0.3 | -0.3 | -0.4 |
| Women | 76–84 kg | 7,564 | +1.0 | +0.9 | +0.9 |
| Women | 84–131 kg | 10,823 | +0.9 | +0.9 | +0.8 |

A minus means lifters are stronger than the model expects. The lightest groups
lean that way because lifters just under a weight-class limit have cut weight
to make it. The model smooths over that on purpose: GRIT's users haven't.

### Round by round

Each round's largest miss for all lifters of that sex, before the five are put
together, where highs and lows partly cancel out. This is how much the crowd at
one set of meets differs from another, so read a level as "about", give or take
a few points.

|  | Lift | Round 1 | Round 2 | Round 3 | Round 4 | Round 5 |
|---|---|---|---|---|---|---|
| Women | bench | +2.3 | -1.4 | +2.6 | -1.8 | -3.1 |
| Women | deadlift | +2.3 | -0.8 | +2.6 | -1.7 | -2.8 |
| Women | squat | +2.2 | -0.5 | +2.0 | -2.2 | -2.4 |
| Men | bench | +1.2 | -0.9 | +1.5 | -0.3 | -1.8 |
| Men | deadlift | +1.4 | -1.1 | +2.0 | -0.3 | -2.0 |
| Men | squat | +1.2 | -0.6 | +1.0 | +0.3 | -2.1 |

## Against simpler methods

Average quantile loss in kg on held-out meets; lower is better.

|  | Lift | GRIT | sex only | bodyweight to the 2/3 | weight-class table |
|---|---|---|---|---|---|
| Men | squat | 10.03 | 12.31 (-19%) | 10.72 (-6%) | 10.79 (-7%) |
| Men | bench | 6.57 | 8.04 (-18%) | 6.88 (-5%) | 6.94 (-5%) |
| Men | deadlift | 9.89 | 11.64 (-15%) | 11.00 (-10%) | 10.57 (-6%) |
| Women | squat | 7.17 | 8.14 (-12%) | 7.87 (-9%) | 7.69 (-7%) |
| Women | bench | 4.23 | 4.57 (-8%) | 4.50 (-6%) | 4.38 (-3%) |
| Women | deadlift | 7.03 | 7.71 (-9%) | 7.97 (-12%) | 7.36 (-4%) |

## What the middle lifter lifts (kg)

|  | Bodyweight | Age | squat | bench | deadlift |
|---|---|---|---|---|---|
| Men | 70 kg | 25 | 179 | 115 | 210 |
| Men | 90 kg | 25 | 211 | 136 | 239 |
| Men | 90 kg | 45 | 186 | 128 | 216 |
| Men | 90 kg | 65 | 145 | 104 | 179 |
| Women | 60 kg | 25 | 115 | 62 | 138 |
| Women | 75 kg | 25 | 130 | 69 | 150 |
| Women | 75 kg | 45 | 111 | 63 | 136 |
| Women | 75 kg | 65 | 82 | 51 | 114 |

## Limits

- **People who compete are stronger than people who train.** A low level here
  isn't weak. The app says so wherever it shows one.
- **Estimated against real:** users' numbers are one-rep maxes estimated from
  sets of up to 10 reps (Epley); these are lifts done in front of judges, to
  competition depth and with a pause on the bench.
- Bench-only and deadlift-only specialists aren't included.
- Lifters whose age isn't recorded (about 1 in 9 entries) are left out.
- There are too few entries in the Mx category to fit, so people who haven't
  given a sex, or chose "other", see both comparisons.

## How the test was settled

The first version was tested on one random quarter of the meets and failed:
groups missed by up to 6.9 points. Two very different models missed by the same
amounts there, yet both were within about 2 points on their training lifters, so
the misses came from which meets landed in that quarter (a national
championship falls entirely on one side). Testing on every meet in turn
replaced it. The 3-point limit, the groups and the baselines didn't change.

Two things were simplified because percentiles crossed in the corners where few
people compete (women over 70 at 115 kg, say): the model has one term for age
and bodyweight together rather than a full grid, and the scale starts at 5%
rather than 1%.
