import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { commands } from '../site/assets/js/shell/commands.js';
import { Shell } from '../site/assets/js/shell/shell.js';

/** Run lines in a new shell and return the output of the last one. */
function sh(...lines) {
  const shell = new Shell();
  let result;
  for (const line of lines) result = shell.run(line);
  return result.output.map(({ text }) => text).join('');
}

const cases = (table) => {
  for (const [lines, expected] of table) {
    const list = [lines].flat();
    test(list.join(' ; '), () => assert.equal(sh(...list), expected));
  }
};

describe('quoting and expansion', () => cases([
  ['echo a   b "c   d"', 'a b c   d\n'],
  ["echo '$HOME' \"$HOME\"", '$HOME /home/learner\n'],
  ['echo \\$HOME "\\$x" a\\ b', '$HOME $x a b\n'],
  ['echo ~ ~/x "~"', '/home/learner /home/learner/x ~\n'],
  [['name=Ada', 'echo ${name} ${#name} ${none:-visitor}'], 'Ada 3 visitor\n'],
  [['f=photo.tar.gz', 'echo ${f%.gz} ${f%%.*} ${f#*.} ${f##*.}'], 'photo.tar photo tar.gz gz\n'],
  ['echo {a,b}{1..3}', 'a1 a2 a3 b1 b2 b3\n'],
  ['echo $((2 + 3 * 4)) $(( (2+3)*4 % 7 )) $((2 ** 3))', '14 6 8\n'],
  [['x=5', 'echo $((x > 3 && x < 9))'], '1\n'],
  ['echo "$(echo "nested $(echo deep)")"', 'nested deep\n'],
  [['x="a b"', 'for i in $x; do echo $i; done'], 'a\nb\n'],
  [['x="a b"', 'for i in "$x"; do echo $i; done'], 'a b\n'],
  ['echo logs/*.log', 'logs/access.log logs/app.log\n'],
  ['echo *.nothing [', '*.nothing [\n'],
  ['echo a # comment', 'a\n'],
  ['X=1 echo ok; echo "[$X]"', 'ok\n[]\n'],
]));

describe('control flow', () => cases([
  ['true && echo yes || echo no', 'yes\n'],
  ['false && echo yes || echo no', 'no\n'],
  ['if [ 3 -gt 2 ]; then echo big; elif true; then echo x; else echo small; fi', 'big\n'],
  ['i=0; while [ $i -lt 3 ]; do i=$((i+1)); [ $i -eq 2 ] && continue; echo $i; done', '1\n3\n'],
  ['for i in 1 2 3; do if [ $i = 2 ]; then break; fi; echo $i; done', '1\n'],
  ['until true; do echo never; done; echo end', 'end\n'],
  ['f() { local v=in; echo "$1 $# $v"; return 3; }; v=out; f a b; echo "$? $v"', 'a 2 in\n3 out\n'],
  ['(cd /tmp; x=1; pwd); pwd; echo "[$x]"', '/tmp\n/home/learner\n[]\n'],
  ['! false; echo $?', '0\n'],
  ['[[ -f documents/notes.txt && -d logs ]] && echo both', 'both\n'],
  ['printf "a b\\nc d\\n" | while read -r x y; do echo "$y-$x"; done', 'b-a\nd-c\n'],
]));

describe('scripts', () => {
  const write = (...lines) => `printf '%s\\n' ${lines.map((line) => `'${line.replaceAll("'", "'\\''")}'`).join(' ')} > s.sh`;
  cases([
    [[write('echo "$0 $1 $#"', 'shift', 'echo $1'), 'bash s.sh a b'], 's.sh a 2\nb\n'],
    [[write('echo x'), './s.sh'], 'bash: ./s.sh: Permission denied\n'],
    [[write('set -e', 'echo one', 'false', 'echo two'), 'bash s.sh; echo $?'], 'one\n1\n'],
    [[write('set -e', 'if false; then echo x; fi', 'false || echo saved', 'echo end'), 'bash s.sh'], 'saved\nend\n'],
    [[write('set -u', 'echo $missing', 'echo two'), 'bash s.sh; echo $?'], 's.sh: missing: unbound variable\n1\n'],
    [[write("trap 'echo cleanup' EXIT", 'echo work', 'exit 4'), 'bash s.sh; echo $?'], 'work\ncleanup\n4\n'],
    [[write('false | true', 'echo $?', 'set -o pipefail', 'false | true', 'echo $?'), 'bash s.sh'], '0\n1\n'],
    [[write('x=changed'), 'x=start; bash s.sh; echo $x; source s.sh; echo $x'], 'start\nchanged\n'],
    [['X=1; export Y=2', 'bash -c \'echo "[$X][$Y]"\''], '[][2]\n'],
    [[write('for f in "$@"; do echo "<$f>"; done'), 'bash s.sh "a b" c'], '<a b>\n<c>\n'],
  ]);
});

describe('redirection', () => cases([
  [['echo one > f', 'echo two >> f', 'cat < f'], 'one\ntwo\n'],
  [['cat none 2> e', 'cat e'], 'cat: none: No such file or directory\n'],
  ['cat none 2>&1 | wc -l', '1\n'],
  [['ls none logs > all 2>&1', 'wc -l < all'], '4\n'],
  ['cat none 2> /dev/null', ''],
  ['echo x > /etc/passwd', 'bash: /etc/passwd: Permission denied\n'],
]));

describe('commands', () => cases([
  [['mkdir a', 'mkdir a'], "mkdir: cannot create directory 'a': File exists\n"],
  ['mkdir a/b/c', "mkdir: cannot create directory 'a/b/c': No such file or directory\n"],
  ['rm logs', "rm: cannot remove 'logs': Is a directory\n"],
  ['rmdir logs', "rmdir: failed to remove 'logs': Directory not empty\n"],
  ['rm -rf / ; ls /home', "rm: cannot remove '/': The simulator protects this directory. On a real system it would be gone now\nlearner\n"],
  ['cp logs backup', "cp: -r not specified; omitting directory 'logs'\n"],
  [['cp -r logs copy', 'echo x > copy/app.log', 'wc -l < logs/app.log', 'cat copy/app.log'], 'x\n'],
  ['mv logs logs/inside', "mv: cannot move a directory, 'logs', into itself\n"],
  ['ls documents logs', 'documents:\nnotes.txt  todo.txt\n\nlogs:\naccess.log  app.log\n'],
  ['ls | head -n 2', 'documents\nlogs\n'],
  ['cd nowhere', 'cd: nowhere: No such file or directory\n'],
  ['nonsense', 'nonsense: command not found\n'],
  ['printf "b\\na\\nb\\n" | sort -u', 'a\nb\n'],
  ['printf "x,10\\ny,9\\n" | sort -t , -k 2 -n', 'y,9\nx,10\n'],
  ["printf 'a:b:c\\n' | cut -d : -f 2-", 'b:c\n'],
  ["echo 'cat hat' | grep -oE '[ch]at' | tail -n 1", 'hat\n'],
  ["printf 'one\\ntwo\\nthree\\n' | sed -n '2,3p' | sed 's/t\\(.\\)/\\1T/'", 'wTo\nhTree\n'],
  ["printf 'a b\\nc d\\n' | awk '{ print $2, NR }'", 'b 1\nd 2\n'],
  ["printf '%-5s|%03d|%.2f\\n' ab 7 3.14159", 'ab   |007|3.14\n'],
  ['find documents -name "t*" -exec cat {} \\; | wc -l', '3\n'],
  [['tar -czf d.tar.gz documents', 'rm -r documents', 'tar -xzf d.tar.gz', 'ls documents'], 'notes.txt  todo.txt\n'],
  [['chmod 640 old-draft.md', 'ls -l old-draft.md | cut -c 1-10'], '-rw-r-----\n'],
  [['chmod u=rwx,go= old-draft.md', 'ls -l old-draft.md | cut -c 1-10'], '-rwx------\n'],
  [['sudo chown root old-draft.md', 'chmod 600 old-draft.md'], "chmod: changing permissions of 'old-draft.md': Operation not permitted\n"],
  ['kill 612', 'bash: kill: (612) - Operation not permitted\n'],
  [['sudo systemctl stop nginx', 'ss -tln | grep -c :80'], '0\n'],
  ['curl -I https://old.example.com', 'curl: (6) Could not resolve host: old.example.com\n'],
  ['echo a b | xargs -n1 echo 2> /dev/null; echo a b | xargs echo x', 'x a b\n'],
  ['basename /a/b.txt .txt; dirname /a/b.txt', 'b\n/a\n'],
]));

describe('safety', () => {
  test('endless loops and recursion stop', () => {
    assert.match(sh('while true; do :; done'), /did not come to an end/);
    assert.match(sh('f() { f; }; f'), /too many nested calls/);
    assert.match(sh('while true; do echo spam; done | cat'), /Stopped/);
    assert.equal(sh('while true; do :; done', 'echo fine'), 'fine\n', 'the shell works afterwards');
    assert.equal(sh('f() { f; }; f', 'echo $(echo fine)'), 'fine\n');
  });

  test('unusual names do not reach JavaScript objects', () => {
    assert.equal(sh('constructor'), 'constructor: command not found\n');
    assert.equal(sh('man __proto__'), 'man: no manual entry for __proto__\n');
    assert.equal(sh('echo "[$constructor][$toString]"'), '[][]\n');
    assert.equal(sh('touch __proto__ constructor; ls | grep -c "o"'), '5\n');
  });

  test('an unfinished command waits for more input', () => {
    const shell = new Shell();
    for (const line of ['echo "a', 'for i in 1 2; do', 'if true; then echo x', 'echo a |', 'f() {']) {
      assert.equal(shell.run(line).incomplete, true, line);
    }
    assert.equal(shell.run('echo )').incomplete, undefined);
  });

  test('strange input never throws', () => {
    const shell = new Shell();
    const pieces = ['$', '"', "'", '`', '(', ')', '{', '}', '|', '&&', ';', '<', '>', 'if', 'do', 'done', '$((', '))', '\\', 'x', ' ', '*', '[', '${', '!', '=', '#', '\n', '-', '1'];
    let seed = 7;
    const next = (limit) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    for (let round = 0; round < 3000; round += 1) {
      const line = Array.from({ length: next(9) + 1 }, () => pieces[next(pieces.length)]).join('');
      assert.doesNotThrow(() => shell.run(line), line);
    }
  });

  test('every command has a manual page and survives strange arguments', () => {
    for (const [name, { usage, about }] of Object.entries(commands)) {
      assert.ok(usage && about, name);
      for (const args of ['', '-', '--', '--zzz', '-Z', 'none', '. . .', '"" ""', '/', '-n', '-n x', '1 2 3']) {
        assert.doesNotThrow(() => new Shell().run(`${name} ${args}`), `${name} ${args}`);
      }
    }
  });
});

test('Tab completes commands and paths', () => {
  const shell = new Shell();
  assert.deepEqual(shell.complete('whoa').matches, ['whoami ']);
  assert.deepEqual(shell.complete('cat doc').matches, ['documents/']);
  assert.deepEqual(shell.complete('cat documents/n').matches, ['documents/notes.txt ']);
  assert.deepEqual(shell.complete('ls ~/lo').matches, ['~/logs/']);
  assert.deepEqual(shell.complete('ls | who').matches, ['whoami ']);
  assert.deepEqual(shell.complete('cat nowhere/').matches, []);
});

test('nano hands the file to the page and saves the result', () => {
  let edited;
  const shell = new Shell({ onEdit: (...args) => { edited = args; } });
  shell.run('nano new.txt');
  assert.deepEqual(edited.slice(0, 2), ['new.txt', '']);
  edited[2]('hello');
  assert.equal(shell.run('cat new.txt').output[0].text, 'hello\n');
});
