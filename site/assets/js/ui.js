/* Small helpers for the page. */

/** The data for the script of this page. The build script adds it from data/. */
export const readPageData = () => JSON.parse(document.getElementById('page-data').textContent);

/** Show a short message. Screen readers announce it, because the container is a live region. */
export function showToast(text, title = '') {
  const toast = document.createElement('p');
  toast.className = title ? 'toast toast-badge' : 'toast';
  if (title) {
    const strong = document.createElement('strong');
    strong.textContent = title;
    toast.append(strong);
  }
  toast.append(text);
  const container = document.querySelector('.toasts');
  container.append(toast);
  while (container.children.length > 3) container.firstElementChild.remove();
  setTimeout(() => toast.remove(), 5000);
}

/** A form that shows whether a solution is right. */
export function setStatus(element, text, isGood) {
  element.textContent = text;
  element.classList.toggle('is-good', isGood === true);
  element.classList.toggle('is-bad', isGood === false);
}
