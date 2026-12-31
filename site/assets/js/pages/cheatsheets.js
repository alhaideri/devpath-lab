const search = document.getElementById('q');
const tracks = document.querySelectorAll('button[data-track]');
const parameters = new URLSearchParams(location.search);
const textOf = new Map([...document.querySelectorAll('[data-entry]')].map((entry) => [
  entry,
  ['code', 'p'].map((part) => entry.querySelector(part).textContent)
    .concat(entry.closest('.sheet-group').querySelector('h3').textContent)
    .join(' ').replace(/\s+/g, ' ').toLowerCase(),
]));
let track = [...tracks].some((button) => button.dataset.track === parameters.get('path')) ? parameters.get('path') : '';

function show() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;
  for (const sheet of document.querySelectorAll('[data-sheet]')) {
    const isChosen = track === '' || sheet.dataset.sheet === track;
    let inSheet = 0;
    for (const group of sheet.querySelectorAll('.sheet-group')) {
      let inGroup = 0;
      for (const entry of group.querySelectorAll('[data-entry]')) {
        entry.hidden = !isChosen || !words.every((word) => textOf.get(entry).includes(word));
        inGroup += Number(!entry.hidden);
      }
      group.hidden = inGroup === 0;
      inSheet += inGroup;
    }
    sheet.hidden = inSheet === 0;
    total += inSheet;
  }
  for (const button of tracks) button.setAttribute('aria-pressed', button.dataset.track === track);
  document.querySelector('[data-empty]').hidden = total > 0;
  document.querySelector('.sheet-count').textContent = `${total} ${total === 1 ? 'entry' : 'entries'}`;

  // The address keeps the search, so it can be shared or reopened.
  const query = new URLSearchParams(Object.entries({ q: search.value.trim(), path: track }).filter(([, value]) => value));
  history.replaceState(null, '', query.size ? `?${query}` : location.pathname);
}

search.value = parameters.get('q') ?? '';
search.addEventListener('input', show);
search.form.addEventListener('submit', (event) => event.preventDefault());
for (const button of tracks) {
  button.addEventListener('click', () => {
    track = button.dataset.track;
    show();
  });
}
show();
