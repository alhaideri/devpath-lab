import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, test } from 'node:test';
import { renderSite } from '../scripts/build.js';
import { ROOT } from '../scripts/content.js';
import config from '../site.config.js';

const files = renderSite();
const pages = [...files].filter(([name]) => name.endsWith('.html'));
const base = new URL(config.url).pathname;
const SITE = join(ROOT, 'site');
const listFiles = (directory) => readdirSync(directory, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));

test('every page has a title, a description, one h1 and no skipped heading level', () => {
  const titles = new Set();
  for (const [name, body] of pages) {
    const title = /<title>([^<]+)<\/title>/.exec(body)?.[1];
    assert.ok(title && !titles.has(title), `${name}: ${title}`);
    titles.add(title);
    assert.match(body, /<meta name="description" content="[^"]{20,}">/, name);
    assert.match(body, /<html lang="en"/, name);

    const markup = body.replace(/<dialog[\s\S]*?<\/dialog>/g, '');
    const levels = [...markup.matchAll(/<h([1-6])[\s>]/g)].map(([, level]) => Number(level));
    assert.equal(levels.filter((level) => level === 1).length, 1, `${name}: h1`);
    const main = markup.slice(markup.indexOf('<main'));
    let previous = 0;
    for (const [, level] of main.matchAll(/<h([1-6])[\s>]/g)) {
      assert.ok(Number(level) <= previous + 1, `${name}: h${level} after h${previous}`);
      previous = Number(level);
    }
  }
});

test('ids are unique and every reference to an id works', () => {
  for (const [name, body] of pages) {
    const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
    assert.equal(new Set(ids).size, ids.length, `${name}: ${ids.filter((id, index) => ids.indexOf(id) !== index)}`);
    for (const [, list] of body.matchAll(/\s(?:for|aria-labelledby|aria-describedby|aria-controls|popovertarget)="([^"]+)"/g)) {
      for (const id of list.split(' ')) assert.ok(ids.includes(id), `${name}: #${id}`);
    }
  }
});

test('all internal links, scripts, styles and icons exist', () => {
  const icons = readFileSync(join(SITE, 'assets/img/icons.svg'), 'utf8');
  let count = 0;
  for (const [name, body] of pages) {
    // Code examples contain links as escaped text, so only real attributes match.
    for (const [, link] of body.replace(/<script type="application\/json"[\s\S]*?<\/script>/g, '').matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (/^https?:/.test(link)) continue;
      const [path, hash] = link.replace(/\?[^#]*/, '').split('#');
      const target = path === '' ? name : path.startsWith('/')
        ? path.slice(base.length) : posix.normalize(posix.join(posix.dirname(name), path)).replace(/^\.\/?/, '');
      const file = target === '' || target.endsWith('/') ? `${target}index.html` : target;
      assert.ok(files.has(file) || existsSync(join(SITE, file)), `${name}: ${link}`);
      if (hash && file.endsWith('icons.svg')) assert.ok(icons.includes(`id="${hash}"`), `${name}: ${link}`);
      else if (hash) assert.ok(files.get(file).includes(`id="${hash}"`), `${name}: ${link}`);
      count += 1;
    }
  }
  assert.ok(count > 1000);
});

test('links to playground examples have an example', () => {
  const data = JSON.parse(/<script type="application\/json" id="page-data">([\s\S]*?)<\/script>/.exec(files.get('playground/index.html'))[1]);
  for (const [name, body] of pages) {
    for (const [, id] of body.matchAll(/playground\/\?load=([^"&]+)"/g)) {
      assert.ok(Object.hasOwn(data.snippets, decodeURIComponent(id)), `${name}: ${id}`);
    }
  }
});

test('form fields and buttons have a name', () => {
  for (const [name, body] of pages) {
    for (const [button, content] of body.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)) {
      const text = content.replace(/<[^>]+>/g, '').trim();
      assert.ok(text || /aria-label="[^"]+"/.test(button), `${name}: ${button}`);
    }
    for (const [field, , attributes] of body.matchAll(/<(input|select|textarea)([^>]*)>/g)) {
      const id = /\sid="([^"]+)"/.exec(attributes)?.[1];
      const start = body.indexOf(field);
      const isInLabel = body.lastIndexOf('<label', start) > body.lastIndexOf('</label>', start);
      assert.ok(isInLabel || /aria-label=/.test(attributes) || (id && body.includes(`for="${id}"`)), `${name}: ${field}`);
    }
  }
});

describe('security', () => {
  test('pages contain no inline scripts, styles or event handlers', () => {
    for (const [name, body] of pages) {
      assert.match(body, /http-equiv="Content-Security-Policy"/, name);
      const markup = body.replace(/<script type="application\/json"[\s\S]*?<\/script>/g, '');
      assert.doesNotMatch(markup, /<script(?![^>]*\ssrc=)/, name);
      assert.doesNotMatch(markup, /<[^>]+\s(?:on\w+|style)=/, name);
      assert.doesNotMatch(markup, /(?:src|href)="(?:javascript|http):/, name);
    }
  });

  test('previews cannot run scripts', () => {
    for (const [name, body] of pages) {
      for (const [frame] of body.matchAll(/<iframe[^>]*>/g)) assert.match(frame, /sandbox="allow-same-origin"/, name);
    }
  });

  test('no script evaluates text as code or loads anything from another host', () => {
    for (const file of listFiles(join(SITE, 'assets/js'))) {
      const source = readFileSync(file, 'utf8');
      assert.doesNotMatch(source, /\beval\(|new Function|document\.write|\bfetch\(|XMLHttpRequest/, file);
      for (const [, path] of source.matchAll(/\bfrom '([^']+)'/g)) {
        assert.match(path, /^\.\.?\//, file);
        assert.ok(path.endsWith('catalog.js') || existsSync(join(file, '..', path)), `${file}: ${path}`);
      }
    }
  });
});

describe('design', () => {
  const css = readFileSync(join(SITE, 'assets/css/base.css'), 'utf8');
  const tokens = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(?:light-dark\((#\w{6}),\s*(#\w{6})\)|(#\w{6}));/g)]
    .map(([, name, light, dark, both]) => [name, [light ?? both, dark ?? both]]));
  const luminance = (hex) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };

  test('text colours have enough contrast in both themes', () => {
    const texts = ['ink', 'muted', 'good', 'bad', 'html-line', 'css-line', 'php-line', 'linux-line'];
    for (const theme of [0, 1]) {
      for (const text of texts) {
        for (const ground of ['ground', 'panel', 'raised']) {
          const ratio = contrast(tokens[text][theme], tokens[ground][theme]);
          assert.ok(ratio >= 4.5, `${text} on ${ground}, theme ${theme}: ${ratio.toFixed(2)}`);
        }
      }
      for (const track of ['html', 'css', 'php', 'linux']) {
        assert.ok(contrast('#ffffff', tokens[`${track}-field`][theme]) >= 4.5, `white on ${track}`);
      }
      assert.ok(contrast(tokens['strong-rule'][theme], tokens.ground[theme]) >= 3, 'borders of controls');
    }
    assert.ok(contrast('#15181a', tokens.signal[0]) >= 4.5);
  });

  test('syntax colours have enough contrast', () => {
    const components = readFileSync(join(SITE, 'assets/css/components.css'), 'utf8');
    for (const [, color] of components.matchAll(/\.t-[\w, .-]+\{ color: (#\w{6})/g)) {
      assert.ok(contrast(color, tokens['code-ground'][0]) >= 4.5, color);
    }
  });
});

test('the site stays light', () => {
  const size = (list) => list.reduce((sum, file) => sum + readFileSync(file).length, 0);
  assert.ok(size(listFiles(join(SITE, 'assets/js'))) < 200_000, 'JavaScript');
  assert.ok(size(listFiles(join(SITE, 'assets/css'))) < 80_000, 'CSS');
  for (const [name, body] of pages) assert.ok(body.length < 200_000, name);
});
