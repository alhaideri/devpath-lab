import { Shell } from './shell/shell.js';

/* The visible part of the terminal: input, history, completion and output. */

const MAX_ENTRIES = 400;

const element = (tag, className, text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

export class Terminal {
  /** @param {{ onCommand?: (shell: Shell, line: string, result: object) => void, intro?: string }} options */
  constructor(root, { onCommand = () => {}, onReset = () => {}, intro = 'Type "help" to see all commands.' } = {}) {
    this.root = root;
    this.onCommand = onCommand;
    this.onReset = onReset;
    this.intro = intro;
    this.screen = root.querySelector('.terminal-screen');
    this.input = root.querySelector('input');
    this.prompt = root.querySelector('.terminal-prompt');
    this.shell = new Shell({ onEdit: (...args) => this.openEditor(...args) });

    root.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.submit(this.input.value);
      this.input.value = '';
    });
    root.querySelector('[data-terminal-reset]').addEventListener('click', () => {
      this.reset();
      this.onReset();
      this.input.focus();
    });
    this.input.addEventListener('keydown', (event) => this.handleKey(event));
    this.input.addEventListener('paste', (event) => this.handlePaste(event));
    // A click anywhere leads to the input, unless text is being selected.
    root.addEventListener('click', (event) => {
      if (getSelection().isCollapsed && !event.target.closest('button')) this.input.focus({ preventScroll: true });
    });
    this.reset();
  }

  reset() {
    this.shell.reset();
    this.pending = [];
    this.position = null;
    this.canLeave = false;
    this.screen.replaceChildren();
    this.input.value = '';
    this.print(this.intro, 'terminal-hint');
    this.showPrompt();
  }

  showPrompt() {
    this.prompt.textContent = this.pending.length ? '>' : `${this.shell.shortPath}$`;
  }

  print(text, className = '') {
    this.screen.append(element('div', className, text));
    this.trim();
  }

  trim() {
    while (this.screen.children.length > MAX_ENTRIES) this.screen.firstElementChild.remove();
    this.screen.scrollTop = this.screen.scrollHeight;
  }

  /** Run a line and show it with its output. An unfinished command waits for more lines. */
  submit(line) {
    const entry = element('div', 'terminal-entry');
    entry.append(element('span', 'terminal-prompt', this.prompt.textContent), ` ${line}\n`);
    const source = [...this.pending, line].join('\n');
    const result = this.shell.run(source);

    this.position = null;
    if (result.incomplete) {
      this.pending.push(line);
    } else {
      this.pending = [];
      for (const { text, isError } of result.output) entry.append(element('span', isError ? 'terminal-error' : '', text));
    }
    if (this.shell.clearRequested) this.screen.replaceChildren();
    else this.screen.append(entry);
    this.trim();
    this.showPrompt();
    if (!result.incomplete) this.onCommand(this.shell, source, result);
  }

  handlePaste(event) {
    const text = event.clipboardData.getData('text').replace(/\r/g, '');
    if (!text.includes('\n')) return;
    event.preventDefault();
    // Several lines arrive like typed lines. The last one waits for Enter unless it is complete.
    const lines = (this.input.value + text).split('\n').map((line) => line.replace(/^\$ /, ''));
    this.input.value = lines.pop();
    for (const line of lines) this.submit(line);
  }

  handleKey(event) {
    const { key } = event;
    const wasLeaving = this.canLeave;
    if (key !== 'Shift') this.canLeave = key === 'Escape';

    if (key === 'Tab' && !event.shiftKey && !wasLeaving) {
      event.preventDefault();
      this.complete();
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      this.browseHistory(key === 'ArrowUp' ? -1 : 1);
    } else if (event.ctrlKey && key === 'l') {
      event.preventDefault();
      this.screen.replaceChildren();
    } else if (event.ctrlKey && key === 'c' && this.input.selectionStart === this.input.selectionEnd) {
      event.preventDefault();
      this.print(`${this.prompt.textContent} ${this.input.value}^C`);
      this.pending = [];
      this.input.value = '';
      this.showPrompt();
    }
  }

  browseHistory(step) {
    const { history } = this.shell;
    const position = Math.min(Math.max((this.position ?? history.length) + step, 0), history.length);
    this.position = position;
    this.input.value = history[position] ?? '';
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
  }

  complete() {
    const end = this.input.selectionStart;
    const before = this.input.value.slice(0, end);
    const { word, matches } = this.shell.complete(before);
    if (!matches.length) return;
    let common = matches[0];
    while (!matches.every((match) => match.startsWith(common))) common = common.slice(0, -1);
    if (common.length > word.length) {
      this.input.value = before.slice(0, end - word.length) + common + this.input.value.slice(end);
      const position = end - word.length + common.length;
      this.input.setSelectionRange(position, position);
    } else if (matches.length > 1) {
      this.print(matches.map((match) => match.trim()).join('  '), 'terminal-hint');
    }
  }

  openEditor(name, content, save) {
    const dialog = element('dialog', 'nano');
    const title = element('h2', '', name);
    title.id = 'nano-title';
    dialog.setAttribute('aria-labelledby', title.id);
    const area = element('textarea', '');
    area.value = content;
    area.spellcheck = false;
    area.setAttribute('aria-label', `Content of ${name}`);
    const form = element('form', '');
    form.method = 'dialog';
    const cancel = element('button', 'button button-line', 'Close without saving');
    cancel.value = 'cancel';
    const submit = element('button', 'button', 'Save');
    submit.value = 'save';
    form.append(cancel, submit);
    dialog.append(title, area, form);
    document.body.append(dialog);

    dialog.addEventListener('close', () => {
      dialog.remove();
      if (dialog.returnValue === 'save') {
        try {
          save(area.value);
          this.print(`Saved ${name}`, 'terminal-hint');
        } catch (error) {
          this.print(`nano: ${name}: ${error.message}`, 'terminal-error');
        }
        this.onCommand(this.shell, '', { output: [], exitCode: 0 });
      }
      this.input.focus();
    });
    dialog.showModal();
    area.focus();
  }
}
