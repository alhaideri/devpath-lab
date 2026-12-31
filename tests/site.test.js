import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, test } from 'node:test';
import { ROOT, pageNames, renderPage } from '../scripts/build.js';
import { parseHtml } from '../scripts/html.js';

const { homepage } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const files = new Map(pageNames().map((name) => [name, renderPage(name)]));
const pages = [...files];
const documents = new Map(pages.map(([name, body]) => [name, parseHtml(body)]));
const base = new URL(homepage).pathname;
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

test('every page is well-formed, with one main element and no placeholder left', () => {
  for (const [name, body] of pages) {
    assert.equal(documents.get(name).all('main').length, 1, name);
    assert.doesNotMatch(body, /<!-- include|\{\{root/, name);
  }
});

test('addresses in the head, the links to the root and the sitemap are right', () => {
  const sitemap = readFileSync(join(SITE, 'sitemap.xml'), 'utf8');
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, address]) => address);
  const addresses = pages.map(([name]) => homepage + name.replace(/index\.html$/, '')).filter((address) => !address.endsWith('404.html'));
  assert.deepEqual(listed.sort(), addresses.sort());
  for (const [name, body] of pages) {
    const address = homepage + name.replace(/index\.html$/, '');
    assert.ok(body.includes(`<link rel="canonical" href="${address}">`), name);
    assert.ok(body.includes(`<meta property="og:url" content="${address}">`), name);
    const root = name === '404.html' ? base : '../'.repeat(name.split('/').length - 1) || './';
    assert.ok(body.includes(`data-root="${root}"`), name);
    for (const property of ['title', 'description']) {
      const value = new RegExp(`<meta property="og:${property}" content="([^"]+)">`).exec(body)[1];
      assert.ok(body.includes(property === 'title' ? `<title>${value}</title>` : `<meta name="description" content="${value}">`), `${name}: ${property}`);
    }
  }
});

test('the menu marks the open page and its section', () => {
  const marked = (name) => [...files.get(name).split('</nav>')[0].matchAll(/<a href="([^"]+)" aria-current="(\w+)"/g)].map(([, link, value]) => `${link} ${value}`);
  assert.deepEqual(marked('index.html'), []);
  assert.deepEqual(marked('learn/index.html'), ['../learn/ page']);
  assert.deepEqual(marked('learn/css/index.html'), ['../../learn/css/ page']);
  assert.deepEqual(marked('learn/css/grid/index.html'), ['../../../learn/css/ true', '../../../learn/css/grid/ page']);
  assert.deepEqual(marked('projects/php/index.html'), ['../../projects/ true']);
});

test('ids are unique and every reference to an id works', () => {
  const references = ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'popovertarget'];
  for (const [name, document] of documents) {
    const ids = document.all('[id]').map(({ attributes }) => attributes.id);
    assert.equal(new Set(ids).size, ids.length, `${name}: ${ids.filter((id, index) => ids.indexOf(id) !== index)}`);
    for (const reference of references) {
      for (const { attributes } of document.all(`[${reference}]`)) {
        for (const id of attributes[reference].split(' ')) assert.ok(ids.includes(id), `${name}: #${id}`);
      }
    }
  }
});

test('all internal links, scripts, styles and icons exist', () => {
  const icons = readFileSync(join(SITE, 'assets/img/icons.svg'), 'utf8');
  let count = 0;
  for (const [name, document] of documents) {
    const links = ['href', 'src'].flatMap((key) => document.all(`[${key}]`).map(({ attributes }) => attributes[key]));
    for (const link of links) {
      if (/^https?:/.test(link)) continue;
      const [path, hash] = link.replace(/\?[^#]*/, '').split('#');
      const target = path === '' ? name : path.startsWith('/')
        ? path.slice(base.length) : posix.normalize(posix.join(posix.dirname(name), path)).replace(/^\.\/?/, '');
      const file = target === '' || target.endsWith('/') ? `${target}index.html` : target;
      assert.ok(existsSync(join(SITE, file)), `${name}: ${link}`);
      if (hash && file.endsWith('icons.svg')) assert.ok(icons.includes(`id="${hash}"`), `${name}: ${link}`);
      else if (hash) assert.ok(documents.get(file).first(`#${hash}`), `${name}: ${link}`);
      count += 1;
    }
  }
  assert.ok(count > 1000);
});

test('playground examples and links to them match', () => {
  const playground = documents.get('playground/index.html');
  const examples = Object.keys(JSON.parse(playground.first('#page-data').text));
  assert.deepEqual(playground.first('#snippet').all('option').map(({ attributes }) => attributes.value).filter(Boolean).sort(), [...examples].sort());
  for (const [name, document] of documents) {
    for (const { attributes } of document.all('a')) {
      const id = attributes.href.split('playground/?load=')[1];
      if (id) assert.ok(examples.includes(id), `${name}: ${id}`);
    }
  }
});

test('form fields and buttons have a name', () => {
  for (const [name, document] of documents) {
    for (const button of document.all('button')) {
      assert.ok(button.line || button.attributes['aria-label'], `${name}: ${button.attributes.class}`);
    }
    const fields = (element) => ['input', 'select', 'textarea'].flatMap((tag) => element.all(tag));
    const labels = document.all('label');
    const labelled = new Set(labels.flatMap(fields));
    for (const field of fields(document)) {
      const { id } = field.attributes;
      assert.ok(labelled.has(field) || field.attributes['aria-label']
        || (id && labels.some(({ attributes }) => attributes.for === id)), `${name}: ${field.tag} ${id}`);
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
        assert.ok(existsSync(join(file, '..', path)), `${file}: ${path}`);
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
