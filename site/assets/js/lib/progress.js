/*
 * Pure functions that answer questions about a learner's progress.
 * They know nothing about the page or about storage, which makes them easy to test.
 */

export const KINDS = ['lesson', 'challenge', 'mission', 'exercise', 'project'];

export const emptyState = () => ({
  version: 1,
  completions: Object.fromEntries(KINDS.map((kind) => [kind, {}])),
  quizzes: {},
  bookmarks: {},
  achievements: {},
  activity: {},
});

/** A date in the learner's own time zone, as YYYY-MM-DD. */
export function dayOf(date) {
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

export function longestStreak(days) {
  let longest = 0;
  let current = 0;
  let previous = null;
  for (const number of days.map(dayNumber).sort((a, b) => a - b)) {
    current = number - 1 === previous ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = number;
  }
  return longest;
}

/** The streak that ends today, or yesterday if nothing was done today yet. */
export function currentStreak(days, today) {
  const numbers = new Set(days.map(dayNumber));
  let day = dayNumber(today);
  if (!numbers.has(day)) day -= 1;
  let streak = 0;
  while (numbers.has(day)) {
    streak += 1;
    day -= 1;
  }
  return streak;
}

export function trackProgress(state, catalog, track) {
  const lessons = catalog.lessons[track];
  const done = lessons.filter(({ id }) => state.completions.lesson[id]).length;
  return { done, total: lessons.length };
}

/** Current value and target of an achievement rule. */
export function ruleProgress(rule, state, catalog) {
  const countDone = (kind) => Object.keys(state.completions[kind]).length;

  switch (rule.type) {
    case 'count':
      return { value: countDone(rule.kind), target: rule.min };
    case 'track': {
      const { done, total } = trackProgress(state, catalog, rule.track);
      return { value: done, target: total };
    }
    case 'every_track': {
      const tracks = Object.keys(catalog.lessons);
      return {
        value: tracks.filter((track) => trackProgress(state, catalog, track).done > 0).length,
        target: tracks.length,
      };
    }
    case 'perfect_quizzes':
      return {
        value: Object.values(state.quizzes).filter((quiz) => quiz.best === quiz.total).length,
        target: rule.min,
      };
    case 'streak':
      return { value: longestStreak(Object.keys(state.activity)), target: rule.min };
    case 'projects':
      return {
        value: Object.values(catalog.projects)
          .filter((items) => items.every((id) => state.completions.project[id])).length,
        target: rule.min,
      };
    default:
      throw new Error(`Unknown achievement rule: ${rule.type}`);
  }
}

/** Achievements whose rule is met but that are not in the state yet. */
export const newAchievements = (state, catalog) => catalog.achievements.filter(({ id, rule }) => {
  if (state.achievements[id]) return false;
  const { value, target } = ruleProgress(rule, state, catalog);
  return value >= target;
});

/** The first open lesson, starting with the path that was used last. */
export function nextLesson(state, catalog) {
  const done = state.completions.lesson;
  const latest = Object.entries(done).sort(([, a], [, b]) => (a < b ? 1 : -1))[0]?.[0].split('/')[0];
  const tracks = Object.keys(catalog.lessons).sort((a, b) => (b === latest) - (a === latest));
  for (const track of tracks) {
    const lesson = catalog.lessons[track].find(({ id }) => !done[id]);
    if (lesson) return { ...lesson, track };
  }
  return null;
}

/**
 * Turn anything that was read from storage or a file into a valid state.
 * Unknown keys and values of the wrong type are dropped.
 */
export function cleanState(input) {
  const state = emptyState();
  if (input === null || typeof input !== 'object') return state;

  const isDate = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
  const isCount = (value) => Number.isInteger(value) && value >= 0;
  const isKey = (key) => /^[a-z0-9][a-z0-9/-]*$/.test(key);
  const copy = (source, target, accepts) => {
    if (source === null || typeof source !== 'object') return;
    for (const [key, value] of Object.entries(source)) {
      if (isKey(key) && accepts(value)) target[key] = value;
    }
  };

  for (const kind of KINDS) copy(input.completions?.[kind], state.completions[kind], isDate);
  copy(input.bookmarks, state.bookmarks, isDate);
  copy(input.achievements, state.achievements, isDate);
  copy(input.activity, state.activity, isCount);
  copy(input.quizzes, state.quizzes, (quiz) => quiz !== null && typeof quiz === 'object'
    && isCount(quiz.best) && isCount(quiz.total) && isCount(quiz.attempts)
    && quiz.best <= quiz.total && isDate(quiz.last));
  return state;
}

/** Compare the chosen option numbers with the answers. */
export function gradeQuiz(quiz, chosen) {
  const correct = quiz.map((question, index) => question.answer === chosen[index]);
  return { correct, score: correct.filter(Boolean).length, total: quiz.length };
}
