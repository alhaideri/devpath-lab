import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { loadContent } from '../scripts/content.js';
import { catalog } from '../site/assets/js/catalog.js';
import { GoalTracker } from '../site/assets/js/shell/checks.js';
import { Shell } from '../site/assets/js/shell/shell.js';

const content = loadContent();
const textOf = ({ output }) => output.map(({ text }) => text).join('');

test('every lesson has all parts', () => {
  for (const lesson of content.lessons) {
    assert.ok(lesson.objectives.length >= 2, `${lesson.id}: objectives`);
    assert.ok(lesson.sections.length >= 3, `${lesson.id}: sections`);
    assert.ok(lesson.sections.some(({ code }) => code), `${lesson.id}: code`);
    assert.ok(lesson.mistakes.length >= 2, `${lesson.id}: mistakes`);
    assert.ok(lesson.exercise.solution.source, `${lesson.id}: exercise`);
    assert.ok(lesson.quiz.length >= 3, `${lesson.id}: quiz`);
    for (const { question, options, answers, why } of lesson.quiz) {
      assert.equal(answers.length, 1, `${lesson.id}: ${question}`);
      assert.equal(new Set(options).size, options.length, `${lesson.id}: ${question}`);
      assert.ok(why, `${lesson.id}: ${question}`);
    }
  }
});

test('correct answers are not always in the same place', () => {
  for (const track of content.tracks) {
    const answers = track.lessons.flatMap(({ quiz }) => quiz.flatMap(({ answers: right }) => right));
    for (const position of [0, 1, 2]) {
      const share = answers.filter((answer) => answer === position).length / answers.length;
      assert.ok(share > 0.1 && share < 0.65, `${track.slug}: ${Math.round(share * 100)}% at position ${position + 1}`);
    }
  }
});

test('every path covers all levels and has challenges and a project', () => {
  for (const { slug, lessons } of content.tracks) {
    assert.deepEqual([...new Set(lessons.map(({ level }) => level))], ['beginner', 'intermediate', 'advanced']);
    assert.ok(content.challenges.some(({ track }) => track === slug));
    assert.ok(content.projects.some(({ track }) => track === slug));
    assert.ok(content.cheatsheets[slug].length >= 20);
  }
});

test('the list for the progress calculation matches the pages', () => {
  assert.deepEqual(catalog.lessons, Object.fromEntries(content.tracks.map(({ slug, lessons }) => [
    slug, lessons.map(({ id, title, minutes }) => ({ id, title, minutes })),
  ])));
  for (const { track, requirements } of content.projects) assert.deepEqual(catalog.projects[track], requirements);
  assert.equal(Object.keys(catalog.projects).length, content.projects.length);
  assert.deepEqual(catalog.practice, {
    challenge: content.challenges.length, mission: content.missions.length, exercise: content.exercises.length,
  });
  assert.deepEqual(catalog.achievements.map(({ id, title, description }) => ({ id, title, description })), content.badges);
});

test('no lesson or challenge page is missing in the overviews', () => {
  assert.deepEqual(content.lessons.map(({ id }) => id).sort(), content.lessonPages);
  assert.deepEqual(content.challenges.map(({ id }) => id).sort(), content.challengePages);
});

test('every goal has a check', () => {
  for (const { id, goals, checks } of [...content.missions, ...content.challenges.filter(({ type }) => type !== 'slots')]) {
    assert.ok(goals.length > 0 && goals.length === checks.length, id);
  }
});

test('the playground has the code that a lesson shows', () => {
  for (const { id, track, sections } of content.lessons) {
    for (const { code } of sections) {
      if (!code?.example) continue;
      const example = content.examples[code.example];
      assert.equal(example?.[track].join('\n'), code.source, `${id}: ${code.title}`);
    }
  }
});

describe('terminal', () => {
  const goals = [...content.missions, ...content.challenges.filter(({ type }) => type === 'shell')];

  for (const { id, goals: labels, checks, solution } of goals) {
    test(`the solution of "${id}" reaches all goals`, () => {
      const lines = solution.source.split('\n');
      const shell = new Shell();
      const tracker = new GoalTracker(checks);
      let met = tracker.update(shell, '', { output: [] });
      assert.ok(met.includes(false), 'it is not solved at the start');
      for (const line of lines) met = tracker.update(shell, line, shell.run(line));
      assert.deepEqual(met.map((isMet, index) => (isMet ? 'met' : labels[index])), checks.map(() => 'met'));
    });
  }

  // These sessions use files or jobs that the simulator does not have.
  const illustrative = ['my notes.txt', 'long-backup.sh', 'kill -9 1337'];

  test('sessions in Linux lessons show what the simulator prints', () => {
    let compared = 0;
    for (const { id, sections } of content.lessons.filter(({ track }) => track === 'linux')) {
      // Examples in a lesson may build on each other.
      const shell = new Shell();
      for (const { code } of sections) {
        if (!code?.source.startsWith('$ ') || illustrative.some((text) => code.source.includes(text))) continue;
        shell.run('cd ~');
        for (const step of code.source.slice(2).split('\n$ ')) {
          const [line, ...expected] = step.split('\n');
          const actual = textOf(shell.run(line)).trimEnd();
          if (expected.length === 0) continue;
          assert.ok(actual.startsWith(expected.join('\n').trimEnd()), `${id}: ${line}\n${actual}`);
          compared += 1;
        }
      }
    }
    assert.ok(compared >= 25, `${compared} commands compared`);
  });

  test('scripts in Linux lessons run in the simulator', () => {
    const run = (source, args = '') => {
      const shell = new Shell();
      shell.fs.write('/home/learner/script.sh', `${source}\n`);
      return textOf(shell.run(`bash script.sh ${args}`));
    };
    const script = (id, title) => {
      const lesson = content.lessons.find((item) => item.id === `linux/${id}`);
      return title ? lesson.sections.find(({ code }) => code?.title === title).code.source : lesson.exercise.solution.source;
    };
    assert.equal(run(script('bash-basics', 'hello.sh')), 'Hello from Bash\n');
    assert.equal(run(script('bash-basics', 'greet.sh'), 'Ada'), 'Hello, Ada\nNumber of arguments: 1\n');
    assert.equal(run(script('bash-basics', 'check.sh'), 'logs/access.log'), 'logs/access.log has 12 lines\n');
    assert.equal(run(script('bash-basics', 'check.sh')), 'Usage: check.sh FILE\n');
    assert.equal(run(script('bash-basics'), 'shop'), 'Created shop\n');
    assert.match(run(script('bash-basics', 'backup-name.sh')), /^Project: my website\nArchive: my website\.tar\.gz\nFiles: 5\n$/);
    assert.match(run(script('bash-automation', 'Two loops')), /^logs\/access\.log: 12 lines\nlogs\/app\.log: \d+ lines\nTask: /);
    assert.equal(run(script('bash-automation', 'functions.sh')), '[INFO] The log has 12 lines\n');
    assert.match(run(script('bash-automation', 'backup.sh'), 'documents'), /^Saved backup-\d{4}-\d\d-\d\d\.tar\.gz\n$/);
    assert.match(run(script('bash-automation', 'backup.sh')), /Usage: backup\.sh DIRECTORY/);
    assert.equal(run(script('bash-automation')), 'Report saved\n');
  });
});
