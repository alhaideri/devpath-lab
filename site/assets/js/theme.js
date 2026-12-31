/*
 * Runs before the page is drawn, so a saved theme never flashes. This file is not a module,
 * because modules only run after the page has been read.
 */
(function () {
  var theme = null;
  try {
    theme = localStorage.getItem('devpath.theme');
  } catch (error) {
    // Storage is blocked. The page follows the system setting.
  }
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
  document.documentElement.classList.add('js');
}());
