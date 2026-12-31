import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../scripts/content.js';
import { phpAvailable, runPhp } from '../scripts/php.js';
import { combinations, fillSlots } from '../site/assets/js/lib/slots.js';

const content = loadContent();
const skip = phpAvailable() ? false : 'PHP with pdo_sqlite is not installed';

const slotItems = [...content.exercises, ...content.challenges.filter(({ type }) => type === 'slots')];

test('each exercise has results for all choices and one right solution', () => {
  for (const { id, slots, results, answer } of slotItems) {
    assert.deepEqual(Object.keys(results), combinations(slots), id);
    assert.equal(Object.values(results).filter((output) => output === results[answer]).length, 1, id);
    assert.notEqual(answer, combinations(slots)[0], `${id}: the first choices are already right`);
  }
});

test('recorded results match PHP', { skip }, () => {
  for (const { id, code, slots, results } of slotItems) {
    for (const [key, output] of Object.entries(results)) {
      assert.equal(runPhp(fillSlots(code, slots, key)), output, `${id} ${key}. Run "npm run record".`);
    }
  }
});
