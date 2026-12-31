import { getState, onProgress } from '../store.js';

function show() {
  const { bookmarks } = getState();
  const rows = document.querySelectorAll('[data-bookmark-row]');
  for (const row of rows) row.hidden = !bookmarks[row.dataset.bookmarkRow];
  document.querySelector('[data-empty]').hidden = [...rows].some((row) => !row.hidden);
}

onProgress(show);
show();

// The focused button disappears with its row, so move the focus to the heading.
document.addEventListener('click', (event) => {
  const row = event.target.closest('[data-bookmark-row]');
  if (!row?.hidden) return;
  const heading = document.querySelector('h1');
  heading.tabIndex = -1;
  heading.focus();
});
