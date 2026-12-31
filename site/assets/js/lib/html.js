/* Safe HTML from template literals. Used by the build script and in the browser. */

class SafeHtml {
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);

/** Mark a string as HTML that needs no escaping. */
export const raw = (value) => new SafeHtml(value);

function render(value) {
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(value);
}

/**
 * html`<p>${text}</p>` escapes every value, except results of html`` and raw().
 * Arrays are joined. null, undefined and false disappear, so html`${condition && ...}` works.
 */
export function html(strings, ...values) {
  return new SafeHtml(strings.reduce((result, part, index) => result + render(values[index - 1]) + part));
}
