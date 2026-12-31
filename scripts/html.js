/*
 * A small HTML reader for the tests and tools of this project. It expects valid HTML in which every
 * element that needs an end tag has one, which tests/site.test.js also checks.
 * The website itself never uses this file.
 */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const TOKEN = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-z][\w-]*)\s*>|<([a-z][\w-]*)((?:\s+[^\s"'<>/=]+(?:="[^"]*")?)*)\s*(\/?)>/gi;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name]);

class Element {
  constructor(tag, attributes = {}) {
    this.tag = tag;
    this.attributes = attributes;
    this.children = [];
  }

  /** The text of this element and everything in it. */
  get text() {
    return this.children.map((child) => (typeof child === 'string' ? child : child.text)).join('');
  }

  /** The same with line breaks and repeated spaces collapsed, like a browser shows it. */
  get line() {
    return this.text.replace(/\s+/g, ' ').trim();
  }

  has(name) {
    return Object.hasOwn(this.attributes, name);
  }

  hasClass(name) {
    return (this.attributes.class ?? '').split(' ').includes(name);
  }

  /** All elements inside this one that match "tag", ".class", "#id" or "[attribute]". */
  all(query) {
    const test = {
      '.': (element) => element.hasClass(query.slice(1)),
      '#': (element) => element.attributes.id === query.slice(1),
      '[': (element) => element.has(query.slice(1, -1)),
    }[query[0]] ?? ((element) => element.tag === query);
    return this.children.filter((child) => child instanceof Element)
      .flatMap((child) => [...(test(child) ? [child] : []), ...child.all(query)]);
  }

  first(query) {
    return this.all(query)[0];
  }
}

/** Read a document. Throws if an end tag is missing or in the wrong place. */
export function parseHtml(source) {
  const root = new Element('#document');
  const open = [root];
  let position = 0;
  const addText = (end) => {
    if (end > position) open.at(-1).children.push(decode(source.slice(position, end)));
  };

  for (const match of source.matchAll(TOKEN)) {
    if (match.index < position) continue; // Inside a script
    addText(match.index);
    position = match.index + match[0].length;
    const [, endTag, startTag, attributes, isClosed] = match;
    if (endTag) {
      const { tag } = open.pop();
      if (tag !== endTag.toLowerCase()) throw new Error(`</${endTag}> closes <${tag}>`);
    } else if (startTag) {
      const element = new Element(startTag.toLowerCase(), Object.fromEntries(
        [...attributes.matchAll(/([^\s"'<>/=]+)(?:="([^"]*)")?/g)].map(([, name, value = '']) => [name, decode(value)]),
      ));
      open.at(-1).children.push(element);
      if (isClosed || VOID.has(element.tag)) continue;
      open.push(element);
      if (element.tag === 'script') {
        const end = source.indexOf('</script>', position);
        element.children.push(source.slice(position, end));
        position = end;
      }
    }
  }
  addText(source.length);
  if (open.length > 1) throw new Error(`<${open.at(-1).tag}> has no end tag`);
  return root;
}
