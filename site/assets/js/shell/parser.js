/*
 * Turns a line or a script into a tree of commands.
 *
 * A word is a list of parts: { type: 'text' | 'variable' | 'command' | 'arithmetic', quoted, ... }.
 * The interpreter expands these parts when the command runs.
 */

export class SyntaxProblem extends Error {
  constructor(message, incomplete = false) {
    super(message);
    this.incomplete = incomplete;
  }
}

const OPERATORS = ['&&', '||', ';;', '2>&1', '1>&2', '>&2', '2>>', '&>', '2>', '>>', '1>', '>', '<', '|', ';', '&', '(', ')', '\n'];

/** Position after the closing parenthesis that belongs to the opening one before start. */
function findClosing(source, start) {
  let depth = 1;
  for (let i = start; i < source.length; i += 1) {
    const character = source[i];
    if (character === '\\') i += 1;
    else if (character === "'") {
      i = source.indexOf("'", i + 1);
      if (i === -1) break;
    } else if (character === '(') depth += 1;
    else if (character === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new SyntaxProblem('unexpected end of file while looking for `)\'', true);
}

/** Read a $ expression. Returns the part and the position after it. */
function readDollar(source, start, quoted) {
  const next = source[start + 1];
  if (next === '(' && source[start + 2] === '(') {
    const end = findClosing(source, start + 3);
    return [{ type: 'arithmetic', source: source.slice(start + 3, end), quoted }, end + 2];
  }
  if (next === '(') {
    const end = findClosing(source, start + 2);
    return [{ type: 'command', source: source.slice(start + 2, end), quoted }, end + 1];
  }
  if (next === '{') {
    const end = source.indexOf('}', start);
    if (end === -1) throw new SyntaxProblem('unexpected end of file while looking for `}\'', true);
    const match = /^(#?)(\w+|[@*#?!$])(?:(:?[-=?+]|##?|%%?)([\s\S]*))?$/.exec(source.slice(start + 2, end));
    if (!match) throw new SyntaxProblem(`${source.slice(start, end + 1)}: bad substitution`);
    const [, length, name, operator, argument] = match;
    return [{ type: 'variable', name, length: length === '#', operator, argument, quoted }, end + 1];
  }
  const match = /^\$(\w+|[@*#?!$])/.exec(source.slice(start));
  if (!match) return [{ type: 'text', value: '$', quoted }, start + 1];
  const name = /^\d/.test(match[1]) ? match[1][0] : match[1];
  return [{ type: 'variable', name, quoted }, start + 1 + name.length];
}

/** The parts inside double quotes. */
export function readQuoted(source, start, end = '"') {
  const parts = [];
  let text = '';
  let i = start;
  const flush = () => {
    if (text !== '') parts.push({ type: 'text', value: text, quoted: true });
    text = '';
  };
  while (i < source.length && source[i] !== end) {
    if (source[i] === '\\' && /[$`"\\\n]/.test(source[i + 1] ?? '')) {
      if (source[i + 1] !== '\n') text += source[i + 1];
      i += 2;
    } else if (source[i] === '$') {
      flush();
      const [part, next] = readDollar(source, i, true);
      parts.push(part);
      i = next;
    } else {
      text += source[i];
      i += 1;
    }
  }
  flush();
  if (parts.length === 0) parts.push({ type: 'text', value: '', quoted: true });
  return [parts, i];
}

function tokenize(source) {
  const tokens = [];
  let word = null;
  let i = 0;
  const add = (part) => {
    word ??= { type: 'word', parts: [] };
    const last = word.parts.at(-1);
    if (part.type === 'text' && last?.type === 'text' && last.quoted === part.quoted) last.value += part.value;
    else word.parts.push(part);
  };
  const flush = () => {
    if (word) tokens.push(word);
    word = null;
  };

  while (i < source.length) {
    const character = source[i];
    if (character === ' ' || character === '\t') {
      flush();
      i += 1;
    } else if (character === '#' && !word) {
      while (i < source.length && source[i] !== '\n') i += 1;
    } else if (character === '\\') {
      if (source[i + 1] === undefined) throw new SyntaxProblem('unexpected end of file', true);
      if (source[i + 1] !== '\n') add({ type: 'text', value: source[i + 1], quoted: true });
      i += 2;
    } else if (character === "'") {
      const end = source.indexOf("'", i + 1);
      if (end === -1) throw new SyntaxProblem("unexpected end of file while looking for `''", true);
      add({ type: 'text', value: source.slice(i + 1, end), quoted: true });
      i = end + 1;
    } else if (character === '"') {
      const [parts, end] = readQuoted(source, i + 1);
      if (source[end] !== '"') throw new SyntaxProblem('unexpected end of file while looking for `"\'', true);
      word ??= { type: 'word', parts: [] };
      word.parts.push(...parts);
      i = end + 1;
    } else if (character === '$') {
      const [part, next] = readDollar(source, i, false);
      add(part);
      i = next;
    } else if (character === '`') {
      const end = source.indexOf('`', i + 1);
      if (end === -1) throw new SyntaxProblem('unexpected end of file while looking for ``\'', true);
      add({ type: 'command', source: source.slice(i + 1, end), quoted: false });
      i = end + 1;
    } else {
      const operator = OPERATORS.find((item) => source.startsWith(item, i) && !(word && /^\d/.test(item)));
      if (operator) {
        flush();
        tokens.push({ type: 'operator', value: operator });
        i += operator.length;
      } else {
        add({ type: 'text', value: character, quoted: false });
        i += 1;
      }
    }
  }
  flush();
  return tokens;
}

/** The text of a word that is one plain, unquoted piece. Only such words can be keywords. */
const plainText = (token) => (
  token?.type === 'word' && token.parts.length === 1 && token.parts[0].type === 'text' && !token.parts[0].quoted
    ? token.parts[0].value
    : null
);

const REDIRECTS = {
  '>': [1, 'write'], '1>': [1, 'write'], '>>': [1, 'append'], '2>': [2, 'write'], '2>>': [2, 'append'], '<': [0, 'read'], '&>': ['both', 'write'],
};
const DUPLICATES = { '2>&1': [2, 1], '>&2': [1, 2], '1>&2': [1, 2] };

export function parse(source) {
  const tokens = tokenize(source);
  let position = 0;

  const peek = () => tokens[position];
  const isOperator = (...values) => peek()?.type === 'operator' && values.includes(peek().value);
  const isKeyword = (...values) => values.includes(plainText(peek()));
  const unexpected = () => (peek()
    ? new SyntaxProblem(`syntax error near unexpected token \`${peek().value === '\n' ? 'newline' : peek().value ?? plainText(peek())}'`)
    : new SyntaxProblem('syntax error: unexpected end of file', true));
  const skipLines = () => {
    while (isOperator('\n')) position += 1;
  };
  const expectKeyword = (value) => {
    if (!isKeyword(value)) throw unexpected();
    position += 1;
  };

  function list(...endings) {
    const items = [];
    for (;;) {
      while (isOperator('\n', ';')) position += 1;
      if (!peek() || isKeyword(...endings) || isOperator(')')) break;
      items.push(andOr());
      if (isOperator('&')) {
        items.at(-1).background = true;
        position += 1;
      } else if (!isOperator(';', '\n') && peek() && !isKeyword(...endings) && !isOperator(')')) {
        throw unexpected();
      }
    }
    if (endings.length && !peek()) throw unexpected();
    if (endings.length && items.length === 0) throw unexpected();
    return items;
  }

  function andOr() {
    const steps = [{ operator: null, pipeline: pipeline() }];
    while (isOperator('&&', '||')) {
      const operator = peek().value;
      position += 1;
      skipLines();
      steps.push({ operator, pipeline: pipeline() });
    }
    return { steps };
  }

  function pipeline() {
    let negate = false;
    if (isKeyword('!')) {
      negate = true;
      position += 1;
    }
    const commands = [command()];
    while (isOperator('|')) {
      position += 1;
      skipLines();
      commands.push(command());
    }
    return { commands, negate };
  }

  function redirects() {
    const result = [];
    while (peek()?.type === 'operator' && (REDIRECTS[peek().value] || DUPLICATES[peek().value])) {
      const { value } = peek();
      position += 1;
      if (DUPLICATES[value]) {
        const [from, to] = DUPLICATES[value];
        result.push({ from, to });
      } else {
        if (peek()?.type !== 'word') throw unexpected();
        const [stream, mode] = REDIRECTS[value];
        result.push({ stream, mode, target: peek() });
        position += 1;
      }
    }
    return result;
  }

  const block = (node) => ({ ...node, redirects: redirects() });

  function command() {
    if (isOperator('(')) {
      position += 1;
      const body = list();
      if (!isOperator(')')) throw unexpected();
      position += 1;
      return block({ type: 'subshell', body });
    }
    if (isKeyword('{')) {
      position += 1;
      const body = list('}');
      position += 1;
      return block({ type: 'group', body });
    }
    if (isKeyword('if')) return ifCommand();
    if (isKeyword('while', 'until')) {
      const type = plainText(peek());
      position += 1;
      const condition = list('do');
      position += 1;
      const body = list('done');
      position += 1;
      return block({ type: 'while', until: type === 'until', condition, body });
    }
    if (isKeyword('for')) return forCommand();
    if (isKeyword('case', 'select')) throw new SyntaxProblem(`${plainText(peek())}: not supported in this simulator`);
    if (isKeyword('then', 'else', 'elif', 'fi', 'do', 'done', '}')) {
      throw new SyntaxProblem(`syntax error near unexpected token \`${plainText(peek())}'`);
    }
    return simple();
  }

  function ifCommand() {
    const branches = [];
    let otherwise = null;
    do {
      position += 1;
      const condition = list('then');
      position += 1;
      branches.push({ condition, body: list('elif', 'else', 'fi') });
    } while (isKeyword('elif'));
    if (isKeyword('else')) {
      position += 1;
      otherwise = list('fi');
    }
    expectKeyword('fi');
    return block({ type: 'if', branches, otherwise });
  }

  function forCommand() {
    position += 1;
    const name = plainText(peek());
    if (!name || !/^[A-Za-z_]\w*$/.test(name)) throw unexpected();
    position += 1;
    let words = null;
    if (isKeyword('in')) {
      position += 1;
      words = [];
      while (peek()?.type === 'word') {
        words.push(peek());
        position += 1;
      }
    }
    while (isOperator(';', '\n')) position += 1;
    expectKeyword('do');
    const body = list('done');
    position += 1;
    return block({ type: 'for', name, words, body });
  }

  /** Between [[ and ]] operators are part of the test, and values are not split into words. */
  function test() {
    const words = [];
    while (peek() && !isOperator('\n')) {
      const token = peek();
      position += 1;
      words.push(token.type === 'word'
        ? { ...token, parts: token.parts.map((part) => ({ ...part, quoted: true })) }
        : { type: 'word', parts: [{ type: 'text', value: token.value, quoted: true }] });
      if (plainText(token) === ']]') return block({ type: 'simple', assignments: [], words });
    }
    throw unexpected();
  }

  function simple() {
    if (isKeyword('[[')) return test();
    const node = { type: 'simple', assignments: [], words: [], redirects: [] };
    for (;;) {
      const found = redirects();
      node.redirects.push(...found);
      if (peek()?.type !== 'word') break;
      const token = peek();
      position += 1;

      const first = token.parts[0];
      const assignment = node.words.length === 0 && first.type === 'text' && !first.quoted
        ? /^([A-Za-z_]\w*)=/.exec(first.value)
        : null;
      if (assignment) {
        node.assignments.push({
          name: assignment[1],
          word: { type: 'word', parts: [{ ...first, value: first.value.slice(assignment[0].length) }, ...token.parts.slice(1)] },
        });
        continue;
      }
      node.words.push(token);

      if (node.words.length === 1 && isOperator('(') && tokens[position + 1]?.value === ')') {
        const name = plainText(token);
        position += 2;
        skipLines();
        return { type: 'function', name, body: command() };
      }
    }
    if (!node.words.length && !node.assignments.length && !node.redirects.length) throw unexpected();
    return node;
  }

  const result = list();
  if (peek()) throw unexpected();
  return result;
}
