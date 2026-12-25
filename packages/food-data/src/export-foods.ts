import { createWriteStream } from 'fs';
import { resolve } from 'path';
import {
  ciqualFiles,
  ciqualJob,
  cnfFile,
  cnfJob,
  cofidFile,
  cofidJob,
  downloadFdc,
  fdcJobs,
} from './jobs';
import type { Job } from './run';

/**
 * The generic foods as a CSV for training models (`ml/portions`, and a
 * baseline for `ml/micronutrients`), read from
 * the same files the importers use, with each source's own default serving.
 * No database needed:
 *
 *   npm run export-foods -w packages/food-data -- ../../ml/data/foods.csv
 */
const NUTRIENTS = [
  'kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
  'alcohol_g',
  'calcium_mg',
  'iron_mg',
  'potassium_mg',
  'vit_c_mg',
  'vit_d_ug',
] as const;

const cell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function main(path: string | undefined) {
  if (!path) throw new Error('Where to? Give a path for the CSV');
  const log = (line: string) => console.log(line);
  const jobs: Job[] = [
    ...fdcJobs(await downloadFdc(['foundation', 'sr', 'fndds'], { log }), log),
    cofidJob(await cofidFile({ log }), log),
    cnfJob(await cnfFile(), log),
    ciqualJob(await ciqualFiles({ log }), log),
  ];
  const out = createWriteStream(resolve(path));
  out.write(
    `${['source', 'id', 'name', 'category', 'serving', 'serving_g', ...NUTRIENTS].join(',')}\n`,
  );
  for (const job of jobs) {
    for await (const r of job.records()) {
      const own = r.servings?.find((s) => s.typical);
      out.write(
        `${[
          r.source,
          r.externalId,
          r.name,
          r.category,
          own?.label,
          own?.grams,
          ...NUTRIENTS.map((n) => r.nutrients[n]),
        ]
          .map(cell)
          .join(',')}\n`,
      );
    }
  }
  await new Promise<void>((done, fail) => {
    out.on('error', fail);
    out.end(done);
  });
}

main(process.argv[2]).catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
