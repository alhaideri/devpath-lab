import { catalog } from './catalog.js';
import { colorCode } from './code-colors.js';
import { gradeQuiz, nextLesson, trackProgress } from './lib/progress.js';
import {
  getState, onProgress, recordQuiz, setBookmarked, setCompleted, setPreference,
} from './store.js';
import { showToast } from './ui.js';

/* Runs on every page: theme, code colours, copy buttons, progress marks, bookmarks and quizzes. */

const root = document.body.dataset.root;

/* Theme */

document.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
  const html = document.documentElement;
  const isDark = html.dataset.theme
    ? html.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  html.dataset.theme = isDark ? 'light' : 'dark';
  setPreference('theme', html.dataset.theme);
  document.dispatchEvent(new Event('themechange'));
});

/* Code colours */

colorCode();

/* Copy buttons */

async function copy(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied to the clipboard.');
  } catch {
    showToast('Your browser did not allow copying. Select the text and copy it by hand.');
  }
  button.focus();
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-copy], [data-copy-text]');
  if (!button) return;
  if (button.matches('[data-copy-text]')) {
    copy(button.closest('[data-entry]').querySelector('code').textContent, button);
    return;
  }
  const code = button.closest('.code').querySelector('pre code').textContent;
  // In a terminal session, copy the commands without their output.
  const commands = code.split('\n').filter((line) => line.startsWith('$ ')).map((line) => line.slice(2));
  copy(commands.length ? commands.join('\n') : code, button);
});

/* Progress marks */

const splitItem = (value) => {
  const index = value.indexOf(':');
  return [value.slice(0, index), value.slice(index + 1)];
};

function setMeter(meter, value) {
  const bar = meter.querySelector('progress');
  bar.value = value;
  meter.querySelector('span').textContent = `${value} of ${bar.max}`;
  meter.hidden = false;
}

function setStateText(item, isDone) {
  // A closed mission shows only its summary.
  const element = item.matches('.mission') ? item.querySelector('summary small') : item;
  let label = element.querySelector(':scope > .state-text');
  if (isDone && !label) {
    label = document.createElement('span');
    label.className = element.matches('.stop, .row, .lab-item, small') ? 'state-text' : 'state-text visually-hidden';
    label.textContent = element.matches('.stop, .nav-stops li, .map-stop') ? 'Completed' : 'Solved';
    element.append(label);
  } else if (!isDone) {
    label?.remove();
  }
}

function showProgress() {
  const state = getState();
  const next = nextLesson(state, catalog);
  const hasStarted = Object.keys(state.completions.lesson).length > 0;

  for (const element of document.querySelectorAll('[data-item]')) {
    const [kind, id] = splitItem(element.dataset.item);
    const isDone = Boolean(state.completions[kind][id]);
    element.classList.toggle('is-done', isDone);
    element.classList.toggle('is-next', hasStarted && kind === 'lesson' && next?.id === id);
    setStateText(element, isDone);
  }
  for (const element of document.querySelectorAll('[data-track-count]')) {
    const { done, total } = trackProgress(state, catalog, element.dataset.trackCount);
    element.textContent = done > 0 ? `${done}/${total}` : '';
  }
  for (const meter of document.querySelectorAll('[data-track-meter]')) {
    setMeter(meter, trackProgress(state, catalog, meter.dataset.trackMeter).done);
  }
  for (const meter of document.querySelectorAll('[data-project-meter]')) {
    const items = catalog.projects[meter.dataset.projectMeter];
    setMeter(meter, items.filter((id) => state.completions.project[id]).length);
  }
  for (const button of document.querySelectorAll('[data-complete]')) {
    const [kind, id] = splitItem(button.dataset.complete);
    const isDone = Boolean(state.completions[kind][id]);
    button.setAttribute('aria-pressed', isDone);
    button.querySelector('span').textContent = isDone ? button.dataset.on : button.dataset.off;
  }
  for (const button of document.querySelectorAll('.bookmark')) {
    const isSaved = Boolean(state.bookmarks[button.dataset.bookmark]);
    button.setAttribute('aria-pressed', isSaved);
    button.querySelector('span').textContent = isSaved ? 'Bookmarked' : 'Bookmark';
  }
  for (const box of document.querySelectorAll('[data-requirement]')) {
    box.checked = Boolean(state.completions.project[box.dataset.requirement]);
  }
  for (const link of document.querySelectorAll('[data-continue]')) {
    if (!hasStarted) continue;
    link.href = next ? `${root}learn/${next.id}/` : `${root}projects/`;
    link.textContent = next ? 'Continue learning' : 'Choose a final project';
  }
}

document.addEventListener('click', (event) => {
  const complete = event.target.closest('[data-complete]');
  if (complete) {
    setCompleted(...splitItem(complete.dataset.complete), complete.getAttribute('aria-pressed') !== 'true');
  }
  const bookmark = event.target.closest('[data-bookmark]');
  if (bookmark) {
    setBookmarked(bookmark.dataset.bookmark, !getState().bookmarks[bookmark.dataset.bookmark]);
  }
});

document.addEventListener('change', (event) => {
  const { requirement } = event.target.dataset;
  if (requirement) setCompleted('project', requirement, event.target.checked);
});

let warned = false;
onProgress(({ earned, storageWorks }) => {
  showProgress();
  for (const badge of earned) showToast(badge.description, `Badge earned: ${badge.title}`);
  if (!storageWorks && !warned) {
    warned = true;
    showToast('Your browser does not allow this site to save data, so your progress is lost when you close the page.');
  }
});
showProgress();

/* Quiz */

for (const form of document.querySelectorAll('[data-quiz]')) {
  const result = form.querySelector('.quiz-result');
  const button = form.querySelector('button');
  const questions = [...form.querySelectorAll('[data-question]')];
  const answers = questions.map((question) => Number(question.querySelector('[data-correct]').value));

  const clear = () => {
    for (const label of form.querySelectorAll('label')) label.classList.remove('is-right', 'is-wrong');
    for (const why of form.querySelectorAll('.quiz-why')) why.hidden = true;
    for (const input of form.querySelectorAll('input')) input.disabled = false;
    result.textContent = '';
    result.className = 'quiz-result';
    button.textContent = 'Check answers';
    form.classList.remove('is-checked');
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (form.classList.contains('is-checked')) {
      form.reset();
      clear();
      questions[0].querySelector('input').focus();
      return;
    }

    const chosen = questions.map((question) => {
      const input = question.querySelector('input:checked');
      return input ? Number(input.value) : null;
    });
    const open = chosen.indexOf(null);
    if (open !== -1) {
      result.textContent = `Answer question ${open + 1} first.`;
      result.className = 'quiz-result is-bad';
      questions[open].querySelector('input').focus();
      return;
    }

    const { score, total } = gradeQuiz(answers, chosen);
    questions.forEach((question, index) => {
      const labels = question.querySelectorAll('label');
      if (chosen[index] !== answers[index]) labels[chosen[index]].classList.add('is-wrong');
      labels[answers[index]].classList.add('is-right');
      question.querySelector('.quiz-why').hidden = false;
      for (const input of question.querySelectorAll('input')) input.disabled = true;
    });
    result.textContent = score === total
      ? `All ${total} answers are correct.`
      : `${score} of ${total} answers are correct. Read the explanations and try again.`;
    result.className = `quiz-result ${score === total ? 'is-good' : ''}`;
    button.textContent = 'Try again';
    form.classList.add('is-checked');
    recordQuiz(form.dataset.quiz, score, total);
  });
}

/* Table of contents: mark the section that is being read */

const tocLinks = [...document.querySelectorAll('nav.toc a')];
if (tocLinks.length) {
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      for (const link of tocLinks) {
        if (link.hash === `#${target.id}`) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    }
  }, { rootMargin: '-90px 0px -65% 0px' });
  for (const link of tocLinks) observer.observe(document.getElementById(link.hash.slice(1)));
}

