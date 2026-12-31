import { buildDocument, createWorkspace } from '../editor.js';
import { getPreference, setPreference } from '../store.js';
import { readPageData, showToast } from '../ui.js';

// Each example is a list of lines, because JSON has no line breaks in texts.
const snippets = Object.fromEntries(Object.entries(readPageData())
  .map(([id, { html, css }]) => [id, { html: html.join('\n'), css: css.join('\n') }]));
const picker = document.getElementById('snippet');
const widths = document.querySelectorAll('[data-width]');

function readDraft() {
  try {
    const { html, css } = JSON.parse(getPreference('draft'));
    return typeof html === 'string' && typeof css === 'string' ? { html, css } : null;
  } catch {
    return null;
  }
}

const workspace = createWorkspace(document.querySelector('.playground'), () => {
  setPreference('draft', JSON.stringify(workspace.getCode()));
  // From now on this is the learner's own code, not the example.
  picker.value = '';
});

const [firstSnippet] = Object.keys(snippets);
let current = firstSnippet;

function load(id) {
  current = id;
  picker.value = id;
  workspace.setCode(snippets[id]);
}

const wanted = new URLSearchParams(location.search).get('load');
const draft = readDraft();
if (wanted && Object.hasOwn(snippets, wanted)) load(wanted);
else if (draft) workspace.setCode(draft);
else load(firstSnippet);

picker.addEventListener('change', () => {
  if (picker.value) load(picker.value);
  else workspace.setCode(readDraft() ?? snippets[firstSnippet]);
});

for (const button of widths) {
  button.addEventListener('click', () => {
    workspace.frame.dataset.width = button.dataset.width;
    for (const other of widths) other.setAttribute('aria-pressed', other === button);
  });
}

document.getElementById('download').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([buildDocument(workspace.getCode())], { type: 'text/html' }));
  link.download = 'my-page.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

document.getElementById('reset').addEventListener('click', () => {
  const previous = readDraft();
  setPreference('draft', null);
  load(current);
  if (!previous) return;
  showToast('The editors show the original example again.');
});
