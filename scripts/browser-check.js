/*
 * Uses the finished site like a visitor: opens every page and tries every interactive feature.
 *
 * Usage: npm run check             builds the site and checks it on this computer
 *        npm run check -- URL      checks a published copy
 */
import assert from 'node:assert/strict';
import { build, renderSite } from './build.js';
import { launchChrome } from './chrome.js';
import { loadContent } from './content.js';
import { startServer } from './serve.js';

const content = loadContent();
const local = process.argv[2] ? null : (build(), await startServer());
const base = process.argv[2] ? process.argv[2].replace(/\/*$/, '/') : local.url;
const address = (path) => new URL(path, base).href;
const chrome = await launchChrome();

const SIZES = [[375, 812], [768, 1024], [1440, 900]];
const paths = [...renderSite().keys()].filter((name) => name.endsWith('index.html')).map((name) => name.replace(/index\.html$/, ''));

/* Every page: no errors, and nothing wider than the screen */

async function checkPages(list) {
  const page = await chrome.newPage();
  for (const path of list) {
    await page.goto(address(path));
    for (const [width, height] of SIZES) {
      await page.setSize(width, height);
      const wide = await page.run(() => {
        const limit = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= limit) return null;
        return [...document.body.querySelectorAll('*')].filter((element) => element.getBoundingClientRect().right > limit + 1)
          .slice(0, 3).map((element) => `${element.tagName}.${element.className}`).join(', ');
      });
      assert.equal(wide, null, `${path} is wider than ${width} pixels`);
    }
    const images = await page.run(() => [...document.images].filter((image) => !image.naturalWidth).map(({ src }) => src));
    assert.deepEqual(images, [], path);
    assert.deepEqual(page.problems, [], path);
  }
}

/* Features */

const features = {
  async 'lesson: quiz, completion and bookmark are saved'(page) {
    const lesson = content.lessons[0];
    await page.goto(address(`learn/${lesson.id}/`));
    const choose = async (pick) => {
      for (const [index, question] of lesson.quiz.entries()) {
        await page.click(`[data-question]:nth-of-type(${index + 1}) label`, pick(question)).catch(() => (
          page.run((q, a) => document.querySelectorAll('[data-question]')[q].querySelectorAll('input')[a].click(), index, pick(question))));
      }
      await page.click('[data-quiz] button');
    };
    await page.click('[data-quiz] button');
    assert.match(await page.text('.quiz-result'), /Answer question 1/);
    await choose(({ answer, options }) => (answer + 1) % options.length);
    assert.match(await page.text('.quiz-result'), /^0 of/);
    await page.click('[data-quiz] button');
    await choose(({ answer }) => answer);
    assert.match(await page.text('.quiz-result'), /are correct\.$/);
    await page.click('[data-complete]');
    await page.click('.bookmark');
    await page.reload();
    assert.deepEqual(await page.run(() => ['[data-complete]', '.bookmark'].map((query) => document.querySelector(query).getAttribute('aria-pressed'))), ['true', 'true']);
    assert.match(await page.text('[data-track-count="html"]'), /^1\//);

    await page.goto(address('bookmarks/'));
    assert.equal(await page.run(() => document.querySelectorAll('[data-bookmark-row]:not([hidden])').length), 1);
    await page.click('[data-bookmark-row]:not([hidden]) button');
    assert.equal(await page.run(() => document.querySelector('[data-empty]').hidden), false);
  },

  async 'playground: preview, saved draft, width and keyboard'(page) {
    await page.goto(address('playground/'));
    const inPreview = (query) => page.run((selector) => document.querySelector('iframe').contentDocument?.querySelector(selector)?.textContent ?? null, query);
    const type = async (id, text) => {
      await page.click(`#${id}`);
      await page.run((area) => document.getElementById(area).select(), id);
      await page.type(text);
    };
    await type('html', '<h1 id="t">Saved text</h1><script>document.getElementById("t").textContent = "script ran"</script><img src="x" onerror="document.body.innerHTML = 1">');
    await type('css', 'h1 { color: rgb(1, 2, 3); }');
    await page.waitFor(() => {
      const { contentDocument: frame } = document.querySelector('iframe');
      const heading = frame?.querySelector('h1');
      return heading?.textContent === 'Saved text' && frame.defaultView.getComputedStyle(heading).color === 'rgb(1, 2, 3)';
    });
    // The attempts to run a script are reported by the browser, which is what should happen.
    assert.ok(page.problems.length > 0 && page.problems.every((text) => /script|Content Security Policy|x/i.test(text)));

    await type('html', '<p>One</p>');
    await page.press('Tab');
    assert.equal(await page.run(() => document.getElementById('html').value), '<p>One</p>  ');
    await page.press('Escape');
    await page.press('Tab');
    assert.equal(await page.run(() => document.activeElement.id), 'css');
    await page.waitFor(() => document.querySelector('iframe').contentDocument?.querySelector('p')?.textContent === 'One');
    await page.reload();
    await page.waitFor(() => document.querySelector('iframe').contentDocument?.querySelector('p')?.textContent === 'One');

    await page.setSize(1440, 900);
    await page.click('[data-width="phone"]');
    await page.waitFor(() => document.querySelector('.preview-size').textContent === '375 px wide');

    const lesson = content.lessons.find(({ id }) => id === 'css/grid');
    await page.goto(address(`playground/?load=${lesson.id}/exercise`));
    assert.equal(await page.run(() => document.getElementById('html').value), lesson.exercise.starter.html);
    assert.ok(await inPreview('body'));
    page.problems = [];
  },

  async 'terminal: every mission can be completed by typing'(page) {
    await page.goto(address('terminal/'));
    for (const { id, solution } of content.missions) {
      await page.click(`[data-mission="${id}"] > summary`);
      await page.waitFor((mission) => document.querySelector('.terminal-screen').textContent.includes('Mission started')
        && document.querySelector(`[data-mission="${mission}"]`).open, id);
      await page.click('.terminal-line input');
      for (const line of solution.join('\n').split('\n')) {
        await page.type(line);
        await page.press('Enter');
      }
      await page.waitFor((mission) => document.querySelector(`[data-mission="${mission}"]`).classList.contains('is-done'), id);
    }
  },

  async 'terminal: completion, history, editor and keyboard exit'(page) {
    await page.goto(address('terminal/'));
    const value = () => page.run(() => document.querySelector('.terminal-line input').value);
    await page.click('.terminal');
    await page.type('cat doc');
    await page.press('Tab');
    await page.type('n');
    await page.press('Tab');
    assert.equal(await value(), 'cat documents/notes.txt ');
    await page.press('Enter');
    await page.press('ArrowUp');
    assert.equal(await value(), 'cat documents/notes.txt ');
    await page.press('Enter');
    await page.type('nano fresh.txt');
    await page.press('Enter');
    await page.waitFor(() => document.activeElement.matches('.nano textarea'));
    await page.type('from the editor');
    await page.click('.nano button[value="save"]');
    await page.waitFor(() => document.activeElement.matches('.terminal-line input'));
    await page.type('cat fresh.txt');
    await page.press('Enter');
    assert.match(await page.text('.terminal-entry:last-child'), /from the editor/);
    await page.press('Escape');
    await page.press('Tab');
    assert.equal(await page.run(() => document.activeElement.closest('.terminal')), null);
  },

  async 'PHP Lab: wrong and right choices show the recorded output'(page) {
    await page.goto(address('php-lab/'));
    for (const { id, slots, results, answer } of content.exercises) {
      const names = Object.keys(slots);
      const run = async (key) => {
        await page.run((form, list, values) => list.forEach((name, index) => {
          const select = document.querySelector(`[data-slots="${form}"]`).elements[name];
          select.value = values[index];
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }), id, names, key.split(','));
        await page.click(`[data-slots="${id}"] button[type="submit"]`);
        return page.run((form) => {
          const element = document.querySelector(`[data-slots="${form}"]`);
          return [element.querySelector('samp').textContent, element.querySelector('.slots-status').textContent];
        }, id);
      };
      const [output, status] = await run(names.map(() => 0).join(','));
      assert.equal(output, results[names.map(() => 0).join(',')] || '(no output)', id);
      assert.match(status, /Not yet/, id);
      assert.deepEqual(await run(answer), [results[answer], 'Correct.'], id);
    }
    assert.equal(await page.run(() => document.querySelectorAll('.lab-item.is-done').length), content.exercises.length);
  },

  async 'challenges: every solution passes, the starting point does not'(page) {
    for (const challenge of content.challenges) {
      await page.setSize(challenge.track === 'css' ? 375 : 1440, 900);
      await page.goto(address(`challenges/${challenge.id}/`));
      const solved = () => page.run(() => !document.querySelector('.solved').hidden);
      if (challenge.type === 'web') {
        await page.click('#check');
        await page.waitFor(() => /goals reached/.test(document.querySelector('.slots-status').textContent));
        assert.equal(await solved(), false, challenge.id);
        for (const [language, source] of Object.entries(challenge.solution)) {
          await page.run((id, text) => {
            const area = document.getElementById(id);
            area.value = text;
            area.dispatchEvent(new Event('input'));
          }, language, source);
        }
        await page.click('#check');
        await page.waitFor(() => /[Gg]oals reached/.test(document.querySelector('.slots-status').textContent));
        const missing = await page.run(() => [...document.querySelectorAll('[data-check]:not(.is-met)')].map((item) => item.textContent));
        assert.deepEqual(missing, [], challenge.id);
      } else if (challenge.type === 'shell') {
        await page.click('.terminal-line input');
        for (const line of challenge.solution.shell.split('\n')) {
          assert.equal(await page.run(() => document.querySelectorAll('[data-check]').length === document.querySelectorAll('.is-met').length), false);
          if (await solved()) break;
          await page.type(line);
          await page.press('Enter');
          if (await solved()) break;
        }
      } else {
        await page.run((names, values) => names.forEach((name, index) => {
          document.querySelector('[data-slots]').elements[name].value = values[index];
        }), Object.keys(challenge.slots), challenge.answer.split(','));
        await page.click('[data-slots] button');
      }
      assert.equal(await solved(), true, challenge.id);
    }
    await page.goto(address('challenges/'));
    assert.equal(await page.run(() => document.querySelectorAll('.row.is-done').length), content.challenges.length);
  },

  async 'dashboard: figures, badges, export, import and delete'(page) {
    const lessons = content.tracks.find(({ slug }) => slug === 'php').lessons;
    for (const { id } of lessons) {
      await page.goto(address(`learn/${id}/`));
      await page.click('[data-complete]');
    }
    await page.goto(address('projects/php/'));
    await page.click('[data-requirement]');
    await page.goto(address('dashboard/'));
    const figure = () => page.text('[data-figure="lessons"]');
    const start = `${lessons.length} of ${content.lessons.length}`;
    assert.equal(await figure(), start);
    assert.equal(await page.text('[data-figure="streak"]'), '1');
    assert.ok(await page.run(() => document.querySelector('[data-badge="php-line"]').classList.contains('is-earned')));
    assert.ok(await page.run(() => document.querySelectorAll('[data-activity] [data-level]').length === 1));

    await page.run(() => {
      const original = URL.createObjectURL;
      URL.createObjectURL = (blob) => {
        window.exported = blob.text();
        return original(blob);
      };
    });
    await page.click('#export');
    const exported = await page.run(() => window.exported);
    await page.click('#reset');
    await page.click('#reset-dialog button[value="cancel"]');
    assert.equal(await figure(), start);
    await page.click('#reset');
    await page.click('#reset-dialog button[value="delete"]');
    await page.waitFor(() => document.querySelector('[data-figure="lessons"]').textContent.startsWith('0'));

    const upload = (text) => page.run((data) => {
      const input = document.getElementById('import-file');
      const transfer = new DataTransfer();
      transfer.items.add(new File([data], 'progress.json'));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
    }, text);
    await upload('{"not": "progress"}');
    await page.waitFor(() => document.querySelector('.toasts').textContent.includes('does not contain'));
    assert.match(await figure(), /^0/);
    await upload(exported);
    await page.waitFor((text) => document.querySelector('[data-figure="lessons"]').innerText === text, start);
  },

  async 'cheat sheets: search and filter'(page) {
    await page.goto(address('cheatsheets/'));
    const shown = () => page.run(() => [...document.querySelectorAll('[data-entry]')].filter((entry) => entry.offsetParent).length);
    const all = await shown();
    assert.equal(all, Object.values(content.cheatsheets).flat().length);
    await page.click('#q');
    await page.type('chmod');
    const found = await shown();
    assert.ok(found > 0 && found < 5);
    await page.click('button[data-track="css"]');
    assert.equal(await shown(), 0);
    assert.ok(await page.run(() => document.querySelector('[data-empty]').offsetParent !== null));
    await page.reload();
    assert.equal(await page.run(() => document.getElementById('q').value), 'chmod', 'the address keeps the search');
  },

  async 'theme and menu'(page) {
    await page.setScheme('light');
    await page.setSize(375, 812);
    await page.goto(address('learn/'));
    const ground = () => page.run(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(await ground(), 'rgb(255, 255, 255)');
    await page.click('[data-theme-toggle]');
    assert.equal(await ground(), 'rgb(20, 22, 24)');
    await page.goto(address('about/'));
    assert.equal(await ground(), 'rgb(20, 22, 24)', 'the choice is saved');
    await page.click('.topbar [popovertarget]');
    await page.click('.sidebar a[href$="terminal/"]');
    await page.waitFor(() => location.pathname.endsWith('/terminal/'));
  },

  async 'the site works without LocalStorage'(page) {
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } });' });
    await page.goto(address(`learn/${content.lessons[0].id}/`));
    await page.click('[data-complete]');
    await page.waitFor(() => document.querySelector('.toasts').textContent.includes('does not allow'));
    await page.goto(address('playground/'));
    await page.waitFor(() => document.querySelector('iframe').contentDocument?.querySelector('h1'));
  },

  async 'unknown addresses show the 404 page'(page) {
    await page.goto(address('no/such/page/'));
    assert.match(await page.text('h1'), /does not exist/);
    page.problems = page.problems.filter((text) => !/404/.test(text));
    await page.click('main a.button');
    await page.waitFor((home) => location.href === home, base);
  },
};

let failed = 0;
async function report(name, action) {
  try {
    await action();
    console.log(`ok      ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAILED  ${name}\n        ${error.message}`);
  }
}

const share = Math.ceil(paths.length / 4);
await Promise.all([
  ...[0, 1, 2, 3].map((part) => report(`pages ${part * share + 1} to ${Math.min((part + 1) * share, paths.length)} of ${paths.length}, at ${SIZES.length} sizes`, () => checkPages(paths.slice(part * share, (part + 1) * share)))),
  ...Object.entries(features).map(([name, action]) => report(name, async () => {
    const page = await chrome.newPage();
    await page.setSize(1440, 900);
    await action(page);
    assert.deepEqual(page.problems, []);
    await page.close();
  })),
]);

await chrome.close();
local?.server.close();
console.log(failed ? `${failed} checks failed` : `All checks passed for ${base}`);
process.exitCode = failed ? 1 : 0;
