import { FileError, HOME, USER } from './vfs.js';
import { SyntaxProblem, parse, readQuoted } from './parser.js';
import { createSystem } from './system.js';
import { commands } from './commands.js';

/*
 * Runs the tree from parser.js. Everything is simulated: commands are JavaScript functions that work
 * on the in-memory file system, so nothing reaches the real computer or the network.
 */

/** Signals that leave the normal flow. */
export class Exit {
  constructor(code) { this.code = code; }
}
class Return {
  constructor(code) { this.code = code; }
}
export class LoopControl {
  constructor(type) { this.type = type; }
}
class Stopped extends Error {}

const MAX_STEPS = 20_000;
const MAX_DEPTH = 40;
const MAX_OUTPUT = 200_000;

export class CommandError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

export class Shell {
  /** @param {{ onEdit?: (path: string, content: string, save: (text: string) => void) => void }} hooks */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.reset();
  }

  reset() {
    Object.assign(this, createSystem());
    this.cwd = HOME;
    this.previous = null;
    this.variables = {
      HOME, USER, PATH: '/usr/local/bin:/usr/bin:/bin', SHELL: '/bin/bash', PWD: HOME, LANG: 'en_US.UTF-8',
    };
    this.exported = new Set(Object.keys(this.variables));
    this.functions = new Map();
    this.aliases = { ll: 'ls -l' };
    this.positional = ['bash'];
    this.options = { errexit: false, nounset: false, pipefail: false };
    this.exitCode = 0;
    this.history = [];
    this.jobs = [];
    this.clearRequested = false;
    this.traps = {};
    this.depth = 0;
    this.quiet = 0;
  }

  /** Path for the prompt, with ~ for the home directory. */
  get shortPath() {
    return this.cwd === HOME || this.cwd.startsWith(`${HOME}/`) ? this.cwd.replace(HOME, '~') : this.cwd;
  }

  /**
   * Run one line from the prompt.
   * @returns {{ output: { text: string, isError: boolean }[], exitCode: number, incomplete?: boolean }}
   */
  run(line) {
    const output = [];
    let size = 0;
    const write = (isError) => (text) => {
      if (text === '') return;
      size += text.length;
      if (size > MAX_OUTPUT) throw new Stopped('Stopped: too much output.');
      if (output.at(-1)?.isError === isError) output.at(-1).text += text;
      else output.push({ text, isError });
    };
    const io = { in: { text: '', position: 0 }, out: write(false), err: write(true) };

    this.errorWriter = io.err;
    this.steps = 0;
    this.clearRequested = false;
    if (line.trim() !== '') this.history.push(line);
    try {
      this.runSource(this.expandAlias(line), io);
    } catch (problem) {
      size = 0;
      this.exitCode = this.handleProblem(problem, io);
      if (problem instanceof SyntaxProblem && problem.incomplete) {
        this.history.pop();
        return { output: [], exitCode: 2, incomplete: true };
      }
    }
    return { output, exitCode: this.exitCode };
  }

  handleProblem(problem, io) {
    this.depth = 0;
    this.quiet = 0;
    this.fs.isRoot = false;
    if (problem instanceof Exit) {
      io.out('This session stays open. Use the Reset button to start again.\n');
      return problem.code;
    }
    if (problem instanceof Return || problem instanceof LoopControl) return 0;
    if (problem instanceof SyntaxProblem) {
      io.err(`bash: ${problem.message}\n`);
      return 2;
    }
    if (problem instanceof Stopped || problem instanceof RangeError) {
      io.err(`${problem instanceof Stopped ? problem.message : 'Stopped: too many nested calls.'}\n`);
      return 130;
    }
    io.err(`bash: ${problem.message}\n`);
    return problem.code ?? 1;
  }

  expandAlias(line) {
    const name = /^\s*([\w.-]+)/.exec(line)?.[1];
    return name && Object.hasOwn(this.aliases, name) ? line.replace(name, this.aliases[name]) : line;
  }

  runSource(source, io) {
    return this.runList(parse(source), io);
  }

  step() {
    this.steps += 1;
    if (this.steps > MAX_STEPS) throw new Stopped('Stopped: the command did not come to an end.');
  }

  runList(items, io) {
    let code = 0;
    for (const item of items) {
      if (item.background) {
        code = this.runInBackground(item, io);
      } else {
        for (const [index, { operator, pipeline }] of item.steps.entries()) {
          if (operator === '&&' && code !== 0) continue;
          if (operator === '||' && code === 0) continue;
          const isLast = index === item.steps.length - 1;
          code = isLast ? this.runPipeline(pipeline, io) : this.asCondition(() => this.runPipeline(pipeline, io));
          if (isLast && code !== 0 && this.options.errexit && !this.quiet && !pipeline.negate) throw new Exit(code);
        }
      }
      this.exitCode = code;
    }
    return code;
  }

  /** set -e does not apply inside conditions. */
  asCondition(callback) {
    this.quiet += 1;
    try {
      return callback();
    } finally {
      this.quiet -= 1;
    }
  }

  runInBackground(item, io) {
    const pid = 2041 + this.jobs.length;
    const number = this.jobs.length + 1;
    this.jobs.push({ number, pid });
    io.out(`[${number}] ${pid}\n`);
    this.runList([{ steps: item.steps }], io);
    io.out(`[${number}]+  Done\n`);
    return 0;
  }

  runPipeline({ commands: parts, negate }, io) {
    let input = io.in;
    let code = 0;
    let failed = 0;
    parts.forEach((part, index) => {
      const isLast = index === parts.length - 1;
      let text = '';
      const out = isLast ? io.out : (chunk) => {
        text += chunk;
        if (text.length > MAX_OUTPUT) throw new Stopped('Stopped: too much output.');
      };
      // Like Bash, run each part of a longer pipeline in its own environment.
      const run = () => this.runCommand(part, { in: input, out, err: io.err, isPipe: !isLast || io.isPipe });
      code = parts.length > 1 ? this.inSubshell(run) : run();
      if (code !== 0) failed = code;
      input = { text, position: 0 };
    });
    if (this.options.pipefail) code = failed;
    if (negate) code = code === 0 ? 1 : 0;
    this.exitCode = code;
    return code;
  }

  inSubshell(callback) {
    const saved = { variables: this.variables, cwd: this.cwd, positional: this.positional, options: this.options };
    this.variables = { ...this.variables };
    this.options = { ...this.options };
    try {
      return callback();
    } catch (problem) {
      if (problem instanceof Exit) return problem.code;
      throw problem;
    } finally {
      Object.assign(this, saved);
    }
  }

  runCommand(node, io) {
    this.step();
    const redirected = this.redirect(node.redirects ?? [], io);
    if (!redirected) return 1;

    switch (node.type) {
      case 'simple':
        return this.runSimple(node, redirected);
      case 'group':
        return this.runList(node.body, redirected);
      case 'subshell':
        return this.inSubshell(() => this.runList(node.body, redirected));
      case 'function':
        this.functions.set(node.name, node.body);
        return 0;
      case 'if': {
        const branch = node.branches.find(({ condition }) => (
          this.asCondition(() => this.runList(condition, redirected)) === 0));
        const body = branch?.body ?? node.otherwise;
        return body ? this.runList(body, redirected) : 0;
      }
      case 'for': {
        const values = node.words ? node.words.flatMap((word) => this.expand(word)) : this.positional.slice(1);
        return this.loop(values, (value) => {
          this.variables[node.name] = value;
          return this.runList(node.body, redirected);
        });
      }
      case 'while':
        return this.loop(null, () => {
          const code = this.asCondition(() => this.runList(node.condition, redirected));
          return (code === 0) === node.until ? null : this.runList(node.body, redirected);
        });
      default:
        throw new Error(`Unknown node: ${node.type}`);
    }
  }

  /** Repeat a body for each value, or without values until it returns null. */
  loop(values, body) {
    let code = 0;
    for (let index = 0; values === null || index < values.length; index += 1) {
      this.step();
      try {
        const result = body(values?.[index]);
        if (result === null) break;
        code = result;
      } catch (signal) {
        if (!(signal instanceof LoopControl)) throw signal;
        if (signal.type === 'break') break;
      }
    }
    return code;
  }

  /** Apply redirections. Returns null after an error. */
  redirect(redirects, io) {
    const result = { ...io };
    for (const { stream, mode, target, from, to } of redirects) {
      if (from) {
        if (from === 2 && to === 1) result.err = result.out;
        else result.out = result.err;
        continue;
      }
      const name = this.expand(target).join(' ');
      const path = this.fs.resolve(name, this.cwd);
      try {
        if (mode === 'read') {
          result.in = { text: this.fs.read(path), position: 0 };
          continue;
        }
        this.fs.write(path, '', mode === 'append');
        const write = (text) => this.fs.write(path, text, true);
        if (stream !== 2) Object.assign(result, { out: write, isPipe: true });
        if (stream !== 1) result.err = write;
      } catch (error) {
        if (!(error instanceof FileError)) throw error;
        io.err(`bash: ${name}: ${error.message}\n`);
        return null;
      }
    }
    return result;
  }

  runSimple(node, io) {
    this.substitutionCode = 0;
    const words = node.words.flatMap((word) => this.expand(word));
    const assignments = node.assignments.map(({ name, word }) => [name, this.expandToText(word)]);

    if (words.length === 0) {
      Object.assign(this.variables, Object.fromEntries(assignments));
      return this.substitutionCode;
    }
    const saved = this.variables;
    if (assignments.length) this.variables = { ...saved, ...Object.fromEntries(assignments) };
    try {
      return this.execute(words[0], words.slice(1), io);
    } finally {
      if (assignments.length) this.variables = saved;
    }
  }

  /** Run a command by name: a function, a built-in command or a script. */
  execute(name, args, io) {
    this.step();
    try {
      if (this.functions.has(name)) return this.callFunction(name, args, io);
      if (name.includes('/')) return this.runFile(name, args, io);
      if (Object.hasOwn(commands, name)) return commands[name].run(args, io, this) ?? 0;
      io.err(`${name}: command not found\n`);
      return 127;
    } catch (error) {
      if (error instanceof CommandError || error instanceof FileError) {
        io.err(`${name}: ${error.message}\n`);
        return error.code ?? 1;
      }
      throw error;
    }
  }

  callFunction(name, args, io) {
    const { positional } = this;
    const outer = this.locals;
    this.positional = [positional[0], ...args];
    this.locals = new Map();
    this.enter();
    try {
      return this.runCommand(this.functions.get(name), io);
    } catch (signal) {
      if (signal instanceof Return) return signal.code;
      throw signal;
    } finally {
      for (const [variable, value] of this.locals) {
        if (value === undefined) delete this.variables[variable];
        else this.variables[variable] = value;
      }
      this.locals = outer;
      this.positional = positional;
      this.depth -= 1;
    }
  }

  enter() {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) throw new Stopped('Stopped: too many nested calls.');
  }

  runFile(name, args, io) {
    const path = this.fs.resolve(name, this.cwd);
    const fail = (message, code) => {
      io.err(`bash: ${name}: ${message}\n`);
      return code;
    };
    const node = this.fs.get(path);
    if (!node) {
      const base = path.split('/').at(-1);
      if (/^\/(usr\/)?s?bin\//.test(path) && Object.hasOwn(commands, base)) return this.execute(base, args, io);
      return fail('No such file or directory', 127);
    }
    if (node.type === 'dir') return fail('Is a directory', 126);
    if (!(node.mode & 0o111) || !this.fs.can(node, 'x')) return fail('Permission denied', 126);
    return this.runScript(this.fs.read(path), [name, ...args], io);
  }

  /** Run a script in its own environment, like a new Bash process. */
  runScript(source, positional, io) {
    this.enter();
    const { functions, traps } = this;
    this.functions = new Map();
    this.traps = {};
    try {
      return this.inSubshell(() => {
        this.variables = Object.fromEntries(Object.entries(this.variables).filter(([key]) => this.exported.has(key)));
        this.options = { errexit: false, nounset: false, pipefail: false };
        this.positional = positional;
        let code;
        try {
          code = this.runSource(source, io);
        } catch (problem) {
          if (problem instanceof Exit) code = problem.code;
          else if (problem instanceof SyntaxProblem || problem instanceof CommandError) {
            io.err(`${positional[0]}: ${problem.message}\n`);
            code = problem instanceof SyntaxProblem ? 2 : problem.code;
          } else throw problem;
        }
        this.options.errexit = false;
        if (this.traps.EXIT) this.runSource(this.traps.EXIT, io);
        return code;
      });
    } finally {
      this.functions = functions;
      this.traps = traps;
      this.depth -= 1;
    }
  }

  returnFromFunction(code) {
    throw new Return(code);
  }

  /* Expansion of words */

  variable(name) {
    switch (name) {
      case '?': return String(this.exitCode);
      case '#': return String(this.positional.length - 1);
      case '$': return '1201';
      case '!': return String(this.jobs.at(-1)?.pid ?? '');
      case '@':
      case '*': return this.positional.slice(1).join(' ');
      case 'PWD': return this.cwd;
      case 'RANDOM': return String(Math.floor(Math.random() * 32768));
      default: return /^\d+$/.test(name) ? this.positional[Number(name)]
        : Object.hasOwn(this.variables, name) ? this.variables[name] : undefined;
    }
  }

  substitute(source) {
    this.enter();
    let text = '';
    const code = this.inSubshell(() => this.runSource(source, {
      in: { text: '', position: 0 }, out: (chunk) => { text += chunk; }, err: this.errorWriter ?? (() => {}), isPipe: true,
    }));
    this.substitutionCode = code;
    this.exitCode = code;
    this.depth -= 1;
    return text.replace(/\n+$/, '');
  }

  /** The text of a part, before it is split into words. */
  partText(part) {
    if (part.type === 'text') return part.value;
    if (part.type === 'command') return this.substitute(part.source);
    if (part.type === 'arithmetic') return String(this.calculate(part.source));

    const value = this.variable(part.name);
    if (part.length) return String((value ?? '').length);
    const argument = () => readQuoted(part.argument, 0, '\0')[0]
      .map((item) => this.partText(item)).join('').replace(/^(["'])([\s\S]*)\1$/, '$2');
    const isUnset = value === undefined || (part.operator?.startsWith(':') && value === '');

    switch (part.operator?.replace(':', '')) {
      case '-': return isUnset ? argument() : value;
      case '+': return isUnset ? '' : argument();
      case '=':
        if (isUnset) this.variables[part.name] = argument();
        return this.variable(part.name);
      case '?':
        if (isUnset) throw new CommandError(`${part.name}: ${argument() || 'parameter null or not set'}`);
        return value;
      case '#':
      case '##':
      case '%':
      case '%%': return removeAffix(value ?? '', part.operator, argument());
      default:
        if (value === undefined && this.options.nounset && !/^[@*#?]$/.test(part.name)) {
          throw new CommandError(`${part.name}: unbound variable`);
        }
        return value ?? '';
    }
  }

  expandToText(word) {
    return word.parts.map((part, index) => {
      const text = this.partText(part);
      return index === 0 && part.type === 'text' && !part.quoted ? this.expandTilde(text) : text;
    }).join('');
  }

  expandTilde(text) {
    return text === '~' || text.startsWith('~/') ? HOME + text.slice(1) : text;
  }

  /** Expand a word to a list of arguments: braces, variables, splitting and wildcards. */
  expand(word) {
    return expandBraces(word).flatMap(({ parts }) => {
      // Each field keeps its text and a pattern in which quoted wildcards are escaped.
      const fields = [];
      let field = null;
      const add = (text, quoted) => {
        field ??= { text: '', pattern: '', wild: false };
        field.text += text;
        field.pattern += quoted ? text.replace(/[*?[\]\\]/g, '\\$&') : text;
        field.wild ||= !quoted && /[*?]|\[[^\]]+\]/.test(text);
      };
      const end = () => {
        if (field) fields.push(field);
        field = null;
      };

      parts.forEach((part, index) => {
        if (part.type === 'variable' && part.name === '@' && part.quoted) {
          this.positional.slice(1).forEach((value, position) => {
            if (position > 0) end();
            add(value, true);
          });
          return;
        }
        let text = this.partText(part);
        if (part.type === 'text' || part.quoted) {
          if (index === 0 && !part.quoted) text = this.expandTilde(text);
          add(text, part.quoted);
          return;
        }
        text.split(/[ \t\n]+/).forEach((piece, position) => {
          if (position > 0) end();
          if (piece !== '') add(piece, false);
        });
      });
      end();

      return fields.flatMap(({ text, pattern, wild }) => {
        if (!wild) return [text];
        const matches = this.fs.glob(pattern, this.cwd);
        return matches.length ? matches : [text];
      });
    });
  }

  /** Whole-number arithmetic. A small parser, so that no input is ever evaluated as JavaScript. */
  calculate(source) {
    const text = source.replace(/\$\{?(\w+)\}?/g, '$1');
    const tokens = text.match(/\d+|[A-Za-z_]\w*|\*\*|<=|>=|==|!=|&&|\|\||[-+*/%()<>!]/g) ?? [];
    if (tokens.join('') !== text.replace(/\s+/g, '')) throw new CommandError(`${source}: syntax error in expression`);
    let position = 0;

    const levels = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%'], ['**']];
    const apply = (operator, a, b) => {
      if ((operator === '/' || operator === '%') && b === 0) throw new CommandError('division by 0');
      return Number({
        '||': () => a || b ? 1 : 0, '&&': () => a && b ? 1 : 0, '==': () => a === b, '!=': () => a !== b,
        '<': () => a < b, '>': () => a > b, '<=': () => a <= b, '>=': () => a >= b,
        '+': () => a + b, '-': () => a - b, '*': () => a * b, '/': () => Math.trunc(a / b), '%': () => a % b, '**': () => a ** b,
      }[operator]());
    };
    const value = () => {
      const token = tokens[position];
      position += 1;
      if (token === '-') return -value();
      if (token === '!') return Number(!value());
      if (token === '(') {
        const result = binary(0);
        if (tokens[position] !== ')') throw new CommandError(`${source}: missing \`)'`);
        position += 1;
        return result;
      }
      if (/^\d/.test(token ?? '')) return Number(token);
      if (/^\w/.test(token ?? '')) return Number.parseInt(this.variable(token) ?? '0', 10) || 0;
      throw new CommandError(`${source}: syntax error in expression`);
    };
    const binary = (level) => {
      if (level === levels.length) return value();
      let left = binary(level + 1);
      while (levels[level].includes(tokens[position])) {
        const operator = tokens[position];
        position += 1;
        left = apply(operator, left, binary(level + 1));
      }
      return left;
    };
    const result = binary(0);
    if (position < tokens.length) throw new CommandError(`${source}: syntax error in expression`);
    return result;
  }

  /** Names that can complete the last word of a line. */
  complete(line) {
    const word = /[^\s|;&<>]*$/.exec(line)[0];
    const before = line.slice(0, line.length - word.length);
    const isCommand = /(^|[|;&]\s*)$/.test(before) && !word.includes('/');
    if (isCommand) {
      return { word, matches: Object.keys(commands).filter((name) => name.startsWith(word) && /^[a-z]/.test(name)).map((name) => `${name} `) };
    }
    const slash = word.lastIndexOf('/') + 1;
    const directory = this.expandTilde(word.slice(0, slash));
    let node = null;
    try {
      node = this.fs.get(this.fs.resolve(directory || '.', this.cwd));
    } catch {
      // A directory without permission offers no names.
    }
    if (node?.type !== 'dir') return { word, matches: [] };
    const start = word.slice(slash);
    const matches = [...node.children].filter(([name]) => name.startsWith(start) && (start.startsWith('.') || !name.startsWith('.')))
      .map(([name, child]) => word.slice(0, slash) + name.replace(/ /g, '\\ ') + (child.type === 'dir' ? '/' : ' '))
      .sort();
    return { word, matches };
  }
}

function removeAffix(value, operator, pattern) {
  const isPrefix = operator[0] === '#';
  const isLongest = operator.length === 2;
  const lengths = Array.from({ length: value.length + 1 }, (_, index) => index);
  if (isLongest) lengths.reverse();
  const matcher = globMatcher(pattern);
  for (const length of lengths) {
    const piece = isPrefix ? value.slice(0, length) : value.slice(value.length - length);
    if (matcher.test(piece)) return isPrefix ? value.slice(length) : value.slice(0, value.length - length);
  }
  return value;
}

const globMatcher = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 's');

/** a{b,c}d becomes "abd acd", and {1..3} becomes "1 2 3". */
function expandBraces(word) {
  for (const [index, part] of word.parts.entries()) {
    if (part.type !== 'text' || part.quoted) continue;
    const match = /\{([^{}]*,[^{}]*|-?\d+\.\.-?\d+|[a-z]\.\.[a-z])\}/.exec(part.value);
    if (!match) continue;
    const before = part.value.slice(0, match.index);
    const after = part.value.slice(match.index + match[0].length);
    return braceValues(match[1]).flatMap((value) => expandBraces({
      parts: [
        ...word.parts.slice(0, index),
        { ...part, value: before + value + after },
        ...word.parts.slice(index + 1),
      ],
    }));
  }
  return [word];
}

function braceValues(source) {
  const range = /^(.+)\.\.(.+)$/.exec(source);
  if (!range) return source.split(',');
  const isNumber = /\d/.test(range[1]);
  const [from, to] = range.slice(1).map((value) => (isNumber ? Number(value) : value.codePointAt(0)));
  const count = Math.min(Math.abs(to - from) + 1, 1000);
  return Array.from({ length: count }, (_, index) => {
    const value = from + Math.sign(to - from) * index;
    return isNumber ? String(value) : String.fromCodePoint(value);
  });
}
