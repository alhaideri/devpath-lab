import { highlight } from './lib/highlight.js';

/*
 * A small code editor: a textarea with transparent text above a highlighted copy of the same text.
 * The textarea stays a normal form field, so undo, selection, spelling tools and screen readers work.
 */

const INDENT = '  ';

/** insertText keeps the undo history. Browsers without it get the plain replacement. */
function insert(area, text) {
  if (!document.execCommand('insertText', false, text)) {
    area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end');
    area.dispatchEvent(new Event('input'));
  }
}

/** Add or remove one level of indentation on all selected lines. */
function indentLines(area, isOutdent) {
  const { value, selectionStart, selectionEnd } = area;
  const start = value.lastIndexOf('\n', selectionStart - 1) + 1;
  const lines = value.slice(start, selectionEnd).split('\n');
  const changed = lines.map((line) => (isOutdent ? line.replace(/^ {1,2}/, '') : INDENT + line)).join('\n');
  if (changed === lines.join('\n')) return;
  area.setSelectionRange(start, selectionEnd);
  insert(area, changed);
  area.setSelectionRange(start, start + changed.length);
}

function createEditor(element, onChange) {
  const { editor: language } = element.dataset;
  const area = element.querySelector('textarea');
  const copy = element.querySelector('pre');
  const code = copy.querySelector('code');
  let canLeave = false;

  const draw = () => {
    // The extra line break keeps an empty last line as high as in the textarea.
    code.innerHTML = `${highlight(area.value, language)}\n`;
  };
  const scroll = () => copy.scrollTo(area.scrollLeft, area.scrollTop);

  area.addEventListener('input', () => {
    draw();
    scroll();
    onChange();
  });
  area.addEventListener('scroll', scroll);
  area.addEventListener('blur', () => { canLeave = false; });
  area.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      canLeave = true;
      return;
    }
    if (event.key === 'Tab' && !canLeave && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      const hasLines = area.value.slice(area.selectionStart, area.selectionEnd).includes('\n');
      if (event.shiftKey || hasLines) indentLines(area, event.shiftKey);
      else insert(area, INDENT);
    }
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.isComposing) {
      event.preventDefault();
      const line = area.value.slice(area.value.lastIndexOf('\n', area.selectionStart - 1) + 1, area.selectionStart);
      insert(area, `\n${/^ */.exec(line)[0]}${/\{\s*$/.test(line) ? INDENT : ''}`);
    }
    if (event.key !== 'Shift' && event.key !== 'Tab') canLeave = false;
  });

  return {
    get value() { return area.value; },
    set value(text) {
      area.value = text;
      area.scrollTo(0, 0);
      draw();
      scroll();
    },
  };
}

/** One document from the two editors. */
export function buildDocument({ html, css }) {
  const style = `<style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>`;
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, () => `${style}\n</head>`);
  if (/<html[\s>]|<!doctype/i.test(html)) return `${html}\n${style}`;
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>My page</title>\n${style}\n</head>\n<body>\n${html}\n</body>\n</html>\n`;
}

/**
 * Both editors and the preview.
 * The frame is sandboxed without scripts. It keeps this site's origin only so that challenges can
 * read the finished page. The content security policy of the site applies inside it as well.
 */
export function createWorkspace(root, onChange = () => {}) {
  const frame = root.querySelector('iframe');
  const size = root.querySelector('.preview-size');
  let timer = null;

  const render = () => {
    clearTimeout(timer);
    return new Promise((resolve) => {
      frame.addEventListener('load', () => {
        // A link would replace the preview with a page that the sandbox blocks.
        frame.contentDocument?.addEventListener('click', (event) => {
          const link = event.target.closest?.('a[href]');
          if (link && !link.getAttribute('href').startsWith('#')) event.preventDefault();
        });
        resolve(frame.contentDocument);
      }, { once: true });
      frame.srcdoc = buildDocument(editors);
    });
  };
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(render, 250);
    onChange();
  };
  const parts = Object.fromEntries([...root.querySelectorAll('[data-editor]')]
    .map((element) => [element.dataset.editor, createEditor(element, changed)]));
  const editors = {
    get html() { return parts.html.value; },
    get css() { return parts.css.value; },
  };

  new ResizeObserver(() => { size.textContent = `${frame.clientWidth} px wide`; }).observe(frame);

  return {
    frame,
    render,
    getCode: () => ({ html: editors.html, css: editors.css }),
    setCode({ html, css }) {
      parts.html.value = html;
      parts.css.value = css;
      return render();
    },
  };
}
