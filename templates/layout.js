import { html, raw } from '../site/assets/js/lib/html.js';
import { icon, pageData, sign } from './helpers.js';

const PRACTICE = [
  ['/playground/', 'Playground', 'code'],
  ['/terminal/', 'Terminal', 'terminal'],
  ['/php-lab/', 'PHP Lab', 'flask'],
  ['/challenges/', 'Challenges', 'puzzle'],
  ['/projects/', 'Final projects', 'hammer'],
];

const YOU = [
  ['/dashboard/', 'Dashboard', 'chart'],
  ['/bookmarks/', 'Bookmarks', 'bookmark'],
  ['/cheatsheets/', 'Cheat sheets', 'book'],
];

/*
 * Preview frames inherit the policy of the page around them. Only pages with a preview allow inline
 * styles and remote images. Inline scripts are blocked everywhere.
 */
const contentSecurityPolicy = (hasPreview) => [
  "default-src 'none'",
  "script-src 'self'",
  `style-src 'self'${hasPreview ? " 'unsafe-inline'" : ''}`,
  `img-src 'self' data:${hasPreview ? ' https:' : ''}`,
  "connect-src 'self'",
  "frame-src 'self'",
  "manifest-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const current = (page, path) => (page.path === path ? 'page' : page.path.startsWith(path) ? 'true' : null);

function navLink(page, [path, label, iconName]) {
  const state = current(page, path);
  return html`<li><a href="${page.url(path)}"${state && html` aria-current="${state}"`}>${icon(page, iconName)}${label}</a></li>`;
}

function trackLink(page, track) {
  const path = `/learn/${track.slug}/`;
  const state = current(page, path);
  return html`<li>
  <a href="${page.url(path)}"${state && html` aria-current="${state}"`}>${sign(track.slug)}${track.name}
    <span class="nav-count" data-track-count="${track.slug}"></span></a>
  ${state && html`<ol class="nav-stops line-${track.slug}">
    ${track.lessons.map((lesson) => html`<li data-item="lesson:${lesson.id}"><a href="${page.url(`/learn/${lesson.id}/`)}"${page.path === `/learn/${lesson.id}/` && html` aria-current="page"`}>${lesson.title}</a></li>
    `)}</ol>`}
</li>`;
}

const logo = (page) => html`<a class="logo" href="${page.url('/')}">
  <svg aria-hidden="true" viewBox="0 0 32 32"><use href="${page.asset('img/icons.svg#logo')}"></use></svg>DevPath Lab</a>`;

const themeButton = (page) => html`<button type="button" class="icon-button" data-theme-toggle aria-label="Switch between light and dark theme">${icon(page, 'theme')}</button>`;

const sidebar = (page, site) => html`<nav class="sidebar" id="sidebar" popover aria-label="Main">
  <div class="sidebar-head">${logo(page)}
    <button type="button" class="icon-button sidebar-close" popovertarget="sidebar" popovertargetaction="hide" aria-label="Close menu">${icon(page, 'close')}</button>
  </div>
  <h2><a href="${page.url('/learn/')}"${page.path === '/learn/' && html` aria-current="page"`}>Learning paths</a></h2>
  <ul>${site.content.tracks.map((track) => trackLink(page, track))}</ul>
  <h2>Practice</h2>
  <ul>${PRACTICE.map((item) => navLink(page, item))}</ul>
  <h2>Your study</h2>
  <ul>${YOU.map((item) => navLink(page, item))}</ul>
</nav>`;

const footer = (page, site) => html`<footer class="footer">
  <p>DevPath Lab is free and open source under the MIT license.</p>
  <ul>
    <li><a href="${page.url('/about/')}">How this site is built</a></li>
    <li><a href="${site.repository}">Source code on GitHub</a></li>
  </ul>
</footer>`;

/**
 * @param {object} page   Links of the page, plus title, description, body, script, data and options
 * @param {object} site   Content and settings that all pages share
 */
export function layout(page, site) {
  const { title, description, body, scripts = [], data, landing = false, hasPreview = false, track } = page;
  const fullTitle = landing ? `DevPath Lab: ${title}` : `${title} | DevPath Lab`;
  const canonical = new URL(page.path.slice(1), site.url).href;

  return html`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${raw(contentSecurityPolicy(hasPreview))}">
  <title>${fullTitle}</title>
  <meta name="description" content="${description}">
  <meta name="color-scheme" content="light dark">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${fullTitle}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${new URL('assets/img/social.png', site.url).href}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="${page.asset('img/favicon.svg')}" type="image/svg+xml">
  <script src="${page.asset('js/theme.js')}"></script>
  <link rel="stylesheet" href="${page.asset('css/base.css')}">
  <link rel="stylesheet" href="${page.asset('css/layout.css')}">
  <link rel="stylesheet" href="${page.asset('css/components.css')}">
  <link rel="stylesheet" href="${page.asset('css/pages.css')}">
  <script type="module" src="${page.asset('js/main.js')}"></script>
  ${scripts.map((name) => html`<script type="module" src="${page.asset(`js/pages/${name}.js`)}"></script>`)}
</head>
<body class="${landing ? 'landing' : 'app'}${track ? ` line-${track}` : ''}" data-root="${page.url('/')}">
  <a class="skip-link" href="#content">Skip to content</a>
  ${sidebar(page, site)}
  <header class="topbar">
    <button type="button" class="icon-button menu-button" popovertarget="sidebar" aria-label="Open menu">${icon(page, 'menu')}</button>
    ${logo(page)}
    <nav class="topbar-links" aria-label="Quick links">
      <a href="${page.url('/learn/')}">Learn</a>
      <a href="${page.url('/challenges/')}">Challenges</a>
      <a href="${page.url('/cheatsheets/')}">Cheat sheets</a>
      <a href="${page.url('/dashboard/')}">Dashboard</a>
    </nav>
    ${themeButton(page)}
  </header>
  <main id="content" tabindex="-1">
${body}
  </main>
  ${footer(page, site)}
  <div class="toasts" role="status" aria-live="polite"></div>
  ${data && html`<script type="application/json" id="page-data">${raw(pageData(data))}</script>`}
</body>
</html>
`;
}
