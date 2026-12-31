import { catalog } from './catalog.js';
import { cleanState, dayOf, emptyState, newAchievements } from './lib/progress.js';

/*
 * All learner data lives in this browser, in one LocalStorage entry.
 * Other modules never touch localStorage for progress. They call these functions and listen for
 * the "progress" event, which also fires when another tab changes something.
 */

const KEY = 'devpath.progress';
const events = new EventTarget();
let state = read();
let storageWorks = true;

function read() {
  try {
    return cleanState(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return emptyState();
  }
}

function write() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    storageWorks = true;
  } catch {
    storageWorks = false;
  }
}

function notify(earned = []) {
  events.dispatchEvent(new CustomEvent('progress', { detail: { earned, storageWorks } }));
}

function change(update, isActivity = false) {
  state = read();
  update(state);
  if (isActivity) {
    const today = dayOf(new Date());
    state.activity[today] = (state.activity[today] ?? 0) + 1;
  }
  const earned = newAchievements(state, catalog);
  for (const { id } of earned) state.achievements[id] = new Date().toISOString();
  write();
  notify(earned);
}

export const getState = () => state;

export function onProgress(listener) {
  events.addEventListener('progress', (event) => listener(event.detail));
}

export function setCompleted(kind, id, done = true) {
  if (Boolean(state.completions[kind][id]) === done) return;
  change((draft) => {
    if (done) draft.completions[kind][id] = new Date().toISOString();
    else delete draft.completions[kind][id];
  }, done);
}

export function setBookmarked(id, saved) {
  change((draft) => {
    if (saved) draft.bookmarks[id] = new Date().toISOString();
    else delete draft.bookmarks[id];
  });
}

export function recordQuiz(id, score, total) {
  change((draft) => {
    const previous = draft.quizzes[id];
    draft.quizzes[id] = {
      best: Math.max(score, previous?.total === total ? previous.best : 0),
      total,
      attempts: (previous?.attempts ?? 0) + 1,
      last: new Date().toISOString(),
    };
  }, true);
}

export function resetProgress() {
  state = emptyState();
  write();
  notify();
}

export const exportProgress = () => JSON.stringify(state, null, 2);

/** Replace all progress with the content of an exported file. Throws if it is not one. */
export function importProgress(text) {
  const data = JSON.parse(text);
  if (data?.version !== 1 || typeof data.completions !== 'object') {
    throw new Error('This file does not contain DevPath Lab progress.');
  }
  state = cleanState(data);
  write();
  notify();
}

/* Preferences and drafts are small, independent values. */

export function getPreference(name, fallback = null) {
  try {
    return localStorage.getItem(`devpath.${name}`) ?? fallback;
  } catch {
    return fallback;
  }
}

export function setPreference(name, value) {
  try {
    if (value === null) localStorage.removeItem(`devpath.${name}`);
    else localStorage.setItem(`devpath.${name}`, value);
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
}

globalThis.addEventListener?.('storage', (event) => {
  if (event.key === KEY || event.key === null) {
    state = read();
    notify();
  }
});
