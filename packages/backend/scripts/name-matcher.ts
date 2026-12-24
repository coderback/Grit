import { readFileSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';
import { FoodDbService } from '../src/food/food-db.service';
import type { ModelItem } from '../src/meal-parse/meal-parse';
import { MealParseService } from '../src/meal-parse/meal-parse.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { csvRows } from '../src/test-utils/csv';

/**
 * Scores search and Smart log's matching against graded food names, on a
 * database with every food table imported. Nothing is written, and no AI is
 * called: Smart log's readings of the phrases are saved with the grades.
 *
 *   DATABASE_URL=... npx tsx scripts/name-matcher.ts [practice|test] [-v]
 *
 * Tune on `practice` only, and keep `test` for the final answer. A result
 * nobody has graded counts as wrong and is listed, so grade it first
 * (ml/samples/food-names.csv).
 */
const SAMPLES = join(__dirname, '../../../ml/samples');
const verbose = process.argv.includes('-v');
const chosen = process.argv[2] === 'test' ? 'test' : 'practice';

interface Phrase {
  phrase: string;
  country: string;
  grades: Map<string, string>;
}

function phrases(): Phrase[] {
  const all = new Map<string, Phrase>();
  const file = readFileSync(join(SAMPLES, 'food-names.csv'), 'utf8');
  for (const [set, phrase, country, food, , grade] of csvRows(file).slice(1)) {
    if (set !== chosen) continue;
    const key = `${phrase}|${country}`;
    const entry = all.get(key) ?? { phrase, country, grades: new Map() };
    if (food) entry.grades.set(food, grade);
    all.set(key, entry);
  }
  return [...all.values()];
}

const share = (n: number, of: number) => `${((100 * n) / of).toFixed(1)}%`;

async function main() {
  const readings = JSON.parse(
    readFileSync(join(SAMPLES, 'food-name-readings.json'), 'utf8'),
  ) as Record<string, ModelItem[]>;
  // The user's own products and Open Food Facts' live search aren't tested
  process.env.FOOD_LIVE_SEARCH = 'off';
  const prisma = new PrismaClient();
  const db = prisma as unknown as PrismaService;
  const search = new FoodDbService(db);
  const smart = new MealParseService(
    db,
    ...([{}, null, ''] as unknown as [never, never, never]),
  ) as unknown as {
    lookupDatabase(
      item: ModelItem,
      country: string,
      opts: { portion: boolean },
    ): Promise<{ foodId?: string } | undefined>;
  };

  const list = phrases();
  const count = { first: 0, five: 0, search: 0, ungraded: 0 };
  const logged: Record<string, number> = {};
  let items = 0;
  for (const { phrase, country, grades } of list) {
    // Only what the tables hold can be found
    if (![...grades.values()].includes('right')) continue;
    count.search++;
    const found = (await search.search(phrase, { country, limit: 5 })).map(
      (f) => f.offId ?? '',
    );
    count.ungraded += found.filter((id) => !grades.has(id)).length;
    const first = grades.get(found[0]) ?? 'nothing';
    const five = found.some((id) => grades.get(id) === 'right');
    if (first === 'right') count.first++;
    if (five) count.five++;

    // Smart log, where the AI read the phrase as one food
    const read = readings[phrase] ?? [];
    let match = '-';
    if (read.length === 1) {
      items++;
      const id = (
        await smart.lookupDatabase(read[0], country, { portion: true })
      )?.foodId;
      match = id ? (grades.get(id) ?? 'ungraded') : 'nothing';
      logged[match] = (logged[match] ?? 0) + 1;
    }
    if (verbose && (first !== 'right' || !['right', '-'].includes(match))) {
      console.log(
        `${phrase} [${country}]: search ${first}${five ? '' : ', none in five'}; Smart log ${match}`,
      );
    }
  }
  console.log(
    `${chosen}: ${count.search} of ${list.length} phrases have a right food`,
  );
  console.log(
    `Search: right first ${share(count.first, count.search)}, in the first five ${share(count.five, count.search)}, ungraded ${count.ungraded}`,
  );
  console.log(
    `Smart log (${items}): ${Object.entries(logged)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${k} ${share(n, items)}`)
      .join(', ')}`,
  );
  await prisma.$disconnect();
}

void main();
