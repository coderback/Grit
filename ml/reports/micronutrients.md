# Micronutrient estimates: accuracy report

Written by `python -m micronutrients.train`. Don't edit the numbers by hand.

Labels leave most vitamins and minerals out. This works out likely amounts from
the ingredients list, the product's name and the calories and macros, and gives
a range. A value from a label or a lab always wins.

- **Data:** USDA FoodData Central's branded foods, 2026-10-29 release (public
  domain): 339,647 US products from 18,144 brands.
- **Test:** 73,506 products from 3,634 brands the model never saw. A product
  whose ingredients list matches one in the test was kept out of training too.
- **Shipped:** calcium, iron, potassium. **Stays hidden:** vitamin C, vitamin D.

## The test

|  | Labels | Answers for | Typical miss | Good source right | Its good sources that are | Good sources it finds | Range holds the label | Result |
|---|---|---|---|---|---|---|---|---|
| Calcium | 70,082 | 72% | 19% | 98% | 93% | 77% | 94% | **passed** |
| Iron | 70,307 | 65% | 19% | 94% | 81% | 75% | 92% | **passed** |
| Potassium | 43,970 | 80% | 18% | 99% | 85% | 79% | 94% | **passed** |
| Vitamin C | 36,551 | 68% | 80% | 98% | 69% | 32% | 94% | failed |
| Vitamin D | 37,539 | 94% | 53% | 99% | 100% | 0% | 96% | failed |

- **Answers for:** the model says nothing when its range is wide or it can't
  read the list. Everything to the right is on the foods it answers for.
- **Typical miss:** half of foods are closer than this. Counted only where the
  label or the estimate has at least 5% of a day's worth in 100 g, because most
  foods have next to none and answering zero would look accurate.
- **Good source:** 15% of a day's worth in 100 g.
- **Range:** meant to hold the label's amount for 80% of foods or more.

To pass, a nutrient needs a typical miss of at most 25%, good source right for
at least 85%, at least 70% of the foods it calls a good source to be one, a range
that holds 75% to 95% of labels, an answer for at least 30% of foods, and to beat
both simpler methods.

Why the others failed:

- **Vitamin C:** typical miss 80%, over 25%; 69% of its good sources are, under 70%.
- **Vitamin D:** typical miss 53%, over 25%; range holds the label 96% of the time.

## Against simpler methods

On the same foods: the middle value for the product's USDA category, and the
lab-tested USDA food with the closest name.

|  | Miss: GRIT | Category | Nearest food | Good source: GRIT | Category | Nearest food |
|---|---|---|---|---|---|---|
| Calcium | 19% | 49% | 76% | 98.1% | 96.4% | 91.8% |
| Iron | 19% | 37% | 65% | 93.5% | 86.8% | 84.1% |
| Potassium | 18% | 38% | 57% | 99.0% | 97.1% | 96.2% |
| Vitamin C | 80% | 100% | 164% | 98.0% | 96.9% | 91.0% |
| Vitamin D | 53% | 100% | 100% | 99.1% | 98.9% | 97.9% |

## By kind of food

The typical miss, and how many foods it's over (at least 50), for the test's
most common categories.

|  | Calcium | Iron | Potassium |
|---|---|---|---|
| Popcorn, Peanuts, Seeds & Related Snacks | 19% of 1,152 | 13% of 1,143 | 10% of 1,068 |
| Cheese | 7% of 2,044 | 99% of 200 | 52% of 62 |
| Ice Cream & Frozen Yogurt | 13% of 2,464 | 45% of 339 | 19% of 457 |
| Cookies & Biscuits | 59% of 202 | 18% of 1,405 | 31% of 140 |
| Candy | 26% of 237 | 68% of 98 | 15% of 98 |
| Cakes, Cupcakes, Snack Cakes | 45% of 297 | 22% of 1,483 | 38% of 70 |
| Chips, Pretzels & Snacks | 75% of 86 | 18% of 174 | 8% of 768 |
| Fruit & Vegetable Juice, Nectars & Fruit Drinks | – | – | 38% of 58 |
| Breads & Buns | 30% of 526 | 12% of 1,373 | 28% of 89 |
| Cereal | 19% of 287 | 14% of 794 | 9% of 681 |
| Dips & Salsa | 50% of 269 | 87% of 170 | 35% of 87 |
| Other Snacks | 56% of 126 | 22% of 400 | 23% of 109 |
| Chocolate | 20% of 516 | 25% of 61 | 18% of 195 |
| Pasta by Shape & Type | 29% of 194 | 11% of 655 | 20% of 163 |
| Snack, Energy & Granola Bars | 27% of 224 | 19% of 724 | 18% of 585 |

## Examples

Picked at random from the test, per 100 g.

| Product |  | Label | Estimate |
|---|---|---|---|
| Supreme Pizza Melt | Calcium | 135 mg | ≈ 146 (98.6 to 175) |
| Chocolate Creme Sandwich Frozen Dairy Dessert,… | Calcium | 99 mg | ≈ 59.1 (22.4 to 91.2) |
| Mozzarella Reduced Fat String Cheese, Mozzarella | Calcium | 714 mg | ≈ 642 (416 to 736) |
| Muller, Corner, Lowfat Yogurt, Dark Chocolate &… | Calcium | 133 mg | ≈ 132 (81.8 to 143) |
| Artisanal Style Bread, Artisanal Style | Calcium | 171 mg | ≈ 110 (71.6 to 171) |
| Fudge Brownie Pie, Fudge Brownie | Iron | 1.7 mg | ≈ 2.48 (1.6 to 3.93) |
| Ginger Cookie Crisps, Ginger | Iron | 3.33 mg | ≈ 2.6 (1.39 to 3.22) |
| Vanilla Latte Flavored Muffins With Creme… | Iron | 1.5 mg | ≈ 1.35 (1.11 to 2.04) |
| Lemon Pie Blueberry Cake | Iron | 1.82 mg | ≈ 1.04 (0.403 to 1.82) |
| Kashi Crunchy Bars Honey 1.4Oz | Iron | 2.6 mg | ≈ 2.6 (1.85 to 3.51) |
| Flour Tortillas | Potassium | 348 mg | ≈ 114 (34.9 to 158) |
| Braised Beef Stew, Braised Beef | Potassium | 253 mg | ≈ 190 (114 to 280) |
| Blueberry Hazelnut Flavored Oatmeal + Whole… | Potassium | 386 mg | ≈ 302 (181 to 354) |
| Spicy Jalapeno Flavored Artisan Kettle Cooked… | Potassium | 1,320 mg | ≈ 1,200 (1,030 to 1,670) |
| Kashi Golean Bars Dark Chocolate Cashew Chia… | Potassium | 444 mg | ≈ 408 (286 to 749) |

## Limits

- **US labels only.** Trained and tested on them, and on English ingredients
  lists. How well it does elsewhere isn't measured. The UK, for one, adds
  calcium and iron to most white flour by law.
- **Labels aren't lab results.** They're rounded, and US rules let a food have
  up to 20% less of a nutrient it naturally contains than its label says. The
  miss includes that.
- **Magnesium, zinc, phosphorus, selenium, and vitamins A, B, E and K aren't
  tested.** At most 7% of labels give each, mostly foods with it added, so a
  test on those would say nothing about the rest. They stay hidden.
- Amounts of ingredients are guessed from their order in the list.

## How the test was settled

The rules were committed before any model was trained. One brand in 5 was held
out for the test and another for tuning; the settings, and how wide a range is
worth answering with, were chosen on the tuning brands alone.
