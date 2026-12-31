/*
 * Creates the pictures for the README and for link previews.
 * Usage: npm run screenshots
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, build } from './build.js';
import { launchChrome } from './chrome.js';
import { loadContent } from './content.js';
import { startServer } from './serve.js';
import { catalog } from '../site/assets/js/catalog.js';
import { dayOf, emptyState, newAchievements } from '../site/assets/js/lib/progress.js';

const content = loadContent();

/** Example progress, so the dashboard shows what it looks like in use. */
function exampleState() {
  const state = emptyState();
  const before = (days) => new Date(Date.now() - days * 86_400_000);
  const add = (kind, id, days) => {
    state.completions[kind][id] = before(days).toISOString();
    const day = dayOf(before(days));
    state.activity[day] = (state.activity[day] ?? 0) + 1;
  };
  [...catalog.lessons.html, ...catalog.lessons.css.slice(0, 4), ...catalog.lessons.php.slice(0, 2)].forEach(({ id }, index) => {
    add('lesson', id, 60 - index * 5);
    state.quizzes[id] = { best: index % 4 === 1 ? 2 : 3, total: 3, attempts: 1, last: before(60 - index * 5).toISOString() };
  });
  content.missions.slice(0, 5).forEach(({ id }, index) => add('mission', id, index));
  content.exercises.slice(0, 4).forEach(({ id }, index) => add('exercise', id, index * 2));
  content.challenges.slice(0, 5).forEach(({ id }, index) => add('challenge', id, 20 + index * 3));
  for (const { id } of newAchievements(state, catalog)) state.achievements[id] = before(1).toISOString();
  return state;
}

const type = (lines) => async (page) => {
  await page.click('.terminal-line input');
  for (const line of lines) {
    await page.type(line);
    await page.press('Enter');
  }
};

const pictures = [
  ['home', '', { }],
  ['lesson', 'learn/css/grid/', { }],
  ['playground', 'playground/?load=profile-card', { }],
  ['terminal', 'terminal/', { scheme: 'dark', act: async (page) => {
    await page.click('[data-mission="top-visitors"] > summary');
    await page.waitFor(() => document.querySelector('.terminal-screen').textContent.includes('Mission started'));
    await type(['ls logs', "cut -d ' ' -f 1 logs/access.log | sort | uniq -c | sort -rn", 'for f in logs/*.log; do echo "$f: $(wc -l < "$f") lines"; done'])(page);
  } }],
  ['php-lab', 'php-lab/', { scheme: 'dark', act: (page) => page.click('[data-slots="quotes"] button') }],
  ['dashboard', 'dashboard/', { }],
  ['mobile-home', '', { size: [390, 844] }],
  ['mobile-lesson', 'learn/php/variables-and-types/', { size: [390, 844], scheme: 'dark' }],
  ['../../site/assets/img/social', '', { size: [1200, 630], factor: 1 }],
];

build();
const { server, url } = await startServer();
const chrome = await launchChrome();
mkdirSync(join(ROOT, 'docs/screenshots'), { recursive: true });

const results = await Promise.all(pictures.map(async ([name, path, { size = [1440, 900], scheme = 'light', act, factor = 1 }]) => {
  const page = await chrome.newPage();
  await page.setSize(...size, { deviceScaleFactor: factor });
  await page.setScheme(scheme);
  await page.goto(url);
  if (!name.includes('social')) await page.run((state) => localStorage.setItem('devpath.progress', state), JSON.stringify(exampleState()));
  await page.goto(new URL(path, url).href);
  await act?.(page);
  await page.run(() => {
    document.querySelector('.toasts').remove();
    document.activeElement.blur();
    window.scrollTo({ top: 0, behavior: 'instant' });
    return new Promise((resolve) => { setTimeout(resolve, 500); });
  });
  return [name, await page.screenshot()];
}));
// A running development server rebuilds the site when a file changes, so write everything at the end.
for (const [name, picture] of results) writeFileSync(join(ROOT, 'docs/screenshots', `${name}.png`), picture);

await chrome.close();
server.close();
