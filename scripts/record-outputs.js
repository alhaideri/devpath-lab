/*
 * Runs every combination of the PHP Lab exercises with PHP and stores the output in the content files.
 * Usage: npm run record   (set PHP_BIN if php is not on the PATH)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, joinLines } from './content.js';
import { combinations, fillSlots } from '../site/assets/js/lib/slots.js';
import { phpAvailable, runPhp } from './php.js';

if (!phpAvailable()) {
  console.error('PHP with the pdo_sqlite extension is required. Set PHP_BIN to its location.');
  process.exit(1);
}

for (const name of ['exercises', 'challenges']) {
  const file = join(ROOT, 'content', `${name}.json`);
  const items = JSON.parse(readFileSync(file, 'utf8'));
  for (const [id, item] of Object.entries(items)) {
    if (!item.slots) continue;
    const { code } = joinLines(item);
    item.results = Object.fromEntries(
      combinations(item.slots).map((key) => [key, runPhp(fillSlots(code, item.slots, key))]),
    );
    const solutions = Object.values(item.results).filter((output) => output === item.results[item.answer]).length;
    console.log(`${id}: ${Object.keys(item.results).length} combinations, ${solutions} with the right output`);
  }
  writeFileSync(file, `${JSON.stringify(items, null, 2)}\n`);
}
