import { FileError, HOME, USER, cloneNode, createDir, createFile, globToRegExp, modeString } from './vfs.js';
import { CommandError, Exit, LoopControl } from './shell.js';

/*
 * The commands of the simulator. Each has a usage line, a short description, its most useful options
 * for "man", and a function run(args, io, shell) that returns an exit code (0 when it returns nothing).
 */

/* Helpers */

/** Split arguments into options and operands. Letters in withValue take the next argument. */
function parseArguments(args, { flags = '', withValue = '', long = {} }) {
  const options = {};
  const operands = [];
  for (let i = 0; i < args.length; i += 1) {
    const argument = args[i];
    if (argument === '--') {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (argument.startsWith('--')) {
      const name = long[argument.slice(2)];
      if (!name) throw new CommandError(`unrecognized option '${argument}'`, 2);
      options[name] = true;
    } else if (/^-./.test(argument)) {
      for (let j = 1; j < argument.length; j += 1) {
        const letter = argument[j];
        if (withValue.includes(letter)) {
          const value = argument.slice(j + 1) || args[i += 1];
          if (value === undefined) throw new CommandError(`option requires an argument -- '${letter}'`, 2);
          options[letter] = value;
          break;
        }
        if (!flags.includes(letter)) throw new CommandError(`invalid option -- '${letter}'`, 2);
        options[letter] = true;
      }
    } else {
      operands.push(argument);
    }
  }
  return { options, operands };
}

const readAll = (input) => {
  const text = input.text.slice(input.position);
  input.position = input.text.length;
  return text;
};

const toLines = (text) => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

const fromLines = (lines) => (lines.length ? `${lines.join('\n')}\n` : '');

/** Read files, or standard input without names. Reports missing files and goes on. */
function readInputs(command, names, io, sh) {
  const inputs = [];
  let code = 0;
  for (const name of names.length ? names : ['-']) {
    if (name === '-') {
      inputs.push({ name: '', text: readAll(io.in) });
      continue;
    }
    try {
      inputs.push({ name, text: sh.fs.read(sh.fs.resolve(name, sh.cwd)) });
    } catch (error) {
      if (!(error instanceof FileError)) throw error;
      io.err(`${command}: ${name}: ${error.message}\n`);
      code = 1;
    }
  }
  return { inputs, code };
}

/** A command that turns lines into other lines. */
const lineFilter = (command, transform, spec) => (args, io, sh) => {
  const { options, operands } = parseArguments(args, spec);
  const { inputs, code } = readInputs(command, operands, io, sh);
  io.out(fromLines(transform(inputs.flatMap(({ text }) => toLines(text)), options)));
  return code;
};

/** Convert a basic or extended regular expression to JavaScript. */
function toRegExp(pattern, { extended = false, flags = '' } = {}) {
  let source = pattern
    .replaceAll('[[:digit:]]', '[0-9]').replaceAll('[[:space:]]', '\\s')
    .replaceAll('[[:alpha:]]', '[A-Za-z]').replaceAll('[[:upper:]]', '[A-Z]').replaceAll('[[:lower:]]', '[a-z]');
  if (!extended) {
    source = source.replace(/\\?[+?|(){}]/g, (match) => (match.startsWith('\\') ? match.slice(1) : `\\${match}`)).replace(/^\*/, '\\*');
  }
  try {
    return new RegExp(source, flags);
  } catch {
    throw new CommandError('Invalid regular expression', 2);
  }
}

const pad = (value) => String(value).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDate(date, format) {
  const values = {
    Y: date.getFullYear(), m: pad(date.getMonth() + 1), d: pad(date.getDate()), H: pad(date.getHours()),
    M: pad(date.getMinutes()), S: pad(date.getSeconds()), a: DAYS[date.getDay()], b: MONTHS[date.getMonth()],
    e: String(date.getDate()).padStart(2), s: Math.floor(date / 1000), y: pad(date.getFullYear() % 100), n: '\n', '%': '%',
  };
  return format.replace(/%F/g, '%Y-%m-%d').replace(/%T/g, '%H:%M:%S').replace(/%([a-zA-Z%])/g, (match, letter) => values[letter] ?? match);
}

const fileSize = (node) => (node.type === 'dir' ? 4096 : new TextEncoder().encode(node.content).length);

function humanSize(bytes) {
  if (bytes < 1024) return String(bytes);
  const units = ['K', 'M', 'G'];
  let size = bytes;
  let unit = -1;
  while (size >= 1024 && unit < 2) {
    size /= 1024;
    unit += 1;
  }
  return `${size < 10 ? size.toFixed(1) : Math.round(size)}${units[unit]}`;
}

function longLines(entries, human) {
  const rows = entries.map(({ name, node }) => ({
    mode: modeString(node), owner: node.owner, name, size: human ? humanSize(fileSize(node)) : String(fileSize(node)),
    links: String(node.type === 'dir' ? 2 + [...node.children.values()].filter(({ type }) => type === 'dir').length : 1),
    date: formatDate(node.mtime, '%b %e %H:%M'),
  }));
  const width = (key) => Math.max(...rows.map((row) => row[key].length));
  return rows.map((row) => `${row.mode} ${row.links.padStart(width('links'))} ${row.owner.padEnd(width('owner'))} ${row.owner.padEnd(width('owner'))} ${row.size.padStart(width('size'))} ${row.date} ${row.name}`);
}

const resolve = (sh, name) => sh.fs.resolve(name, sh.cwd);
const baseName = (path) => path.replace(/\/+$/, '').split('/').at(-1) || '/';

/** Where cp and mv put a file: inside the target if it is a directory. */
function destination(sh, source, target) {
  const path = resolve(sh, target);
  return sh.fs.get(path)?.type === 'dir' ? sh.fs.resolve(baseName(source), path) : path;
}

function transfer(command, args, io, sh, apply) {
  const { options, operands } = parseArguments(args, { flags: 'rRafivn', long: { recursive: 'r' } });
  if (operands.length < 2) throw new CommandError(operands.length ? `missing destination file operand after '${operands[0]}'` : 'missing file operand');
  const target = operands.pop();
  if (operands.length > 1 && sh.fs.get(resolve(sh, target))?.type !== 'dir') throw new CommandError(`target '${target}' is not a directory`);
  let code = 0;
  for (const source of operands) {
    const from = resolve(sh, source);
    const node = sh.fs.get(from);
    const to = destination(sh, source, target);
    let problem = null;
    if (!node) problem = `cannot stat '${source}': No such file or directory`;
    else if (from === to) problem = `'${source}' and '${target}' are the same file`;
    else if (node.type === 'dir' && to.startsWith(`${from}/`)) problem = `cannot ${command === 'mv' ? 'move' : 'copy'} a directory, '${source}', into itself`;
    else if (command === 'cp' && node.type === 'dir' && !(options.r || options.R || options.a)) problem = `-r not specified; omitting directory '${source}'`;
    if (problem) {
      io.err(`${command}: ${problem}\n`);
      code = 1;
      continue;
    }
    if (options.n && sh.fs.get(to)) continue;
    apply(node, from, to);
    if (options.v) io.out(`'${source}' -> '${target}'\n`);
  }
  return code;
}

function parseMode(text, node) {
  if (/^[0-7]{3,4}$/.test(text)) return Number.parseInt(text, 8);
  let { mode } = node;
  for (const clause of text.split(',')) {
    const match = /^([ugoa]*)([-+=])([rwxX]*)$/.exec(clause);
    if (!match) throw new CommandError(`invalid mode: '${text}'`);
    const [, who, operator, permissions] = match;
    let bits = 0;
    for (const letter of permissions) {
      if (letter === 'X' && node.type !== 'dir' && !(node.mode & 0o111)) continue;
      bits |= { r: 4, w: 2, x: 1, X: 1 }[letter];
    }
    for (const group of who === '' || who.includes('a') ? 'ugo' : who) {
      const shift = { u: 6, g: 3, o: 0 }[group];
      if (operator === '=') mode &= ~(7 << shift);
      if (operator === '-') mode &= ~(bits << shift);
      else mode |= bits << shift;
    }
  }
  return mode;
}

function test(args, sh) {
  if (args[0] === '!') return !test(args.slice(1), sh);
  for (const [word, combine] of [['-o', (a, b) => a || b], ['||', (a, b) => a || b], ['-a', (a, b) => a && b], ['&&', (a, b) => a && b]]) {
    const index = args.indexOf(word, 1);
    if (index > 0 && args.length > 3) return combine(test(args.slice(0, index), sh), test(args.slice(index + 1), sh));
  }
  if (args.length === 0) return false;
  if (args.length === 1) return args[0] !== '';
  if (args.length === 2) {
    const [operator, value] = args;
    if (operator === '-z') return value === '';
    if (operator === '-n') return value !== '';
    const node = sh.fs.get(resolve(sh, value));
    switch (operator) {
      case '-e': return node !== null;
      case '-f': return node?.type === 'file';
      case '-d': return node?.type === 'dir';
      case '-s': return node !== null && fileSize(node) > 0;
      case '-r': return node !== null && sh.fs.can(node, 'r');
      case '-w': return node !== null && sh.fs.can(node, 'w');
      case '-x': return node !== null && sh.fs.can(node, 'x');
      default: throw new CommandError(`${operator}: unary operator expected`, 2);
    }
  }
  const [left, operator, right] = args;
  if (args.length > 3) throw new CommandError('too many arguments', 2);
  if (operator === '=' || operator === '==') return left === right;
  if (operator === '!=') return left !== right;
  const compare = { '-eq': (a, b) => a === b, '-ne': (a, b) => a !== b, '-lt': (a, b) => a < b, '-le': (a, b) => a <= b, '-gt': (a, b) => a > b, '-ge': (a, b) => a >= b }[operator];
  if (!compare) throw new CommandError(`${operator}: binary operator expected`, 2);
  for (const value of [left, right]) {
    if (!/^\s*[-+]?\d+\s*$/.test(value)) throw new CommandError(`${value}: integer expression expected`, 2);
  }
  return compare(Number(left), Number(right));
}

function hostOf(sh, address) {
  const name = address.replace(/^https?:\/\//, '').split(/[/:]/)[0];
  const known = Object.hasOwn(sh.hosts, name) ? sh.hosts[name] : Object.values(sh.hosts).find((host) => host.address === name);
  return { name, host: known ?? null };
}

const escapes = (text) => text.replace(/\\([ntr\\])/g, (_, letter) => ({ n: '\n', t: '\t', r: '\r', '\\': '\\' }[letter]));

const processLine = ({ user, pid, cpu, mem, command }) => `${user.padEnd(9)} ${String(pid).padStart(4)} ${cpu.padStart(4)} ${mem.padStart(4)}  ${command}`;
const PROCESS_HEADER = 'USER       PID %CPU %MEM  COMMAND';

function runSed(script, lines, { n: silent, extended }) {
  const steps = script.split(/;(?=\s*(?:\d|\$|\/|s|p|d))/).map((source) => {
    const match = /^\s*(?:(\d+|\$)(?:,(\d+|\$))?|\/((?:\\.|[^/])*)\/)?\s*(?:([dp])|s(.)((?:\\.|(?!\5).)*)\5((?:\\.|(?!\5).)*)\5([gip]*))\s*$/s.exec(source);
    if (!match) throw new CommandError(`-e expression #1: unknown command: '${source.trim()}'`);
    const [, from, to, address, command, , search, replacement, flags = ''] = match;
    return {
      from, to, command: command ?? 's', print: flags.includes('p'),
      address: address === undefined ? null : toRegExp(address, { extended }),
      search: search === undefined ? null : toRegExp(search, { extended, flags: flags.replace('p', '') }),
      replacement: replacement?.replace(/\$/g, '$$$$').replace(/\\(\d)/g, '$$$1').replace(/(?<!\\)&/g, '$$&').replace(/\\([/&])/g, '$1').replace(/\\n/g, '\n'),
    };
  });
  const lineNumber = (value) => (value === '$' ? lines.length : Number(value));

  return lines.flatMap((original, index) => {
    let line = original;
    const result = [];
    for (const step of steps) {
      const number = index + 1;
      const isSelected = step.address ? step.address.test(line)
        : step.from === undefined || (step.to === undefined ? number === lineNumber(step.from) : number >= lineNumber(step.from) && number <= lineNumber(step.to));
      if (!isSelected) continue;
      if (step.command === 'd') return result;
      if (step.command === 'p') result.push(line);
      if (step.command === 's') {
        const changed = line.replace(step.search, step.replacement);
        if (step.print && changed !== line) result.push(changed);
        line = changed;
      }
    }
    return silent ? result : [...result, line];
  });
}

/** Only the form that beginners meet: awk '{ print $1, $3 }', with an optional /pattern/. */
function runAwk(program, lines, separator) {
  const match = /^\s*(?:\/(.*)\/)?\s*(?:\{\s*print\s*(.*?)\s*\})?\s*$/.exec(program);
  if (!match || (!match[1] && match[2] === undefined)) throw new CommandError("only the form '/pattern/ { print $1, $2 }' is supported in this simulator", 2);
  const [, pattern, expression = ''] = match;
  const matcher = pattern ? toRegExp(pattern, { extended: true }) : null;
  const fields = expression === '' ? ['$0'] : expression.split(/\s*,\s*/);
  return lines.filter((line) => !matcher || matcher.test(line)).map((line, index) => {
    const columns = separator ? line.split(separator) : line.trim().split(/\s+/);
    return fields.map((field) => field.match(/"[^"]*"|\$\w+|\w+/g)?.map((token) => {
      if (token.startsWith('"')) return token.slice(1, -1);
      if (token === '$0') return line;
      if (token === '$NF') return columns.at(-1);
      if (token === 'NR') return String(index + 1 );
      if (token === 'NF') return String(columns.length);
      return token.startsWith('$') ? columns[Number(token.slice(1)) - 1] ?? '' : token;
    }).join('') ?? '').join(' ');
  });
}

/* The commands */

export const commands = {
  help: {
    usage: 'help', about: 'List all commands of this simulator',
    run(args, io) {
      const names = Object.keys(commands).filter((name) => /^[a-z]/.test(name)).sort();
      const lines = [];
      for (let i = 0; i < names.length; i += 7) lines.push(names.slice(i, i + 7).map((name) => name.padEnd(10)).join('').trimEnd());
      io.out(`Commands in this simulator:\n${fromLines(lines)}\nRead about one of them with "man NAME", for example "man grep".\n`);
    },
  },
  man: {
    usage: 'man COMMAND', about: 'Show the manual page of a command',
    run([name], io) {
      if (!name) throw new CommandError('What manual page do you want?');
      if (!Object.hasOwn(commands, name)) throw new CommandError(`no manual entry for ${name}`, 16);
      const { usage, about, options = [] } = commands[name];
      io.out(`NAME\n    ${name} - ${about}\n\nSYNOPSIS\n    ${usage}\n`);
      if (options.length) io.out(`\nOPTIONS\n${fromLines(options.map(([flag, text]) => `    ${flag.padEnd(12)} ${text}`))}`);
    },
  },

  /* Files and directories */

  pwd: { usage: 'pwd', about: 'Print the current directory', run: (args, io, sh) => io.out(`${sh.cwd}\n`) },
  cd: {
    usage: 'cd [DIRECTORY]', about: 'Change the current directory', options: [['~', 'your home directory'], ['..', 'one level up'], ['-', 'the previous directory']],
    run([target = HOME], io, sh) {
      if (target === '-' && !sh.previous) throw new CommandError('OLDPWD not set');
      const path = target === '-' ? sh.previous : resolve(sh, target);
      const node = sh.fs.get(path);
      if (!node) throw new CommandError(`${target}: No such file or directory`);
      if (node.type !== 'dir') throw new CommandError(`${target}: Not a directory`);
      if (!sh.fs.can(node, 'x')) throw new CommandError(`${target}: Permission denied`);
      sh.previous = sh.cwd;
      sh.cwd = path;
      if (target === '-') io.out(`${path}\n`);
    },
  },
  ls: {
    usage: 'ls [OPTIONS] [PATH]...', about: 'List the contents of directories',
    options: [['-l', 'long format with permissions, owner, size and date'], ['-a', 'include hidden files'], ['-h', 'readable sizes, together with -l'], ['-t', 'newest first'], ['-r', 'reverse the order'], ['-R', 'include all subdirectories'], ['-1', 'one name per line'], ['-d', 'the directory itself, not its contents']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'laAhtrRS1dF', long: { all: 'a', recursive: 'R', reverse: 'r' } });
      const files = [];
      const directories = [];
      let code = 0;
      for (const name of operands.length ? operands : ['.']) {
        const node = sh.fs.get(resolve(sh, name));
        if (!node) {
          io.err(`ls: cannot access '${name}': No such file or directory\n`);
          code = 2;
        } else if (node.type === 'dir' && !options.d) directories.push({ name, node });
        else files.push({ name, node });
      }
      const print = (entries) => {
        entries.sort((a, b) => a.name.localeCompare(b.name));
        if (options.t) entries.sort((a, b) => b.node.mtime - a.node.mtime);
        if (options.S) entries.sort((a, b) => fileSize(b.node) - fileSize(a.node));
        if (options.r) entries.reverse();
        if (entries.length === 0) return;
        if (options.l) io.out(fromLines(longLines(entries, options.h)));
        else if (options[1] || io.isPipe) io.out(fromLines(entries.map(({ name }) => name)));
        else io.out(`${entries.map(({ name }) => name).join('  ')}\n`);
      };
      print(files);
      const queue = [...directories];
      const hasTitles = operands.length > 1 || options.R;
      let isFirst = files.length === 0;
      while (queue.length) {
        const { name, node } = queue.shift();
        if (!sh.fs.can(node, 'r')) {
          io.err(`ls: cannot open directory '${name}': Permission denied\n`);
          code = 2;
          continue;
        }
        if (hasTitles) io.out(`${isFirst ? '' : '\n'}${name}:\n`);
        isFirst = false;
        const entries = [...node.children].map(([child, childNode]) => ({ name: child, node: childNode }))
          .filter((entry) => options.a || options.A || !entry.name.startsWith('.'));
        if (options.R) queue.unshift(...entries.filter((entry) => entry.node.type === 'dir').map((entry) => ({ ...entry, name: `${name}/${entry.name}` })));
        if (options.a) entries.push({ name: '.', node }, { name: '..', node: sh.fs.get(sh.fs.resolve('..', resolve(sh, name))) ?? node });
        print(entries);
      }
      return code;
    },
  },
  tree: {
    usage: 'tree [DIRECTORY]', about: 'Show a directory as a tree',
    run([name = '.'], io, sh) {
      const count = { dir: 0, file: 0 };
      const show = (node, indent) => {
        const entries = [...node.children].filter(([child]) => !child.startsWith('.')).sort(([a], [b]) => a.localeCompare(b));
        entries.forEach(([child, childNode], index) => {
          const isLast = index === entries.length - 1;
          count[childNode.type] += 1;
          io.out(`${indent}${isLast ? '└── ' : '├── '}${child}\n`);
          if (childNode.type === 'dir') show(childNode, indent + (isLast ? '    ' : '│   '));
        });
      };
      const node = sh.fs.need(resolve(sh, name));
      if (node.type !== 'dir') throw new CommandError(`${name}: Not a directory`);
      io.out(`${name}\n`);
      show(node, '');
      io.out(`\n${count.dir} directories, ${count.file} files\n`);
    },
  },
  mkdir: {
    usage: 'mkdir [OPTIONS] DIRECTORY...', about: 'Create directories', options: [['-p', 'create missing parents, no error if it exists'], ['-v', 'print each directory']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'pv', long: { parents: 'p' } });
      if (!operands.length) throw new CommandError('missing operand');
      let code = 0;
      for (const name of operands) {
        const path = resolve(sh, name);
        try {
          if (options.p) {
            let current = '';
            for (const part of path.split('/').filter(Boolean)) {
              current += `/${part}`;
              const node = sh.fs.get(current);
              if (!node) sh.fs.put(current, createDir({}, { owner: sh.fs.isRoot ? 'root' : USER }));
              else if (node.type !== 'dir') throw new FileError('Not a directory');
            }
          } else {
            if (sh.fs.get(path)) throw new FileError('File exists');
            sh.fs.put(path, createDir({}, { owner: sh.fs.isRoot ? 'root' : USER }));
          }
          if (options.v) io.out(`mkdir: created directory '${name}'\n`);
        } catch (error) {
          if (!(error instanceof FileError)) throw error;
          io.err(`mkdir: cannot create directory '${name}': ${error.message}\n`);
          code = 1;
        }
      }
      return code;
    },
  },
  rmdir: {
    usage: 'rmdir DIRECTORY...', about: 'Remove empty directories',
    run(args, io, sh) {
      let code = 0;
      for (const name of args) {
        const path = resolve(sh, name);
        const node = sh.fs.get(path);
        let problem = null;
        if (!node) problem = 'No such file or directory';
        else if (node.type !== 'dir') problem = 'Not a directory';
        else if (node.children.size) problem = 'Directory not empty';
        if (problem) {
          io.err(`rmdir: failed to remove '${name}': ${problem}\n`);
          code = 1;
        } else sh.fs.remove(path);
      }
      return code;
    },
  },
  touch: {
    usage: 'touch FILE...', about: 'Create empty files or update their time',
    run(args, io, sh) {
      if (!args.length) throw new CommandError('missing file operand');
      for (const name of args) {
        const path = resolve(sh, name);
        const node = sh.fs.get(path);
        if (node) node.mtime = new Date();
        else sh.fs.write(path, '');
      }
    },
  },
  cp: {
    usage: 'cp [OPTIONS] SOURCE... TARGET', about: 'Copy files and directories', options: [['-r', 'copy directories with their contents'], ['-n', 'do not overwrite'], ['-v', 'print each copy']],
    run: (args, io, sh) => transfer('cp', args, io, sh, (node, from, to) => {
      if (node.type === 'file') sh.fs.read(from);
      sh.fs.put(to, { ...cloneNode(node), owner: sh.fs.isRoot ? 'root' : USER, mtime: new Date() });
    }),
  },
  mv: {
    usage: 'mv [OPTIONS] SOURCE... TARGET', about: 'Move or rename files and directories', options: [['-n', 'do not overwrite'], ['-v', 'print each move']],
    run: (args, io, sh) => transfer('mv', args, io, sh, (node, from, to) => {
      sh.fs.remove(from);
      sh.fs.put(to, node);
    }),
  },
  rm: {
    usage: 'rm [OPTIONS] FILE...', about: 'Delete files and directories', options: [['-r', 'delete directories with their contents'], ['-f', 'no error for missing files'], ['-v', 'print each name']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'rRfiv', long: { recursive: 'r', force: 'f' } });
      if (!operands.length && !options.f) throw new CommandError('missing operand');
      let code = 0;
      for (const name of operands) {
        const path = resolve(sh, name);
        const node = sh.fs.get(path);
        let problem = null;
        if (!node) {
          if (options.f) continue;
          problem = 'No such file or directory';
        } else if (node.type === 'dir' && !options.r && !options.R) problem = 'Is a directory';
        else if (path === '/' || path === '/home' || path === HOME) problem = 'The simulator protects this directory. On a real system it would be gone now';
        if (problem) {
          io.err(`rm: cannot remove '${name}': ${problem}\n`);
          code = 1;
          continue;
        }
        sh.fs.remove(path);
        if (options.v) io.out(`removed '${name}'\n`);
      }
      return code;
    },
  },
  find: {
    usage: 'find [PATH]... [TESTS]', about: 'Search for files in a directory tree', options: [['-name P', 'the name matches a pattern'], ['-iname P', 'the same, ignoring case'], ['-type f|d', 'files or directories'], ['-empty', 'empty files and directories'], ['-delete', 'delete what was found'], ['-exec C {} \\;', 'run a command for each result']],
    run(args, io, sh) {
      const start = args.findIndex((argument) => argument.startsWith('-') || argument === '!');
      const paths = start === -1 ? args : args.slice(0, start);
      const rest = start === -1 ? [] : args.slice(start);
      const tests = [];
      let action = 'print';
      let command = null;
      for (let i = 0; i < rest.length; i += 1) {
        const negate = rest[i] === '!';
        if (negate) i += 1;
        const add = (check) => tests.push(negate ? (...values) => !check(...values) : check);
        switch (rest[i]) {
          case '-name': { const matcher = globToRegExp(rest[i += 1] ?? ''); add((name) => matcher.test(name)); break; }
          case '-iname': { const matcher = globToRegExp((rest[i += 1] ?? '').toLowerCase()); add((name) => matcher.test(name.toLowerCase())); break; }
          case '-type': { const type = { f: 'file', d: 'dir' }[rest[i += 1]]; add((name, node) => node.type === type); break; }
          case '-empty': add((name, node) => (node.type === 'dir' ? node.children.size === 0 : node.content === '')); break;
          case '-print': break;
          case '-delete': action = 'delete'; break;
          case '-exec': {
            const end = rest.findIndex((item, index) => index > i && (item === ';' || item === '+'));
            if (end === -1) throw new CommandError("missing argument to '-exec'");
            action = 'exec';
            command = { words: rest.slice(i + 1, end), together: rest[end] === '+' };
            i = end;
            break;
          }
          default: throw new CommandError(`unknown predicate '${rest[i]}'`);
        }
      }
      const found = [];
      let code = 0;
      for (const name of paths.length ? paths : ['.']) {
        const path = resolve(sh, name);
        const root = sh.fs.get(path);
        if (!root) {
          io.err(`find: '${name}': No such file or directory\n`);
          code = 1;
          continue;
        }
        sh.fs.walk(path, (item, node) => {
          const base = item === path ? baseName(name) : baseName(item);
          if (tests.every((check) => check(base, node))) {
            found.push(name.replace(/\/$/, '') + (path === '/' ? item : item.slice(path.length)) || '/');
          }
        }, root);
      }
      if (action === 'print') io.out(fromLines(found));
      if (action === 'delete') for (const item of found.reverse()) sh.execute('rm', ['-r', item], io);
      if (action === 'exec') {
        const groups = command.together ? [found] : found.map((item) => [item]);
        for (const group of groups) {
          const [program, ...words] = command.words.flatMap((word) => (word === '{}' ? group : [word]));
          sh.execute(program, words, io);
        }
      }
      return code;
    },
  },
  chmod: {
    usage: 'chmod [OPTIONS] MODE FILE...', about: 'Change permissions', options: [['755', 'rwxr-xr-x: programs and directories'], ['644', 'rw-r--r--: normal files'], ['u+x', 'let the owner run the file'], ['go-rwx', 'take all permissions from group and others'], ['-R', 'include everything below a directory']],
    run(args, io, sh) {
      // A mode such as -x looks like an option, so only -R and -v are options here.
      const options = args.filter((argument) => /^-[Rv]+$/.test(argument)).join('');
      const [mode, ...names] = args.filter((argument) => !/^-[Rv]+$/.test(argument));
      if (!mode || !names.length) throw new CommandError('missing operand');
      let code = 0;
      for (const name of names) {
        const path = resolve(sh, name);
        const node = sh.fs.get(path);
        const problem = !node ? `cannot access '${name}': No such file or directory`
          : node.owner !== USER && !sh.fs.isRoot ? `changing permissions of '${name}': Operation not permitted` : null;
        if (problem) {
          io.err(`chmod: ${problem}\n`);
          code = 1;
        } else if (options.includes('R')) {
          const nodes = [];
          sh.fs.walk(path, (item, child) => nodes.push(child), node);
          for (const child of nodes) child.mode = parseMode(mode, child);
        } else node.mode = parseMode(mode, node);
      }
      return code;
    },
  },
  chown: {
    usage: 'chown USER[:GROUP] FILE...', about: 'Change the owner (needs sudo)',
    run(args, io, sh) {
      const { options, operands: [owner, ...names] } = parseArguments(args, { flags: 'Rv' });
      if (!owner || !names.length) throw new CommandError('missing operand');
      if (!sh.fs.isRoot) throw new CommandError(`changing ownership of '${names[0]}': Operation not permitted`);
      for (const name of names) {
        const node = sh.fs.need(resolve(sh, name));
        const change = (item) => { [item.owner] = owner.split(':'); };
        if (options.R) sh.fs.walk(resolve(sh, name), (path, child) => change(child), node);
        else change(node);
      }
    },
  },
  stat: {
    usage: 'stat FILE...', about: 'Show details of a file',
    run(args, io, sh) {
      for (const name of args) {
        const node = sh.fs.need(resolve(sh, name));
        io.out(`  File: ${name}\n  Size: ${fileSize(node)}\nAccess: (0${node.mode.toString(8)}/${modeString(node)})  Owner: ${node.owner}\nModify: ${formatDate(node.mtime, '%F %T')}\n`);
      }
    },
  },
  du: {
    usage: 'du [-sh] [PATH]...', about: 'Show how much space files use', options: [['-s', 'only a total for each argument'], ['-h', 'readable sizes']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'sh' });
      for (const name of operands.length ? operands : ['.']) {
        const total = (node) => (node.type === 'dir' ? 4096 + [...node.children.values()].reduce((sum, child) => sum + total(child), 0) : Math.ceil(fileSize(node) / 4096) * 4096);
        const path = resolve(sh, name);
        const root = sh.fs.need(path);
        const show = (node, label) => io.out(`${options.h ? humanSize(total(node)) : total(node) / 1024}\t${label}\n`);
        if (!options.s && root.type === 'dir') sh.fs.walk(path, (item, node) => { if (node.type === 'dir' && item !== path) show(node, name + item.slice(path.length)); }, root);
        show(root, name);
      }
    },
  },
  df: { usage: 'df [-h]', about: 'Show free space on the disks', run: (args, io) => io.out('Filesystem      Size  Used Avail Use% Mounted on\n/dev/sda1        40G   13G   25G  35% /\ntmpfs           2.0G     0  2.0G   0% /tmp\n') },
  tar: {
    usage: 'tar -czf ARCHIVE PATH... | tar -tzf ARCHIVE | tar -xzf ARCHIVE', about: 'Pack and unpack archives', options: [['-c', 'create'], ['-t', 'list the contents'], ['-x', 'extract'], ['-z', 'compress with gzip'], ['-f FILE', 'name of the archive']],
    run(args, io, sh) {
      const { options, operands } = parseArguments([args[0]?.startsWith('-') ? args[0] : `-${args[0] ?? ''}`, ...args.slice(1)], { flags: 'cxtzv', withValue: 'f' });
      if (!options.f) throw new CommandError('Refusing to read archive contents from terminal (missing -f option?)', 2);
      const archive = resolve(sh, options.f);
      if (options.c) {
        if (!operands.length) throw new CommandError('Cowardly refusing to create an empty archive', 2);
        const packed = operands.map((name) => [name.replace(/^\/+|\/+$/g, ''), cloneNode(sh.fs.need(resolve(sh, name)))]);
        sh.fs.put(archive, createFile('Compressed archive\n', { packed }));
        return 0;
      }
      const { packed } = sh.fs.need(archive);
      if (!packed) throw new CommandError('This does not look like a tar archive', 2);
      for (const [name, node] of packed) {
        if (options.t || options.v) sh.fs.walk(name, (path, child) => io.out(`${path}${child.type === 'dir' ? '/' : ''}\n`), node);
        if (options.x) {
          const parent = name.split('/').slice(0, -1).join('/');
          if (parent) commands.mkdir.run(['-p', parent], io, sh);
          sh.fs.put(resolve(sh, name), cloneNode(node));
        }
      }
      return 0;
    },
  },
  mktemp: {
    usage: 'mktemp [-d]', about: 'Create a temporary file or directory',
    run(args, io, sh) {
      const path = `/tmp/tmp.${Math.random().toString(36).slice(2, 10)}`;
      sh.fs.put(path, args.includes('-d') ? createDir({}, { mode: 0o700 }) : createFile('', { mode: 0o600 }));
      io.out(`${path}\n`);
    },
  },
  nano: {
    usage: 'nano FILE', about: 'Edit a file. In this simulator it opens a window',
    run([name], io, sh) {
      if (!name) throw new CommandError('Give the name of a file, for example "nano notes.txt"');
      const path = resolve(sh, name);
      const node = sh.fs.get(path);
      if (node?.type === 'dir') throw new CommandError(`${name} is a directory`);
      if (!sh.hooks.onEdit) throw new CommandError('No editor is available here');
      sh.hooks.onEdit(name, node ? sh.fs.read(path) : '', (text) => sh.fs.write(path, text === '' || text.endsWith('\n') ? text : `${text}\n`));
    },
  },

  /* Text */

  cat: {
    usage: 'cat [-n] [FILE]...', about: 'Print files', options: [['-n', 'number the lines']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'n' });
      const { inputs, code } = readInputs('cat', operands, io, sh);
      const text = inputs.map((input) => input.text).join('');
      io.out(options.n ? fromLines(toLines(text).map((line, index) => `${String(index + 1).padStart(6)}  ${line}`)) : text);
      return code;
    },
  },
  less: { usage: 'less FILE', about: 'Read a file. The simulator prints all of it', run: (args, io, sh) => commands.cat.run(args, io, sh) },
  head: {
    usage: 'head [-n NUMBER] [FILE]...', about: 'Print the first lines', options: [['-n 5', 'the first 5 lines, 10 by default']],
    run: (args, io, sh) => lineFilter('head', (lines, { n = 10 }) => lines.slice(0, Number(n)), { withValue: 'n' })(args.map((argument) => argument.replace(/^-(\d+)$/, '-n$1')), io, sh),
  },
  tail: {
    usage: 'tail [-n NUMBER] [FILE]...', about: 'Print the last lines', options: [['-n 5', 'the last 5 lines, 10 by default'], ['-n +5', 'everything from line 5'], ['-f', 'follow the file. The simulator prints it once']],
    run: (args, io, sh) => lineFilter('tail', (lines, { n = '10' }) => {
      if (String(n).startsWith('+')) return lines.slice(Number(n) - 1);
      return Number(n) === 0 ? [] : lines.slice(-Math.abs(Number(n)));
    }, { flags: 'f', withValue: 'n' })(args.map((argument) => argument.replace(/^-(\d+)$/, '-n$1')), io, sh),
  },
  wc: {
    usage: 'wc [OPTIONS] [FILE]...', about: 'Count lines, words and bytes', options: [['-l', 'only lines'], ['-w', 'only words'], ['-c', 'only bytes']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'lwcm' });
      const { inputs, code } = readInputs('wc', operands, io, sh);
      const rows = inputs.map(({ name, text }) => ({
        name, l: (text.match(/\n/g) ?? []).length, w: (text.match(/\S+/g) ?? []).length, c: new TextEncoder().encode(text).length, m: [...text].length,
      }));
      if (rows.length > 1) rows.push(rows.reduce((sum, row) => ({ name: 'total', l: sum.l + row.l, w: sum.w + row.w, c: sum.c + row.c, m: sum.m + row.m })));
      const keys = ['l', 'w', 'c', 'm'].filter((key) => (Object.keys(options).length ? options[key] : key !== 'm'));
      const width = keys.length === 1 && rows.length === 1 ? 0 : Math.max(...rows.flatMap((row) => keys.map((key) => String(row[key]).length)));
      io.out(fromLines(rows.map((row) => `${keys.map((key) => String(row[key]).padStart(width)).join(' ')}${row.name && ` ${row.name}`}`)));
      return code;
    },
  },
  grep: {
    usage: 'grep [OPTIONS] PATTERN [FILE]...', about: 'Print lines that match a pattern',
    options: [['-i', 'ignore case'], ['-v', 'lines that do not match'], ['-n', 'show line numbers'], ['-c', 'count matching lines'], ['-r', 'search all files in a directory'], ['-l', 'only names of matching files'], ['-o', 'only the matching part'], ['-w', 'whole words'], ['-E', 'extended expressions, for example "a|b"'], ['-F', 'plain text, no expression'], ['-q', 'no output, only the exit code']],
    run(args, io, sh) {
      if (args[0] === '--help') return commands.man.run(['grep'], io, sh);
      const { options, operands } = parseArguments(args, { flags: 'ivncrRloEFwqhH', withValue: 'e', long: { 'ignore-case': 'i', 'line-number': 'n', recursive: 'r', count: 'c' } });
      const pattern = options.e ?? operands.shift();
      if (pattern === undefined) throw new CommandError('usage: grep [OPTIONS] PATTERN [FILE]...', 2);
      let source = options.F ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : toRegExp(pattern, { extended: options.E }).source;
      if (options.w) source = `\\b(?:${source})\\b`;
      const matcher = new RegExp(source, options.i ? 'gi' : 'g');

      const names = [];
      for (const name of operands.length || !options.r ? operands : ['.']) {
        const node = name === '-' ? null : sh.fs.get(resolve(sh, name));
        if (node?.type === 'dir' && (options.r || options.R)) {
          const path = resolve(sh, name);
          sh.fs.walk(path, (item, child) => { if (child.type === 'file') names.push(name.replace(/\/$/, '') + item.slice(path.length)); }, node);
        } else names.push(name);
      }
      const { inputs, code } = readInputs('grep', names, io, sh);
      const showNames = !options.h && (options.H || inputs.length > 1 || options.r || options.R);
      let found = false;
      for (const { name, text } of inputs) {
        const prefix = showNames ? `${name}:` : '';
        const lines = [];
        let count = 0;
        toLines(text).forEach((line, index) => {
          const matches = line.match(matcher);
          if (Boolean(matches) === Boolean(options.v)) return;
          count += 1;
          const start = prefix + (options.n ? `${index + 1}:` : '');
          if (options.o && matches) lines.push(...matches.filter(Boolean).map((match) => start + match));
          else lines.push(start + line);
        });
        found ||= count > 0;
        if (options.q) continue;
        if (options.l) io.out(count ? `${name || '(standard input)'}\n` : '');
        else if (options.c) io.out(`${prefix}${count}\n`);
        else io.out(fromLines(lines));
      }
      return code ? 2 : Number(!found);
    },
  },
  sort: {
    usage: 'sort [OPTIONS] [FILE]...', about: 'Sort lines', options: [['-n', 'by number'], ['-r', 'in reverse order'], ['-u', 'without duplicates'], ['-k 2', 'by the second column'], ['-t ,', 'columns are separated by a comma']],
    run: lineFilter('sort', (lines, { n, r, u, k, t }) => {
      const key = (line) => (k ? (t ? line.split(t) : line.trim().split(/\s+/)).slice(Number.parseInt(k, 10) - 1).join(' ') : line);
      const byText = (a, b) => (a < b ? -1 : Number(a > b));
      const number = (line) => Number.parseFloat(key(line)) || 0;
      const compare = (a, b) => (n ? number(a) - number(b) : byText(key(a), key(b))) || byText(a, b);
      const sorted = [...lines].sort(compare);
      if (r) sorted.reverse();
      return u ? sorted.filter((line, index) => index === 0 || (n ? number(line) !== number(sorted[index - 1]) : line !== sorted[index - 1])) : sorted;
    }, { flags: 'nru', withValue: 'kt' }),
  },
  uniq: {
    usage: 'uniq [OPTIONS] [FILE]', about: 'Remove repeated neighbouring lines', options: [['-c', 'count them'], ['-d', 'only repeated lines'], ['-u', 'only unique lines']],
    run: lineFilter('uniq', (lines, { c, d, u }) => {
      const groups = [];
      for (const line of lines) {
        if (groups.at(-1)?.line === line) groups.at(-1).count += 1;
        else groups.push({ line, count: 1 });
      }
      return groups.filter(({ count }) => (!d || count > 1) && (!u || count === 1)).map(({ line, count }) => (c ? `${String(count).padStart(7)} ${line}` : line));
    }, { flags: 'cdu' }),
  },
  cut: {
    usage: 'cut -d CHARACTER -f FIELDS [FILE]...', about: 'Print selected columns', options: [["-d ','", 'the separator, a tab by default'], ['-f 1,3', 'columns 1 and 3'], ['-f 2-', 'from column 2 to the end'], ['-c 1-5', 'the first 5 characters']],
    run: lineFilter('cut', (lines, { d = '\t', f, c }) => {
      if (!f && !c) throw new CommandError('you must specify a list of bytes, characters, or fields');
      const ranges = (f ?? c).split(',').map((range) => {
        const match = /^(\d*)(-?)(\d*)$/.exec(range);
        if (!match || range === '' || range === '-') throw new CommandError('invalid field value');
        const from = Number(match[1] || 1);
        return [from, match[2] ? Number(match[3] || Infinity) : from];
      });
      return lines.map((line) => {
        if (f && !line.includes(d)) return line;
        const parts = f ? line.split(d) : [...line];
        return parts.filter((_, index) => ranges.some(([from, to]) => index + 1 >= from && index + 1 <= to)).join(f ? d : '');
      });
    }, { withValue: 'dfc' }),
  },
  tr: {
    usage: "tr [-d] 'SET1' ['SET2']", about: 'Replace or delete characters', options: [["'a-z' 'A-Z'", 'lower to upper case'], ["-d '0-9'", 'delete all digits'], ["-s ' '", 'squeeze repeated characters']],
    run(args, io) {
      const { options, operands } = parseArguments(args, { flags: 'ds' });
      const set = (text = '') => [...escapes(text).replace(/\[:upper:\]/g, 'A-Z').replace(/\[:lower:\]/g, 'a-z').replace(/\[:digit:\]/g, '0-9')
        .replace(/(.)-(.)/gs, (_, from, to) => Array.from({ length: Math.max(0, to.codePointAt(0) - from.codePointAt(0) + 1) }, (__, index) => String.fromCodePoint(from.codePointAt(0) + index)).join(''))];
      const from = set(operands[0]);
      const to = set(operands[1]);
      if (!from.length || (!options.d && !options.s && !to.length)) throw new CommandError('missing operand');
      let result = [...readAll(io.in)];
      if (options.d) result = result.filter((character) => !from.includes(character));
      else if (to.length) result = result.map((character) => (from.includes(character) ? to[Math.min(from.indexOf(character), to.length - 1)] : character));
      if (options.s) result = result.filter((character, index) => character !== result[index - 1] || !(to.length ? to : from).includes(character));
      io.out(result.join(''));
    },
  },
  sed: {
    usage: "sed [OPTIONS] 's/OLD/NEW/g' [FILE]...", about: 'Edit text line by line', options: [["'s/a/b/g'", 'replace every a with b'], ["'/^#/d'", 'delete lines that start with #'], ["-n '2,4p'", 'print lines 2 to 4 only'], ['-i', 'change the file itself'], ['-E', 'extended expressions']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'niEr', withValue: 'e' });
      const script = options.e ?? operands.shift();
      if (!script) throw new CommandError('no script specified');
      const settings = { n: options.n, extended: options.E || options.r };
      const { inputs, code } = readInputs('sed', operands, io, sh);
      for (const { name, text } of inputs) {
        const result = fromLines(runSed(script, toLines(text), settings));
        if (options.i && name) sh.fs.write(resolve(sh, name), result);
        else io.out(result);
      }
      return code;
    },
  },
  awk: {
    usage: "awk [-F SEPARATOR] '{ print $1 }' [FILE]...", about: 'Print columns. The simulator knows only the most common form',
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { withValue: 'F' });
      const program = operands.shift();
      if (!program) throw new CommandError("usage: awk '{ print $1 }' [FILE]", 2);
      const { inputs, code } = readInputs('awk', operands, io, sh);
      io.out(fromLines(runAwk(program, inputs.flatMap(({ text }) => toLines(text)), options.F)));
      return code;
    },
  },
  tee: {
    usage: 'tee [-a] FILE...', about: 'Write input to files and pass it on', options: [['-a', 'add to the files']],
    run(args, io, sh) {
      const { options, operands } = parseArguments(args, { flags: 'a' });
      const text = readAll(io.in);
      for (const name of operands) sh.fs.write(resolve(sh, name), text, options.a);
      io.out(text);
    },
  },
  xargs: {
    usage: 'xargs COMMAND', about: 'Pass input as arguments to a command',
    run(args, io, sh) {
      const words = readAll(io.in).split(/\s+/).filter(Boolean);
      const [command = 'echo', ...rest] = args;
      return sh.execute(command, [...rest, ...words], { ...io, in: { text: '', position: 0 } });
    },
  },
  echo: {
    usage: 'echo [OPTIONS] TEXT...', about: 'Print text', options: [['-n', 'no line break at the end'], ['-e', 'interpret \\n and \\t']],
    run(args, io) {
      const flags = /^-[neE]+$/.test(args[0] ?? '') ? args[0] : '';
      const text = (flags ? args.slice(1) : args).join(' ');
      io.out((flags.includes('e') ? escapes(text) : text) + (flags.includes('n') ? '' : '\n'));
    },
  },
  printf: {
    usage: "printf 'FORMAT' [ARGUMENTS]...", about: 'Print formatted text', options: [['%s', 'text'], ['%d', 'whole number'], ['%.2f', 'number with two decimals'], ['\\n', 'line break']],
    run([format = '', ...values], io) {
      const rest = [...values];
      do {
        io.out(escapes(format).replace(/%(-?)(0?)(\d*)(?:\.(\d+))?([sdif%])/g, (_, left, zero, width, precision, type) => {
          if (type === '%') return '%';
          const value = rest.shift() ?? '';
          const text = type === 's' ? value : type === 'f' ? Number(value).toFixed(precision ?? 6) : String(Math.trunc(Number(value)));
          return left ? text.padEnd(Number(width)) : text.padStart(Number(width), zero ? '0' : ' ');
        }));
      } while (rest.length && /%[^%]/.test(format));
    },
  },
  basename: { usage: 'basename PATH [SUFFIX]', about: 'Print the last part of a path', run: ([path = '', suffix = ''], io) => io.out(`${baseName(path).replace(new RegExp(`${suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '')}\n`) },
  dirname: { usage: 'dirname PATH', about: 'Print a path without its last part', run: ([path = ''], io) => io.out(`${path.replace(/\/+$/, '').replace(/\/?[^/]*$/, '') || (path.startsWith('/') ? '/' : '.')}\n`) },
  seq: {
    usage: 'seq [FIRST] LAST', about: 'Print a sequence of numbers',
    run(args, io) {
      const [first, last] = args.length > 1 ? args.map(Number) : [1, Number(args[0])];
      if (!Number.isInteger(first) || !Number.isInteger(last)) throw new CommandError('invalid argument');
      io.out(fromLines(Array.from({ length: Math.min(Math.max(0, last - first + 1), 5000) }, (_, index) => String(first + index))));
    },
  },

  /* System */

  whoami: { usage: 'whoami', about: 'Print your user name', run: (args, io, sh) => io.out(`${sh.fs.isRoot ? 'root' : USER}\n`) },
  id: { usage: 'id', about: 'Show your user and groups', run: (args, io, sh) => io.out(sh.fs.isRoot ? 'uid=0(root) gid=0(root) groups=0(root)\n' : 'uid=1000(learner) gid=1000(learner) groups=1000(learner),27(sudo)\n') },
  hostname: { usage: 'hostname', about: 'Print the name of the computer', run: (args, io) => io.out('devpath\n') },
  uname: { usage: 'uname [-a]', about: 'Show information about the system', run: (args, io) => io.out(args.includes('-a') ? 'Linux devpath 6.8.0-simulator x86_64 GNU/Linux\n' : 'Linux\n') },
  uptime: { usage: 'uptime', about: 'Show how long the system has been running', run: (args, io) => io.out(' up 12 days,  4:07,  1 user,  load average: 0.98, 0.91, 0.87\n') },
  free: { usage: 'free [-h]', about: 'Show memory in use', run: (args, io) => io.out('               total        used        free\nMem:           3.8Gi       1.2Gi       2.1Gi\nSwap:          1.0Gi          0B       1.0Gi\n') },
  date: {
    usage: "date [+FORMAT]", about: 'Print the date and time', options: [['+%F', 'date as 2026-03-02'], ['+%T', 'time as 09:00:00'], ["+'%d %b %Y'", 'your own format']],
    run: ([format], io) => io.out(`${formatDate(new Date(), format?.startsWith('+') ? format.slice(1) : '%a %b %e %T %Y')}\n`),
  },
  ps: {
    usage: 'ps [aux] [-p PID]', about: 'List processes', options: [['aux', 'all processes with details'], ['-p 612', 'only the process with this number']],
    run(args, io, sh) {
      const index = args.indexOf('-p');
      const wanted = index === -1 ? null : Number(args[index + 1]);
      const isFull = args.some((argument) => /^-?(aux|ef|A|e)$/.test(argument));
      const list = sh.processes.filter(({ pid, user }) => (wanted === null ? isFull || user === USER : pid === wanted));
      io.out(fromLines([PROCESS_HEADER, ...list.map(processLine)]));
      return wanted !== null && !list.length ? 1 : 0;
    },
  },
  top: { usage: 'top', about: 'Show the busiest processes. The simulator prints them once', run: (args, io, sh) => io.out(fromLines([PROCESS_HEADER, ...[...sh.processes].sort((a, b) => b.cpu - a.cpu).map(processLine)])) },
  pgrep: {
    usage: 'pgrep NAME', about: 'Print the numbers of processes by name',
    run([name = ''], io, sh) {
      const found = sh.processes.filter(({ command }) => command.includes(name));
      io.out(fromLines(found.map(({ pid }) => String(pid))));
      return Number(!found.length);
    },
  },
  kill: {
    usage: 'kill [-SIGNAL] PID...', about: 'Send a signal to processes', options: [['(none)', 'TERM: ask the process to stop'], ['-9', 'KILL: end it at once'], ['-l', 'list signals']],
    run(args, io, sh) {
      if (args[0] === '-l') return io.out('1 HUP   2 INT   9 KILL   15 TERM   18 CONT   19 STOP\n');
      const pids = args.filter((argument) => !argument.startsWith('-'));
      if (!pids.length) throw new CommandError('usage: kill [-SIGNAL] PID');
      let code = 0;
      for (const value of pids) {
        const index = sh.processes.findIndex(({ pid }) => String(pid) === value);
        const problem = index === -1 ? 'No such process' : sh.processes[index].user !== USER && !sh.fs.isRoot ? 'Operation not permitted' : null;
        if (problem) {
          io.err(`bash: kill: (${value}) - ${problem}\n`);
          code = 1;
        } else sh.processes.splice(index, 1);
      }
      return code;
    },
  },
  jobs: { usage: 'jobs', about: 'List background jobs. In the simulator they end at once', run: () => 0 },
  sudo: {
    usage: 'sudo COMMAND', about: 'Run a command as root. The simulator asks for no password',
    run([name, ...args], io, sh) {
      if (!name) throw new CommandError('usage: sudo COMMAND');
      const before = sh.fs.isRoot;
      sh.fs.isRoot = true;
      try {
        return sh.execute(name, args, io);
      } finally {
        sh.fs.isRoot = before;
      }
    },
  },
  systemctl: {
    usage: 'systemctl status|start|stop|restart|reload SERVICE', about: 'Control services. The simulator knows nginx and mysql',
    run([action, name = ''], io, sh) {
      const service = { nginx: 612, mysql: 840 }[name.replace(/\.service$/, '')];
      if (!action || !name) throw new CommandError('usage: systemctl status SERVICE');
      if (!service) throw new CommandError(`Unit ${name}.service could not be found.`, 4);
      const isActive = sh.processes.some(({ pid }) => pid === service);
      if (action === 'status') {
        io.out(`${name}.service\n   Active: ${isActive ? 'active (running)' : 'inactive (dead)'}\n   Main PID: ${service}\n`);
        return isActive ? 0 : 3;
      }
      if (!sh.fs.isRoot) throw new CommandError('Access denied. Use sudo to manage services.');
      const all = createProcesses();
      const own = name.startsWith('nginx') ? ['nginx'] : ['mysqld'];
      const belongs = ({ command }) => own.some((word) => command.includes(word));
      if (action === 'stop') sh.processes = sh.processes.filter((item) => !belongs(item));
      else if (['start', 'restart'].includes(action) && !isActive) sh.processes = [...sh.processes, ...all.filter(belongs)].sort((a, b) => a.pid - b.pid);
      else if (!['start', 'restart', 'reload', 'enable', 'disable'].includes(action)) throw new CommandError(`Unknown command verb ${action}.`);
      return 0;
    },
  },

  /* Network */

  ping: {
    usage: 'ping [-c COUNT] HOST', about: 'Test a connection. Only fictional hosts answer', options: [['-c 3', 'send 3 packets, 4 by default']],
    run(args, io, sh) {
      const { options, operands: [target] } = parseArguments(args, { withValue: 'c' });
      if (!target) throw new CommandError('usage: ping [-c COUNT] HOST', 2);
      const { name, host } = hostOf(sh, target);
      if (!host) throw new CommandError(`${name}: Name or service not known`, 2);
      const count = Math.min(Math.max(Number(options.c ?? 4) || 1, 1), 10);
      const times = [11.8, 12.1, 11.6, 12.4, 11.9];
      io.out(`PING ${name} (${host.address}) 56 data bytes\n`);
      for (let i = 0; i < count; i += 1) io.out(`64 bytes from ${host.address}: icmp_seq=${i + 1} ttl=56 time=${times[i % times.length]} ms\n`);
      io.out(`\n--- ${name} ping statistics ---\n${count} packets transmitted, ${count} received, 0% packet loss\n`);
    },
  },
  dig: {
    usage: 'dig [+short] HOST', about: 'Look up the address of a host', options: [['+short', 'only the address']],
    run(args, io, sh) {
      const target = args.find((argument) => !argument.startsWith('+'));
      const { name, host } = hostOf(sh, target ?? '');
      if (args.includes('+short')) io.out(host ? `${host.address}\n` : '');
      else io.out(`;; status: ${host ? 'NOERROR' : 'NXDOMAIN'}\n${host ? `${name}.  3600  IN  A  ${host.address}\n` : ''}`);
    },
  },
  curl: {
    usage: 'curl [OPTIONS] URL', about: 'Send an HTTP request to a fictional host', options: [['-I', 'only the headers'], ['-s', 'no progress messages'], ['-L', 'follow redirects'], ['-o FILE', 'save the response']],
    run(args, io, sh) {
      const { options, operands: [target] } = parseArguments(args, { flags: 'IsLvkSf', withValue: 'oXdHw' });
      if (!target) throw new CommandError("try 'man curl' for more information", 2);
      const { name, host } = hostOf(sh, target);
      if (!host) throw new CommandError(`(6) Could not resolve host: ${name}`, 6);
      if (!sh.processes.some(({ pid }) => pid === 612) && name === 'localhost') throw new CommandError('(7) Failed to connect to localhost port 80: Connection refused', 7);
      const text = host.status === 200
        ? `<!doctype html>\n<title>${name}</title>\n<h1>Welcome to ${name}</h1>\n`
        : '<!doctype html>\n<title>503 Service Unavailable</title>\n';
      const headers = `HTTP/2 ${host.status}\ncontent-type: text/html; charset=utf-8\n${host.status === 200 ? 'cache-control: max-age=3600' : 'retry-after: 120'}\n`;
      const body = options.I ? headers : (options.v ? headers : '') + text;
      if (options.o) sh.fs.write(resolve(sh, options.o), body);
      else io.out(body);
    },
  },
  ip: { usage: 'ip addr', about: 'Show network addresses', run: (args, io) => io.out('1: lo: <LOOPBACK,UP>\n    inet 127.0.0.1/8 scope host lo\n2: eth0: <BROADCAST,MULTICAST,UP>\n    inet 192.0.2.50/24 scope global eth0\n') },
  ss: {
    usage: 'ss -tln', about: 'List listening ports', options: [['-t', 'TCP'], ['-l', 'only listening sockets'], ['-n', 'numbers instead of names'], ['-p', 'show the program']],
    run(args, io, sh) {
      const has = (word) => sh.processes.some(({ command }) => command.includes(word));
      const rows = [['0.0.0.0:22', 'sshd'], ...(has('nginx') ? [['0.0.0.0:80', 'nginx']] : []), ...(has('mysqld') ? [['127.0.0.1:3306', 'mysqld']] : [])];
      const withProgram = args.join('').includes('p');
      io.out(fromLines(['State   Local Address:Port', ...rows.map(([address, program]) => `LISTEN  ${withProgram ? `${address.padEnd(18)} ${program}` : address}`)]));
    },
  },

  /* The shell itself */

  history: { usage: 'history', about: 'List earlier commands', run: (args, io, sh) => io.out(fromLines(sh.history.map((line, index) => `${String(index + 1).padStart(5)}  ${line}`))) },
  clear: { usage: 'clear', about: 'Clear the screen', run: (args, io, sh) => { sh.clearRequested = true; } },
  type: {
    usage: 'type NAME...', about: 'Say what a name stands for',
    run(names, io, sh) {
      let code = 0;
      for (const name of names) {
        if (Object.hasOwn(sh.aliases, name)) io.out(`${name} is aliased to \`${sh.aliases[name]}'\n`);
        else if (sh.functions.has(name)) io.out(`${name} is a function\n`);
        else if (BUILTINS.includes(name)) io.out(`${name} is a shell builtin\n`);
        else if (Object.hasOwn(commands, name)) io.out(`${name} is /usr/bin/${name}\n`);
        else {
          io.err(`bash: type: ${name}: not found\n`);
          code = 1;
        }
      }
      return code;
    },
  },
  which: {
    usage: 'which NAME', about: 'Show where a program is stored',
    run([name = ''], io) {
      if (!Object.hasOwn(commands, name) || BUILTINS.includes(name)) return 1;
      return io.out(`/usr/bin/${name}\n`);
    },
  },
  env: { usage: 'env', about: 'List environment variables', run: (args, io, sh) => io.out(fromLines([...sh.exported].filter((name) => sh.variable(name) !== undefined).map((name) => `${name}=${sh.variable(name)}`))) },
  export: {
    usage: 'export NAME=VALUE', about: 'Make a variable available to programs you start',
    run(args, io, sh) {
      for (const argument of args) {
        const [name, ...value] = argument.split('=');
        if (!/^[A-Za-z_]\w*$/.test(name)) throw new CommandError(`\`${argument}': not a valid identifier`);
        if (value.length) sh.variables[name] = value.join('=');
        sh.exported.add(name);
      }
    },
  },
  unset: { usage: 'unset NAME...', about: 'Delete a variable', run: (args, io, sh) => { for (const name of args) delete sh.variables[name]; } },
  alias: {
    usage: "alias NAME='COMMAND'", about: 'Define a short name for a command',
    run(args, io, sh) {
      if (!args.length) io.out(fromLines(Object.entries(sh.aliases).map(([name, value]) => `alias ${name}='${value}'`)));
      for (const argument of args) {
        const [name, ...value] = argument.split('=');
        sh.aliases[name] = value.join('=');
      }
    },
  },
  read: {
    usage: 'read [-r] NAME', about: 'Read a line of input into a variable',
    run(args, io, sh) {
      const names = args.filter((argument) => !argument.startsWith('-'));
      const { text, position } = io.in;
      if (position >= text.length) return 1;
      const end = text.indexOf('\n', position);
      const words = text.slice(position, end === -1 ? undefined : end).trim();
      io.in.position = end === -1 ? text.length : end + 1;
      const parts = words.split(/\s+/);
      names.forEach((name, index) => {
        sh.variables[name] = index === names.length - 1 ? (index === 0 ? words : parts.slice(index).join(' ')) : parts[index] ?? '';
      });
      return 0;
    },
  },
  local: {
    usage: 'local NAME=VALUE', about: 'Create a variable inside a function',
    run(args, io, sh) {
      if (!sh.locals) throw new CommandError('can only be used in a function');
      for (const argument of args) {
        const [name, ...value] = argument.split('=');
        if (!sh.locals.has(name)) sh.locals.set(name, sh.variables[name]);
        sh.variables[name] = value.join('=');
      }
    },
  },
  set: {
    usage: 'set [-eu] [-o pipefail]', about: 'Change how the shell reacts to errors', options: [['-e', 'stop at the first error'], ['-u', 'undefined variables are errors'], ['-o pipefail', 'a pipeline fails when any part fails']],
    run(args, io, sh) {
      for (const [index, argument] of args.entries()) {
        if (!/^[-+]/.test(argument)) {
          if (argument !== 'pipefail') throw new CommandError(`${argument}: invalid option name`);
          sh.options.pipefail = args[index - 1]?.startsWith('-');
          continue;
        }
        const isOn = argument[0] === '-';
        if (argument.includes('e')) sh.options.errexit = isOn;
        if (argument.includes('u')) sh.options.nounset = isOn;
      }
    },
  },
  shift: { usage: 'shift', about: 'Drop the first argument of a script', run: (args, io, sh) => { sh.positional = [sh.positional[0], ...sh.positional.slice(2)]; } },
  trap: { usage: "trap 'COMMAND' EXIT", about: 'Run a command when the script ends', run: ([command, ...signals], io, sh) => { for (const signal of signals) sh.traps[signal] = command; } },
  test: { usage: 'test EXPRESSION', about: 'Check files and values. The same as [ EXPRESSION ]', options: [['-f FILE', 'the file exists'], ['-d DIR', 'the directory exists'], ['-z TEXT', 'the text is empty'], ['A = B', 'the texts are equal'], ['A -lt B', 'the number A is less than B']], run: (args, io, sh) => Number(!test(args, sh)) },
  '[': {
    usage: '[ EXPRESSION ]', about: 'Check files and values',
    run(args, io, sh) {
      if (args.at(-1) !== ']') throw new CommandError("missing `]'", 2);
      return Number(!test(args.slice(0, -1), sh));
    },
  },
  '[[': {
    usage: '[[ EXPRESSION ]]', about: 'Check files and values',
    run(args, io, sh) {
      if (args.at(-1) !== ']]') throw new CommandError("missing `]]'", 2);
      return Number(!test(args.slice(0, -1), sh));
    },
  },
  bash: {
    usage: 'bash SCRIPT [ARGUMENTS]', about: 'Run a script', options: [["-c 'COMMAND'", 'run a command']],
    run(args, io, sh) {
      if (args[0] === '-c') return sh.runScript(args[1] ?? '', ['bash', ...args.slice(3)], io);
      if (!args.length) return 0;
      return sh.runScript(sh.fs.read(resolve(sh, args[0])), args, io);
    },
  },
  source: { usage: 'source FILE', about: 'Run a file in the current shell', run: ([name], io, sh) => sh.runSource(sh.fs.read(resolve(sh, name ?? '')), io) },
  exit: { usage: 'exit [CODE]', about: 'End a script', run: ([code], io, sh) => { throw new Exit(code === undefined ? sh.exitCode : Number(code) & 255); } },
  return: { usage: 'return [CODE]', about: 'Leave a function', run: ([code], io, sh) => sh.returnFromFunction(code === undefined ? sh.exitCode : Number(code) & 255) },
  break: { usage: 'break', about: 'Leave a loop', run: () => { throw new LoopControl('break'); } },
  continue: { usage: 'continue', about: 'Go on with the next round of a loop', run: () => { throw new LoopControl('continue'); } },
  sleep: { usage: 'sleep SECONDS', about: 'Wait. The simulator goes on at once', run: () => 0 },
  true: { usage: 'true', about: 'Do nothing, successfully', run: () => 0 },
  false: { usage: 'false', about: 'Do nothing, unsuccessfully', run: () => 1 },
  ':': { usage: ':', about: 'Do nothing', run: () => 0 },
};

commands.more = commands.less;
commands.vim = commands.nano;
commands.vi = commands.nano;
commands.sh = commands.bash;
commands['.'] = commands.source;

const BUILTINS = ['cd', 'pwd', 'echo', 'printf', 'read', 'export', 'unset', 'alias', 'type', 'history', 'jobs', 'kill', 'set', 'shift', 'trap', 'test', '[', '[[', 'source', 'exit', 'return', 'break', 'continue', 'local', 'true', 'false', 'help'];

/** Fresh process list for services that are started again. */
function createProcesses() {
  return [
    { pid: 612, user: 'root', cpu: '0.0', mem: '0.4', command: 'nginx: master process' },
    { pid: 613, user: 'www-data', cpu: '0.1', mem: '0.6', command: 'nginx: worker process' },
    { pid: 840, user: 'mysql', cpu: '0.4', mem: '4.1', command: '/usr/sbin/mysqld' },
  ];
}
