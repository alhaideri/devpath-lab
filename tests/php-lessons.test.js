import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../scripts/content.js';
import { lintPhp, phpAvailable, runPhp } from '../scripts/php.js';

const content = loadContent();
const skip = phpAvailable() ? false : 'PHP with pdo_sqlite is not installed';

const codes = content.lessons.filter(({ track }) => track === 'php').flatMap(({ id, sections, exercise }) => (
  [...sections.map(({ code }) => code), exercise.solution].filter((code) => code?.lang === 'php').map((code) => ({ id, ...code }))));

test('all lesson code is valid', { skip }, () => {
  for (const { id, title, source } of codes) assert.equal(lintPhp(source), null, `${id}: ${title}`);
});

test('the shown output of lessons is the real output', { skip }, () => {
  for (const { id, title, source, output } of codes) {
    if (output !== undefined) assert.equal(runPhp(source).trimEnd(), output.trimEnd(), `${id}: ${title}`);
  }
});
