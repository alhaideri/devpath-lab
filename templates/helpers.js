import { html } from '../site/assets/js/lib/html.js';
import { highlight } from '../site/assets/js/lib/highlight.js';
import { hasPreview } from '../scripts/content.js';

export const LEVELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
export const LANGUAGES = { html: 'HTML', css: 'CSS', php: 'PHP', bash: 'Bash' };

export const plural = (count, singular, many = `${singular}s`) => `${count} ${count === 1 ? singular : many}`;

/** Links relative to the page, so the site works in any folder and on any domain. */
export function createLinks(path, base = null) {
  const depth = path.split('/').length - 2;
  const root = base ?? ('../'.repeat(depth) || './');
  const link = (target) => root + target.replace(/^\//, '');
  return { path, url: link, asset: (file) => link(`/assets/${file}`) };
}

export const icon = (page, name) => html`<svg class="icon" aria-hidden="true"><use href="${page.asset(`img/icons.svg#${name}`)}"></use></svg>`;

const LETTERS = { html: 'H', css: 'C', php: 'P', linux: 'L' };

/** The round, coloured sign of a learning path. */
export const sign = (track) => html`<span class="sign line-${track}" aria-hidden="true">${LETTERS[track]}</span>`;

/** A code example with a copy button and, where it makes sense, a link to the playground. */
export function codeBlock(page, code, { load = null } = {}) {
  return html`<figure class="code">
  <figcaption>
    <span class="code-title">${code.title ?? LANGUAGES[code.lang]}</span>
    ${load && hasPreview(code) && html`<a href="${page.url(`/playground/?load=${load}`)}">Open in playground</a>`}
    <button type="button" data-copy>Copy</button>
  </figcaption>
  <pre tabindex="0" role="region" aria-label="${code.title ?? 'Code example'}"><code>${highlight(code.source, code.lang)}</code></pre>
  ${code.output && html`<div class="code-output"><span>Output</span><pre><samp>${code.output}</samp></pre></div>`}
</figure>`;
}

/** Data for a script on this page. JSON cannot end the element, because < is replaced. */
export function pageData(data) {
  return JSON.stringify(data).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}
