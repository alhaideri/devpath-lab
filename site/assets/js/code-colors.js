import { highlight } from './lib/highlight.js';

/*
 * Pages contain code as plain text, for example <code class="language-css">. This adds the colours.
 * PHP exercises have select elements in their code. These are taken out while the text is read and
 * then put back, so strings and comments around them are still recognised.
 */
export function colorCode(root = document) {
  for (const code of root.querySelectorAll('code[class^="language-"]')) {
    const selects = [...code.querySelectorAll('select')];
    selects.forEach((select, index) => select.replaceWith(`SLOT${index}X`));
    code.innerHTML = highlight(code.textContent, code.className.replace('language-', ''))
      .replace(/(?:<span class="t-\w+">)?SLOT\d+X(?:<\/span>)?/g, '<slot></slot>');
    code.querySelectorAll('slot').forEach((slot, index) => slot.replaceWith(selects[index]));
  }
}
