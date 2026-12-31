/*
 * A small syntax highlighter for the four languages of the site.
 *
 * Each language is a list of named patterns, tried in order at every position.
 * The result is HTML, in which all text is escaped.
 */

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

const escapeHtml = (text) => text.replace(/[&<>]/g, (character) => ENTITIES[character]);

const PHP = {
  comment: /\/\*[\s\S]*?\*\/|\/\/[^\n]*|#(?!\[)[^\n]*/,
  string: /'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"/,
  tag: /<\?php|<\?=|\?>/,
  variable: /\$\w+/,
  keyword: /\b(?:abstract|and|array|as|bool|break|case|catch|class|const|continue|declare|default|do|echo|else|elseif|enum|exit|extends|false|final|finally|float|fn|for|foreach|function|if|implements|instanceof|int|interface|isset|match|mixed|namespace|new|null|or|print|private|protected|public|readonly|require|return|self|static|strict_types|string|switch|throw|true|try|unset|use|void|while|yield)\b/,
  function: /\b[a-zA-Z_]\w*(?=\()/,
  type: /\b[A-Z]\w*\b/,
  number: /\b\d[\d_]*(?:\.\d+)?\b/,
};

const CSS = {
  comment: /\/\*[\s\S]*?\*\//,
  string: /'[^'\n]*'|"[^"\n]*"/,
  keyword: /@[\w-]+|!important/,
  selector: /(?<![\w-])[.#&*:[a-zA-Z][^{};@/]*?(?=\s*\{)/,
  property: /(?<![\w-])-{0,2}[a-zA-Z][\w-]*(?=\s*:)/,
  number: /#[0-9a-fA-F]{3,8}\b|-?(?:\d*\.)?\d+(?:%|[a-z]+)?/,
  function: /[\w-]+(?=\()/,
  variable: /--[\w-]+/,
};

const BASH = {
  comment: /(?<=^|\s)#[^\n]*/,
  string: /'[^']*'|"(?:\\[\s\S]|[^"\\])*"/,
  variable: /\$\{[^}]*\}|\$[\w?@#*!]+|\b[A-Za-z_]\w*(?==)/,
  keyword: /(?<![\w./-])(?:if|then|else|elif|fi|for|in|while|until|do|done|case|esac|function|return|local|exit|set|trap)(?![\w./-])/,
  flag: /(?<=\s)--?[a-zA-Z][\w-]*/,
  function: /(?:(?<=^|\n)[ \t]*|(?<=[|] )|(?<=&& )|(?<=\$\()|(?<=sudo ))[a-z][\w.-]*(?=\s|$)/,
  number: /(?<![\w./-])\d+(?![\w./-])/,
};

const HTML = {
  comment: /<!--[\s\S]*?-->/,
  keyword: /<![dD][oO][cC][^>]*>/,
  style: /(?<=<style>)[\s\S]*?(?=<\/style>)/,
  element: /<\/?[a-zA-Z][^<>]*>?/,
};

const ELEMENT = {
  tag: /^<\/?[\w-]+|\/?>$/,
  string: /"[^"]*"|'[^']*'/,
  property: /[\w:-]+/,
};

const span = (type, text) => `<span class="t-${type}">${escapeHtml(text)}</span>`;

const compiled = new Map();

function tokenize(code, rules, render = span) {
  if (!compiled.has(rules)) {
    const source = Object.entries(rules).map(([name, rule]) => `(?<${name}>${rule.source})`).join('|');
    compiled.set(rules, new RegExp(source, 'g'));
  }
  let result = '';
  let position = 0;
  for (const match of code.matchAll(compiled.get(rules))) {
    if (match[0] === '') continue;
    const type = Object.keys(match.groups).find((name) => match.groups[name] !== undefined);
    result += escapeHtml(code.slice(position, match.index)) + render(type, match[0]);
    position = match.index + match[0].length;
  }
  return result + escapeHtml(code.slice(position));
}

const highlightHtml = (code) => tokenize(code, HTML, (type, text) => {
  if (type === 'style') return tokenize(text, CSS);
  if (type === 'element') return tokenize(text, ELEMENT);
  return span(type, text);
});

/** Files that mix PHP and HTML are split at the PHP tags first. */
const highlightPhp = (code) => (code.includes('<?')
  ? code
    .split(/(<\?(?:php|=)[\s\S]*?(?:\?>|$))/)
    .map((part, index) => (index % 2 ? tokenize(part, PHP) : highlightHtml(part)))
    .join('')
  : tokenize(code, PHP));

/** In a terminal session, only lines that start with "$ " are commands. The rest is output. */
function highlightBash(code) {
  if (!/^\$ /m.test(code)) return tokenize(code, BASH);
  return code.split('\n').map((line) => {
    if (line.startsWith('$ ')) return `<span class="t-prompt">$ </span>${tokenize(line.slice(2), BASH)}`;
    return line.startsWith('#') ? span('comment', line) : span('output', line);
  }).join('\n');
}

const LANGUAGES = {
  php: highlightPhp,
  html: highlightHtml,
  css: (code) => tokenize(code, CSS),
  bash: highlightBash,
};

export const highlight = (code, language) => (LANGUAGES[language] ?? escapeHtml)(code);
