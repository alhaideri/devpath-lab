import { escapeHtml, raw } from './html.js';

/** `code` and **bold** inside a line. Everything is escaped before markup is added. */
export function inline(text) {
  const parts = text.split(/(`[^`]+`)/).map((part) => (
    /^`[^`]+`$/.test(part)
      ? `<code>${escapeHtml(part.slice(1, -1))}</code>`
      : escapeHtml(part).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  ));
  return raw(parts.join(''));
}

/** The same without any markup, for attributes and plain text. */
export const plain = (text) => text.replace(/`([^`]+)`/g, '$1').replace(/\*\*(.+?)\*\*/g, '$1');

/** Paragraphs and "- " lists, separated by empty lines. */
export function blocks(text) {
  return raw(text.trim().split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n').map((line) => line.trim());
    return lines.every((line) => line.startsWith('- '))
      ? `<ul>${lines.map((line) => `<li>${inline(line.slice(2))}</li>`).join('')}</ul>`
      : `<p>${inline(lines.join(' '))}</p>`;
  }).join(''));
}
