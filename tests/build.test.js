import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHtml } from '../scripts/html.js';

test('the HTML reader understands attributes, entities, void elements and scripts', () => {
  const document = parseHtml('<!doctype html><main id="a" hidden><p class="x y">1 &lt; 2 &amp;amp;<br>\n  <b>end</b></p><script>if (1 < 2) "<p>";</script></main>');
  const main = document.first('main');
  assert.deepEqual(main.attributes, { id: 'a', hidden: '' });
  assert.equal(document.first('.y').line, '1 < 2 &amp; end');
  assert.equal(document.first('script').text, 'if (1 < 2) "<p>";');
  assert.equal(document.all('p').length, 1);
  assert.ok(document.first('[hidden]') === main && document.first('#a') === main);
});

test('the HTML reader finds end tags that are missing or misplaced', () => {
  assert.throws(() => parseHtml('<div><p>Text</div>'), /<\/div> closes <p>/);
  assert.throws(() => parseHtml('<div><p>Text</p>'), /<div> has no end tag/);
});
