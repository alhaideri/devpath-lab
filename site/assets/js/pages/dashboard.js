import { catalog } from '../catalog.js';
import { currentStreak, dayOf, longestStreak, nextLesson, ruleProgress } from '../lib/progress.js';
import {
  exportProgress, getPreference, getState, importProgress, onProgress, resetProgress, setPreference,
} from '../store.js';
import { showToast } from '../ui.js';

const find = (selector) => document.querySelector(selector);
const lessons = Object.values(catalog.lessons).flat();
const showDate = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

function setFigure(name, value, total) {
  const element = find(`[data-figure="${name}"]`);
  element.textContent = value;
  if (total === undefined) return;
  const small = document.createElement('small');
  small.textContent = ` of ${total}`;
  element.append(small);
}

function showNext(state) {
  const next = nextLesson(state, catalog);
  find('[data-next-title]').textContent = next ? next.title : 'You completed every lesson';
  find('[data-next-meta]').textContent = next
    ? `${next.track === 'linux' ? 'Linux and Bash' : next.track.toUpperCase()}, about ${next.minutes} minutes`
    : 'Show what you can do in a final project.';
}

function showFigures(state) {
  const { completions, quizzes, activity } = state;
  const done = (kind) => Object.keys(completions[kind]).length;
  const practice = Object.values(catalog.practice).reduce((sum, number) => sum + number, 0);
  setFigure('lessons', done('lesson'), lessons.length);
  setFigure('quizzes', Object.values(quizzes).filter((quiz) => quiz.best === quiz.total).length, lessons.length);
  setFigure('practice', done('challenge') + done('mission') + done('exercise'), practice);
  setFigure('streak', currentStreak(Object.keys(activity), dayOf(new Date())));
}

/** Twelve columns of seven days. The last column is the current week. */
function showActivity({ activity }) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7) - 77);
  let active = 0;
  let steps = 0;
  const cells = Array.from({ length: 84 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const value = activity[dayOf(date)] ?? 0;
    const cell = document.createElement('span');
    if (date > today) cell.className = 'is-future';
    if (value > 0) {
      cell.dataset.level = value >= 6 ? 3 : value >= 3 ? 2 : 1;
      active += 1;
      steps += value;
    }
    cell.title = `${showDate.format(date)}: ${count(value, 'step')}`;
    return cell;
  });
  const summary = active
    ? `${count(steps, 'step')} on ${count(active, 'day')}. Your longest streak is ${count(longestStreak(Object.keys(activity)), 'day')}.`
    : 'Complete a lesson, a quiz or an exercise to fill the first square.';
  const chart = find('[data-activity]');
  chart.replaceChildren(...cells);
  chart.setAttribute('aria-label', `Activity in the last 12 weeks: ${summary}`);
  find('[data-activity-summary]').textContent = summary;
}

function showQuizzes({ quizzes }) {
  const recent = Object.entries(quizzes)
    .map(([id, quiz]) => ({ ...quiz, lesson: lessons.find((lesson) => lesson.id === id) }))
    .filter(({ lesson }) => lesson)
    .sort((a, b) => (a.last < b.last ? 1 : -1))
    .slice(0, 6);
  const list = find('[data-quizzes]');
  if (!recent.length) {
    const item = document.createElement('li');
    item.textContent = 'No results yet. Every lesson ends with a short quiz.';
    list.replaceChildren(item);
    return;
  }
  list.replaceChildren(...recent.map(({ lesson, best, total }) => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = `${document.body.dataset.root}learn/${lesson.id}/#quiz`;
    link.textContent = lesson.title;
    const result = document.createElement('span');
    result.textContent = `${best} of ${total}`;
    item.append(link, result);
    return item;
  }));
}

function showBadges(state) {
  for (const { id, rule } of catalog.achievements) {
    const badge = find(`[data-badge="${id}"]`);
    const earned = state.achievements[id];
    const { value, target } = ruleProgress(rule, state, catalog);
    badge.classList.toggle('is-earned', Boolean(earned));
    badge.querySelector('.badge-state').textContent = earned
      ? `Earned on ${showDate.format(new Date(earned))}`
      : `${Math.min(value, target)} of ${target}`;
  }
}

function show() {
  const state = getState();
  for (const update of [showNext, showFigures, showActivity, showQuizzes, showBadges]) update(state);
}

onProgress(show);
show();

/* Preferences */

const theme = document.getElementById('theme-choice');
const showTheme = () => { theme.value = getPreference('theme') ?? 'system'; };

theme.addEventListener('change', () => {
  if (theme.value === 'system') {
    delete document.documentElement.dataset.theme;
    setPreference('theme', null);
  } else {
    document.documentElement.dataset.theme = theme.value;
    setPreference('theme', theme.value);
  }
});
document.addEventListener('themechange', showTheme);
showTheme();

/* Data */

document.getElementById('export').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([exportProgress()], { type: 'application/json' }));
  link.download = `devpath-progress-${dayOf(new Date())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

const file = document.getElementById('import-file');
document.getElementById('import').addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  try {
    importProgress(await file.files[0].text());
    showToast('Your progress was imported.');
  } catch {
    showToast('This file does not contain DevPath Lab progress. Choose a file that you exported here.');
  }
  file.value = '';
});

const dialog = document.getElementById('reset-dialog');
document.getElementById('reset').addEventListener('click', () => {
  dialog.returnValue = '';
  dialog.showModal();
});
dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'delete') return;
  resetProgress();
  showToast('Your progress was deleted.');
});
