import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent, catalogOf } from '../scripts/content.js';
import { highlight } from '../site/assets/js/lib/highlight.js';
import { html, raw } from '../site/assets/js/lib/html.js';
import {
  cleanState, currentStreak, dayOf, emptyState, gradeQuiz, longestStreak, newAchievements, nextLesson, ruleProgress,
} from '../site/assets/js/lib/progress.js';
import { combinations, fillSlots } from '../site/assets/js/lib/slots.js';
import { blocks, inline } from '../site/assets/js/lib/text.js';

const catalog = catalogOf(loadContent());
const complete = (state, ids, kind = 'lesson') => {
  for (const id of ids) state.completions[kind][id] = '2026-01-01T10:00:00.000Z';
  return state;
};

test('html escapes values and keeps safe pieces', () => {
  assert.equal(String(html`<p title="${'"x"'}">${'<b>'}</p>`), '<p title="&quot;x&quot;">&lt;b&gt;</p>');
  assert.equal(String(html`${raw('<i>')}${[html`<b>1</b>`, '&']}${false}${null}${0}`), '<i><b>1</b>&amp;0');
});

test('text formatting escapes HTML inside and outside code', () => {
  assert.doesNotMatch(String(inline('<script> and `<script>`')), /<script/);
  assert.match(String(blocks('One `a`\n\nTwo')), /<p>One <code>a<\/code><\/p>/);
});

test('the highlighter never changes or loses text', () => {
  const decode = (text) => text.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
  for (const { sections } of loadContent().lessons) {
    for (const { code } of sections) {
      if (code) assert.equal(decode(String(highlight(code.source, code.lang))), code.source);
    }
  }
  for (const language of ['html', 'css', 'php', 'bash', 'text']) {
    const source = '<img src=x onerror="alert(1)"> \'unclosed /* & <!-- $a {';
    const result = String(highlight(source, language));
    assert.equal(decode(result), source);
    assert.doesNotMatch(result, /<(?!\/?span)/);
  }
});

test('streaks count days in a row', () => {
  const days = ['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-05'];
  assert.equal(longestStreak(days), 3);
  assert.equal(longestStreak([]), 0);
  assert.equal(currentStreak(days, '2026-03-05'), 1);
  assert.equal(currentStreak(days, '2026-03-02'), 3, 'yesterday still counts');
  assert.equal(currentStreak(days, '2026-03-04'), 0);
  assert.equal(dayOf(new Date(2026, 0, 5)), '2026-01-05');
});

test('the next lesson follows the path that was used last', () => {
  assert.equal(nextLesson(emptyState(), catalog).track, 'html');
  const state = complete(emptyState(), [catalog.lessons.linux[0].id]);
  assert.equal(nextLesson(state, catalog).id, catalog.lessons.linux[1].id);
  const all = complete(emptyState(), Object.values(catalog.lessons).flat().map(({ id }) => id));
  assert.equal(nextLesson(all, catalog), null);
});

test('every achievement can be earned, and none is earned at the start', () => {
  assert.deepEqual(newAchievements(emptyState(), catalog), []);
  const state = complete(emptyState(), Object.values(catalog.lessons).flat().map(({ id }) => id));
  complete(state, Object.values(catalog.projects).flat(), 'project');
  for (const kind of ['challenge', 'mission', 'exercise']) {
    complete(state, Array.from({ length: catalog.practice[kind] }, (_, index) => `item-${index}`), kind);
  }
  for (const { id } of Object.values(catalog.lessons).flat()) state.quizzes[id] = { best: 3, total: 3, attempts: 1, last: '2026-01-01' };
  for (let day = 1; day <= 28; day += 1) state.activity[`2026-02-${String(day).padStart(2, '0')}`] = 1;
  assert.deepEqual(newAchievements(state, catalog).map(({ id }) => id), catalog.achievements.map(({ id }) => id));
});

test('the "every track" rule counts paths, not lessons', () => {
  const state = complete(emptyState(), catalog.lessons.html.map(({ id }) => id));
  assert.deepEqual(ruleProgress({ type: 'every_track' }, state, catalog), { value: 1, target: 4 });
});

test('damaged or foreign progress data becomes a valid state', () => {
  for (const input of [null, 7, 'x', [], {}, { completions: 5 }, { quizzes: { a: null } }]) {
    assert.deepEqual(cleanState(input), emptyState());
  }
  const state = cleanState(JSON.parse(`{
    "completions": { "lesson": { "html/a": "2026-01-01", "__proto__": "2026-01-01", "<b>": "2026-01-01", "css/b": 5 } },
    "quizzes": { "html/a": { "best": 9, "total": 3, "attempts": 1, "last": "2026-01-01" } },
    "activity": { "2026-01-01": -4, "2026-01-02": 2 }
  }`));
  assert.deepEqual(state.completions.lesson, { 'html/a': '2026-01-01' });
  assert.deepEqual(state.quizzes, {});
  assert.deepEqual(state.activity, { '2026-01-02': 2 });
});

test('quizzes are graded by option number', () => {
  assert.deepEqual(gradeQuiz([{ answer: 1 }, { answer: 0 }], [1, 2]), { correct: [true, false], score: 1, total: 2 });
});

test('slot helpers list all combinations and fill the code', () => {
  assert.deepEqual(combinations({ a: ['x', 'y'], b: ['1', '2'] }), ['0,0', '0,1', '1,0', '1,1']);
  assert.equal(fillSlots('{{a}} $& {{b}} {{a}}', { a: ['x', '$1'], b: ['1'] }, '1,0'), '$1 $& 1 $1');
});
