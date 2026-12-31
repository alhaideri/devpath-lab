import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { loadContent } from '../scripts/content.js';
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
    for (const { question, options, answer, why } of lesson.quiz) {
      assert.ok(Number.isInteger(answer) && answer in options, `${lesson.id}: ${question}`);
      assert.equal(new Set(options).size, options.length, `${lesson.id}: ${question}`);
      assert.ok(why, `${lesson.id}: ${question}`);
    }
  }
});

test('correct answers are not always in the same place', () => {
  for (const track of content.tracks) {
    const answers = track.lessons.flatMap(({ quiz }) => quiz.map(({ answer }) => answer));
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

test('exercises link to existing lessons', () => {
  const ids = new Set(content.lessons.map(({ id }) => id));
  for (const { id, lesson } of content.exercises) assert.ok(ids.has(lesson), id);
});

describe('terminal', () => {
  const goals = [...content.missions, ...content.challenges.filter(({ type }) => type === 'shell')];

  for (const { id, checks, solution } of goals) {
    test(`the solution of "${id}" reaches all goals`, () => {
      const lines = solution.shell?.split('\n') ?? solution;
      const shell = new Shell();
      const tracker = new GoalTracker(checks);
      let met = tracker.update(shell, '', { output: [] });
      assert.ok(met.includes(false), 'it is not solved at the start');
      for (const line of lines) met = tracker.update(shell, line, shell.run(line));
      assert.deepEqual(met.map((isMet, index) => (isMet ? 'met' : checks[index].label)), checks.map(() => 'met'));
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
