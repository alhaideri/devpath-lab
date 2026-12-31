/*
 * Runs every combination of the PHP Lab exercises with PHP and stores the output in data/.
 * The code and its options are read from the HTML pages.
 * Usage: npm run record   (set PHP_BIN if php is not on the PATH)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './build.js';
import { loadContent } from './content.js';
import { combinations, fillSlots } from '../site/assets/js/lib/slots.js';
import { phpAvailable, runPhp } from './php.js';

if (!phpAvailable()) {
  console.error('PHP with the pdo_sqlite extension is required. Set PHP_BIN to its location.');
  process.exit(1);
}

function record({ id, code, slots, answer }) {
  const results = Object.fromEntries(combinations(slots).map((key) => [key, runPhp(fillSlots(code, slots, key))]));
  const solutions = Object.values(results).filter((output) => output === results[answer]).length;
  console.log(`${id}: ${Object.keys(results).length} combinations, ${solutions} with the right output`);
  return results;
}

function update(name, change) {
  const file = join(ROOT, 'data', `${name}.json`);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  change(data);
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

const { exercises, challenges } = loadContent();
update('php-lab', (data) => {
  for (const exercise of exercises) data[exercise.id].results = record(exercise);
});
for (const challenge of challenges.filter(({ type }) => type === 'slots')) {
  update(`challenges/${challenge.id}`, (data) => { data.results = record(challenge); });
}
