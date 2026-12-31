/* An in-memory file system with permissions. It has no connection to the real computer. */

export const USER = 'learner';
export const HOME = `/home/${USER}`;

export class FileError extends Error {}

const missing = 'No such file or directory';

export const createFile = (content = '', options = {}) => ({
  type: 'file', content, mode: 0o644, owner: USER, mtime: new Date(), ...options,
});

export const createDir = (children = {}, options = {}) => ({
  type: 'dir', children: new Map(Object.entries(children)), mode: 0o755, owner: USER, mtime: new Date(), ...options,
});

export function cloneNode(node) {
  return node.type === 'dir'
    ? { ...node, children: new Map([...node.children].map(([name, child]) => [name, cloneNode(child)])) }
    : { ...node };
}

export function modeString(node) {
  const letters = 'rwxrwxrwx';
  const bits = [...letters].map((letter, index) => (node.mode & (1 << (8 - index)) ? letter : '-')).join('');
  return (node.type === 'dir' ? 'd' : '-') + bits;
}

export class FileSystem {
  constructor(root) {
    this.root = root;
    /** Root may do anything. The shell sets this while a sudo command runs. */
    this.isRoot = false;
  }

  /** An absolute path without ".", ".." and double slashes. */
  resolve(path, cwd = '/') {
    const parts = [];
    for (const part of (path.startsWith('/') ? path : `${cwd}/${path}`).split('/')) {
      if (part === '..') parts.pop();
      else if (part !== '' && part !== '.') parts.push(part);
    }
    return `/${parts.join('/')}`;
  }

  can(node, permission) {
    if (this.isRoot) return true;
    const bit = { r: 4, w: 2, x: 1 }[permission];
    return Boolean((node.owner === USER ? node.mode >> 6 : node.mode) & bit);
  }

  /** The node at an absolute path, or null. */
  get(path) {
    let node = this.root;
    for (const name of path.split('/').filter(Boolean)) {
      if (node.type !== 'dir') return null;
      if (!this.can(node, 'x')) throw new FileError('Permission denied');
      node = node.children.get(name);
      if (!node) return null;
    }
    return node;
  }

  need(path) {
    const node = this.get(path);
    if (!node) throw new FileError(missing);
    return node;
  }

  /** The parent directory and the last name of a path. */
  parent(path) {
    const index = path.lastIndexOf('/');
    const directory = this.need(path.slice(0, index) || '/');
    if (directory.type !== 'dir') throw new FileError('Not a directory');
    return [directory, path.slice(index + 1)];
  }

  put(path, node) {
    const [directory, name] = this.parent(path);
    if (!this.can(directory, 'w')) throw new FileError('Permission denied');
    directory.children.set(name, node);
  }

  read(path) {
    if (path === '/dev/null') return '';
    const node = this.need(path);
    if (node.type === 'dir') throw new FileError('Is a directory');
    if (!this.can(node, 'r')) throw new FileError('Permission denied');
    return node.content;
  }

  write(path, content, append = false) {
    if (path === '/dev/null') return;
    const node = this.get(path);
    if (!node) {
      this.put(path, createFile(content, { owner: this.isRoot ? 'root' : USER }));
      return;
    }
    if (node.type === 'dir') throw new FileError('Is a directory');
    if (!this.can(node, 'w')) throw new FileError('Permission denied');
    node.content = append ? node.content + content : content;
    node.mtime = new Date();
  }

  remove(path) {
    const [directory, name] = this.parent(path);
    if (!directory.children.has(name)) throw new FileError(missing);
    if (!this.can(directory, 'w')) throw new FileError('Permission denied');
    directory.children.delete(name);
  }

  /** Call visit(path, node) for a node and everything below it. */
  walk(path, visit, node = this.need(path)) {
    visit(path, node);
    if (node.type !== 'dir') return;
    for (const name of [...node.children.keys()].sort()) {
      this.walk(`${path === '/' ? '' : path}/${name}`, visit, node.children.get(name));
    }
  }

  /** Replace wildcards with matching paths. The pattern escapes literal characters with a backslash. */
  glob(pattern, cwd) {
    const absolute = pattern.startsWith('/');
    let matches = [{ path: absolute ? '/' : cwd, shown: absolute ? '/' : '' }];
    const parts = pattern.split('/').filter((part) => part !== '');
    parts.forEach((part, index) => {
      const isLast = index === parts.length - 1;
      matches = matches.flatMap(({ path, shown }) => {
        const join = (name) => ({ path: this.resolve(name, path), shown: `${shown}${name}${isLast ? '' : '/'}` });
        if (!/(?<!\\)[*?[]/.test(part)) {
          const name = part.replace(/\\(.)/g, '$1');
          return this.get(this.resolve(name, path)) ? [join(name)] : [];
        }
        const node = this.get(path);
        if (node?.type !== 'dir') return [];
        const matcher = globToRegExp(part);
        return [...node.children.keys()].sort()
          .filter((name) => matcher.test(name) && (part.startsWith('.') || !name.startsWith('.')))
          .map(join);
      });
    });
    return matches.map(({ shown }) => shown);
  }
}

export function globToRegExp(pattern) {
  const source = pattern.replace(/\\(.)|\*|\?|\[!|\[(?![^\]]+\])|[.+^${}()|]/g, (match, escaped) => {
    if (escaped) return escaped.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    return { '*': '.*', '?': '.', '[!': '[^' }[match] ?? `\\${match}`;
  });
  return new RegExp(`^${source}$`, 's');
}
