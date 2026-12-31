/*
 * Reads the lessons, exercises and other content back from the HTML pages, so that tests and tools
 * can work with it. The pages are the only place where this content is written down.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, pageNames } from './build.js';
import { parseHtml } from './html.js';

const page = (path) => parseHtml(readFileSync(join(ROOT, 'site', path, 'index.html'), 'utf8')).first('main');
const data = (name) => JSON.parse(readFileSync(join(ROOT, 'data', `${name}.json`), 'utf8'));
const folders = (path) => pageNames().filter((name) => name.startsWith(path) && name !== `${path}index.html`)
  .map((name) => name.slice(path.length).replace('/index.html', ''));

/** A code example: its language, title, text and, for PHP, the output below it. */
function readCode(figure) {
  const code = figure.first('pre').first('code');
  return {
    lang: code.attributes.class?.replace('language-', '') ?? 'text',
    title: figure.first('.code-title').line,
    source: code.text,
    output: figure.first('.code-output')?.first('samp').text,
    example: figure.all('a').map(({ attributes }) => attributes.href.split('?load=')[1])[0],
  };
}

const readQuestion = (question) => ({
  question: question.first('legend').line,
  options: question.all('label').map(({ line }) => line),
  answers: question.all('input').flatMap((input, index) => (input.has('data-correct') ? [index] : [])),
  why: question.first('.quiz-why').line,
});

/** The lists of options in a PHP exercise, and the code with {{0}}, {{1}} in their place. */
export function readSlots(form) {
  const selects = form.all('select');
  let code = '';
  for (const child of form.first('code').children) code += typeof child === 'string' ? child : `{{${selects.indexOf(child)}}}`;
  return { code, slots: selects.map((select) => select.all('option').map(({ text }) => text)) };
}

const readGoals = (element) => element.all('[data-check]').map(({ line }) => line);

function readLesson(id) {
  const main = page(`learn/${id}`);
  const article = main.first('article');
  const parts = article.children.filter(({ tag }) => tag === 'section');
  const named = (name) => parts.find(({ attributes }) => attributes['aria-labelledby'] === name);
  const exercise = named('exercise');
  return {
    id,
    track: id.split('/')[0],
    title: main.first('h1').line,
    level: main.first('.field-meta').first('span').line.toLowerCase(),
    minutes: Number.parseInt(main.first('.field-meta').all('span')[1].line, 10),
    objectives: named('objectives').all('li').map(({ line }) => line),
    sections: parts.slice(1, parts.indexOf(named('mistakes'))).map((section) => ({
      title: section.first('h2').line,
      code: section.first('figure') && readCode(section.first('figure')),
    })),
    mistakes: named('mistakes').all('.mistake').map((mistake) => mistake.all('figure').map(readCode)),
    exercise: { title: exercise.first('h2').line, solution: readCode(exercise.first('figure')) },
    quiz: named('quiz').all('fieldset').map(readQuestion),
  };
}

function readChallenge(id) {
  const main = page(`challenges/${id}`);
  const solution = main.all('details').at(-1).all('figure').map(readCode)[0];
  const form = main.first('.slots');
  return {
    title: main.first('h1').line,
    track: main.first('.sign').attributes.class.replace('sign line-', ''),
    goals: readGoals(main),
    solution,
    ...(form && readSlots(form)),
    ...data(`challenges/${id}`),
  };
}

/** All learning material, in the order of the pages that list it. */
export function loadContent() {
  const tracks = page('learn').all('.path').map((item) => {
    const slug = item.first('a').attributes.href.split('/').at(-2);
    const lessons = page(`learn/${slug}`).all('[data-item]')
      .map(({ attributes }) => readLesson(attributes['data-item'].replace('lesson:', '')));
    return { slug, name: item.first('h2').line, lessons };
  });
  const missions = data('missions');
  const exercises = data('php-lab');

  return {
    tracks,
    lessons: tracks.flatMap(({ lessons }) => lessons),
    lessonPages: folders('learn/').filter((id) => id.includes('/')),
    challenges: page('challenges').all('[data-item]')
      .map(({ attributes }) => readChallenge(attributes['data-item'].replace('challenge:', ''))),
    challengePages: folders('challenges/'),
    missions: page('terminal').all('.mission').map((mission) => ({
      id: mission.attributes['data-mission'],
      title: mission.first('summary').first('span').line,
      goals: readGoals(mission),
      checks: missions[mission.attributes['data-mission']],
      solution: readCode(mission.first('figure')),
    })),
    exercises: page('php-lab').all('.lab-item').map((item) => ({
      id: item.attributes.id,
      ...readSlots(item.first('form')),
      ...exercises[item.attributes.id],
    })),
    projects: folders('projects/').map((track) => ({
      track,
      requirements: page(`projects/${track}`).all('[data-requirement]').map(({ attributes }) => attributes['data-requirement']),
    })),
    badges: page('dashboard').all('.badge').map((badge) => ({
      id: badge.attributes['data-badge'],
      title: badge.first('h3').line,
      description: badge.first('p').line,
    })),
    cheatsheets: Object.fromEntries(page('cheatsheets').all('[data-sheet]')
      .map((sheet) => [sheet.attributes['data-sheet'], sheet.all('[data-entry]').map((entry) => entry.first('code').text)])),
    examples: data('playground'),
  };
}
