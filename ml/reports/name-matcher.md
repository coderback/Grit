# Name matcher

Puts the right food first when someone searches "steak" or Smart log reads
"boiled rice". Before, foods were ordered by spelling alone, so "steak" gave
steak sauce.

**It passed, with nothing to spare on the first five.**

| On 438 test phrases | Before | Now | Gate |
|---|---|---|---|
| Right food first | 65.8% | **80.6%** (77% to 84%) | 75% |
| Right food in the first five | 85.2% | **92.0%** (89% to 94%) | 92% |

The ranges are 95%. The first five is 403 of 438, and 403 is the fewest that
passes. The gain is much surer than the exact level: the new order is right
first where the old one wasn't for 83 phrases, and the reverse for 18.

**Smart log**, on the 415 of them the AI read as one food:

| It logs | Before | Now |
|---|---|---|
| The right food | 58.3% | **76.6%** |
| Close (low-fat, raw, or cooked another way) | 8.9% | 5.1% |
| A wrong food | 8.4% | **2.4%** |
| No match, so the AI's own estimate | 24.3% | 15.9% |

**Since then,** 45 more Nigerian dishes were added, some of them because this
test found them missing. The figures above are from before that. On the new
database, 452 phrases have a right food: 82.7% right first, 93.6% in five. Don't
read that as a better matcher, because the dishes were chosen partly from these
phrases, and whoever wrote the recipes also graded them.

## How it works

There's no trained model: rules passed the gate, so the plan's embeddings and
reranker weren't built.

1. Postgres proposes up to 150 foods by spelling, as before. It also tries
   other names for the same food ("chips" in the UK is French fries) and, when
   little is found, all the words but one.
2. `packages/backend/src/food/food-match.ts` reads each name the way food
   tables write them. In "Bread, white, sliced" the food is bread and the rest
   describes it, so an unasked-for word costs more the more it changes the
   food: "sliced" nothing, "powder" or "sauce" a lot.
3. Smart log also compares calories and macros with what the AI read, and uses
   its estimate when no food fits.

A search takes about as long as before: typically 43 ms instead of 32, and 126
instead of 132 for the slowest one in twenty.

## Where it's weakest

| Users in | Phrases | With a right food | Right first, before | Now | In five, before | Now |
|---|---|---|---|---|---|---|
| US | 208 | 193 | 70% | 85% | 88% | 94% |
| UK | 171 | 157 | 66% | 83% | 89% | 95% |
| Nigeria | 65 | 43 | 44% | 65% | 53% | 74% |
| France, Finland, India, Canada, Jamaica | 56 | 45 | 69% | 69% | 91% | 89% |

- **Nigeria:** a third of the phrases have no right food in the database, such
  as banga soup, afang soup, nkwobi, okpa and kilishi. Better matching can't
  fix that; recipes can.
- **The other five countries** didn't improve.
- **Foods the database lacks:** 62 phrases, left out of the scores above. Search
  should show nothing for them, but does for only 11 (30 before), because it
  now tries harder. A wrong suggestion is easier to log by mistake.

## The test

- **Phrases:** 879 everyday food names, 500 of them the test set (121 from
  outside the US and UK). The other 379 were for practice, and every rule and
  weight was set on those.
- **The answers:** each phrase's results from the old and new search were
  pooled, shuffled and graded right, close or wrong by an AI that wasn't told
  which search found them. 73 test grades were then corrected by fixed rules,
  whichever search they helped: one part of a meal isn't the meal, and "Soup,
  NFS" isn't every soup.
- All of it is in `samples/food-names.csv`.

What to know before trusting it:

- **The same author** wrote the phrases, the synonyms and the corrections.
- **The same AI model** graded the foods and read the phrases for Smart log.
- **No person has checked the grades yet.** The Nigerian ones need it most.
- **The test was run more than once.** 714 phrases were scored first (80.3%
  first, 90.1% in five). 214 of them, picked at random, then moved to practice,
  and the other 500 stayed unread. Those 500 gave 80.6% and 92.2%. Reading the
  results showed nonsense for missing foods (key lime pie for "kenkey"). A first
  fix dropped the first five to 91.3% and was replaced; the second gave the
  result above.
- Only foods that some version of search found were graded, so a right food
  that no version found isn't counted against either.

## Run it again

On a database with every food table imported:

```bash
cd packages/backend
DATABASE_URL=... npx tsx scripts/name-matcher.ts practice -v   # while tuning
DATABASE_URL=... npx tsx scripts/name-matcher.ts test          # once, at the end
```

It takes under a minute and calls no AI. Grade any result it lists as ungraded
first. CI checks the order of the graded names in `food-match.spec.ts`.

Food names are from USDA FoodData Central (public domain), CoFID (Open
Government Licence), CNF (Open Government Licence – Canada), CIQUAL (Licence
Ouverte) and Fineli (CC BY 4.0).
