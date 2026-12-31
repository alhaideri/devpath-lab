/*
 * Copies site/ to dist/ and fills in the parts that all pages share.
 * A page asks for a part with <!-- include: partials/header.html -->.
 * Usage: npm run build
 */
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** All pages in site/, as names like "learn/css/grid/index.html". */
export const pageNames = () => readdirSync(join(ROOT, 'site'), { recursive: true })
  .map((name) => name.replaceAll('\\', '/')).filter((name) => name.endsWith('.html')).sort();

/** Mark the links in the sidebar that lead to this page ("page") or to the section it is in ("true"). */
function markCurrent(header, address) {
  const [sidebar, ...rest] = header.split('</nav>');
  const marked = sidebar.replace(/<a href="\{\{root\}\}([^"]+)"/g, (link, target) => {
    if (target === address) return `${link} aria-current="page"`;
    return target !== 'learn/' && address.startsWith(target) ? `${link} aria-current="true"` : link;
  });
  return [marked, ...rest].join('</nav>');
}

/** The finished HTML of a page. */
export function renderPage(name) {
  const source = readFileSync(join(ROOT, 'site', name), 'utf8');
  const [, root] = /<body[^>]* data-root="([^"]+)"/.exec(source);

  return source.replace(/^( *)(.*)<!-- include: (\S+) -->/gm, (_, indent, before, file) => {
    const part = readFileSync(join(ROOT, file), 'utf8').trimEnd();
    // Data for a script. JSON cannot end the script element, because < is replaced.
    if (file.endsWith('.json')) return indent + before + JSON.stringify(JSON.parse(part)).replaceAll('<', '\\u003c');
    const isHeader = file.endsWith('/header.html');
    return (isHeader ? markCurrent(part, name.replace(/index\.html$/, '')) : part)
      .replaceAll('{{root}}', root)
      .replace(/^(?=.)/gm, indent);
  });
}

export function build() {
  const target = join(ROOT, 'dist');
  rmSync(target, { recursive: true, force: true });
  cpSync(join(ROOT, 'site'), target, { recursive: true });
  const names = pageNames();
  for (const name of names) writeFileSync(join(target, name), renderPage(name));
  return names.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Built ${build()} pages`);
