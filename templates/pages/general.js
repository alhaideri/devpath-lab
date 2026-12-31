import { html } from '../../site/assets/js/lib/html.js';
import { LEVELS, icon, plural, sign } from '../helpers.js';
import { terminal } from './practice.js';

/** The signature picture: every lesson as a stop on a transit map, with the three levels as zones. */
const routeMap = (page, content) => html`<div class="map" role="group" aria-label="Map of all lessons">
  <div class="map-zones" aria-hidden="true">${Object.values(LEVELS).map((name) => html`<span>${name}</span>`)}</div>
  <svg class="map-fan" viewBox="0 0 100 400" preserveAspectRatio="none" aria-hidden="true">
    ${content.tracks.map((track, index) => html`<path class="line-${track.slug}" d="M0 200 C60 200 40 ${50 + index * 100} 100 ${50 + index * 100}"/>`)}
  </svg>
  <svg class="map-fan map-join" viewBox="0 0 100 400" preserveAspectRatio="none" aria-hidden="true">
    ${content.tracks.map((track, index) => html`<path class="line-${track.slug}" d="M0 ${50 + index * 100} C60 ${50 + index * 100} 40 200 100 200"/>`)}
  </svg>
  ${content.tracks.map((track) => html`<section class="map-line line-${track.slug}">
    <h2><a href="${page.url(`/learn/${track.slug}/`)}">${sign(track.slug)}<span>${track.name}</span></a></h2>
    <ol>${Object.keys(LEVELS).map((level) => {
    const lessons = track.lessons.filter((lesson) => lesson.level === level);
    return html`<li class="map-zone"><ol>${lessons.map((lesson) => html`<li class="map-stop" data-item="lesson:${lesson.id}"><a href="${page.url(`/learn/${lesson.id}/`)}">${lesson.title}</a></li>`)}</ol></li>`;
  })}</ol>
  </section>`)}
  <a class="map-end" href="${page.url('/projects/')}"><span>Final projects</span></a>
</div>`;

const TOOLS = [
  ['/playground/', 'code', 'Playground', 'Write HTML and CSS with a live preview at desktop, tablet and phone width.'],
  ['/php-lab/', 'flask', 'PHP Lab', 'Complete real PHP code and see what each choice prints, warnings included.'],
  ['/challenges/', 'puzzle', 'Challenges', 'Solve realistic problems that are checked at once, with hints and solutions.'],
  ['/cheatsheets/', 'book', 'Cheat sheets', 'Search syntax and commands for all four paths, and copy them with one click.'],
];

export const homePage = (page, { content }) => ({
  title: 'Learn HTML, CSS, PHP and Linux',
  description: 'A free interactive platform with 32 lessons, a code playground, a Linux terminal simulator, challenges and portfolio projects. No account needed.',
  landing: true,
  scripts: ['terminal'],
  data: { missions: [], intro: 'Try: ls, cat documents/notes.txt or ps aux' },
  body: html`<section class="hero">
  <div class="hero-text">
    <h1>Learn web development from first tag to finished project</h1>
    <p>Four paths, ${content.lessons.length} lessons, and tools to practise in your browser. Free, with no account.</p>
    <p class="hero-actions"><a class="button" data-continue href="${page.url('/learn/html/elements-and-attributes/')}">Start with HTML</a>
      <a class="button button-line" href="${page.url('/learn/')}">Compare the paths</a></p>
  </div>
  ${routeMap(page, content)}
</section>
<section class="band band-ink" aria-labelledby="try-terminal">
  <div class="band-inner split">
    <div>
      <h2 id="try-terminal">A Linux shell you cannot break</h2>
      <p>This terminal is a simulator with its own files, processes and network. It supports pipes, redirection, permissions and Bash scripts, and it never leaves your browser.</p>
      <p><a class="button button-light" href="${page.url('/terminal/')}">Start a terminal mission</a></p>
    </div>
    ${terminal('Terminal demo')}
  </div>
</section>
<section class="band" aria-labelledby="practice">
  <div class="band-inner">
    <h2 id="practice">Practise what you read</h2>
    <ul class="tools">${TOOLS.map(([path, name, title, text]) => html`<li>${icon(page, name)}<h3><a href="${page.url(path)}">${title}</a></h3><p>${text}</p></li>`)}</ul>
  </div>
</section>
<section class="band band-panel" aria-labelledby="projects">
  <div class="band-inner">
    <h2 id="projects">End each path with a project you can show</h2>
    <ul class="project-strip">${content.projects.map((project) => html`<li class="line-${project.track}">${sign(project.track)}<h3><a href="${page.url(`/projects/${project.track}/`)}">${project.title}</a></h3><p>${plural(Object.keys(project.requirements).length, 'requirement')}, about ${project.hours} hours</p></li>`)}</ul>
  </div>
</section>`,
});

export const dashboardPage = (page, { content }) => ({
  title: 'Dashboard',
  description: 'Your progress, quiz results and badges, saved in your own browser.',
  scripts: ['dashboard'],
  body: html`<header class="page-head">
  <h1>Dashboard</h1>
  <p>Everything here is saved in this browser only. Nothing is sent to a server.</p>
</header>
<noscript><p>The dashboard needs JavaScript to read your progress.</p></noscript>
<section class="next-card" aria-labelledby="next-title">
  <div><h2 id="next-title">Continue learning</h2><p class="next-lesson" data-next-title></p><p data-next-meta></p></div>
  <a class="button" data-continue href="${page.url('/learn/html/elements-and-attributes/')}">Start with HTML</a>
</section>
<dl class="figures">
  <div><dt>Lessons</dt><dd data-figure="lessons"></dd></div>
  <div><dt>Quizzes with full marks</dt><dd data-figure="quizzes"></dd></div>
  <div><dt>Practice solved</dt><dd data-figure="practice"></dd></div>
  <div><dt>Day streak</dt><dd data-figure="streak"></dd></div>
</dl>
<div class="dash">
  <section aria-labelledby="dash-paths"><h2 id="dash-paths">Paths</h2>
    <ul class="dash-paths">${content.tracks.map((track) => html`<li class="line-${track.slug}">
      <a href="${page.url(`/learn/${track.slug}/`)}">${sign(track.slug)}${track.name}</a>
      <div class="meter" data-track-meter="${track.slug}"><progress max="${track.lessons.length}" value="0" aria-label="${track.name} progress"></progress><span></span></div>
    </li>`)}</ul></section>
  <section aria-labelledby="dash-activity"><h2 id="dash-activity">Last 12 weeks</h2>
    <div class="activity" role="img" data-activity></div><p class="note" data-activity-summary></p></section>
  <section aria-labelledby="dash-quizzes"><h2 id="dash-quizzes">Recent quizzes</h2>
    <ul class="quiz-list" data-quizzes></ul></section>
  <section class="dash-wide" aria-labelledby="dash-badges"><h2 id="dash-badges">Badges</h2>
    <ul class="badges">${content.achievements.map((badge) => html`<li class="badge" data-badge="${badge.id}">
      <span class="badge-art">${icon(page, badge.icon)}</span><div><h3>${badge.title}</h3><p>${badge.description}</p><p class="badge-state"></p></div></li>`)}</ul></section>
  <section class="dash-wide data-tools" aria-labelledby="dash-data"><h2 id="dash-data">Preferences and data</h2>
    <div class="setting"><label for="theme-choice">Theme</label><select id="theme-choice"><option value="system">Same as my system</option><option value="light">Light</option><option value="dark">Dark</option></select></div>
    <div class="setting"><p>Move your progress to another browser, or keep a copy.</p>
      <button type="button" class="button button-quiet" id="export">Export progress</button>
      <button type="button" class="button button-quiet" id="import">Import progress</button>
      <input type="file" id="import-file" accept="application/json,.json" aria-label="Progress file" hidden></div>
    <div class="setting"><p>Delete all lessons, results, bookmarks and badges from this browser.</p>
      <button type="button" class="button button-quiet" id="reset">Delete progress</button></div>
  </section>
</div>
<dialog id="reset-dialog" aria-labelledby="reset-title"><h2 id="reset-title">Delete all progress?</h2>
  <p>This removes your lessons, quiz results, bookmarks and badges from this browser. You cannot undo it. Export your progress first if you want to keep a copy.</p>
  <form method="dialog"><button class="button button-line" value="cancel">Keep my progress</button> <button class="button button-danger" value="delete">Delete progress</button></form></dialog>`,
});

export const bookmarksPage = (page, { content }) => ({
  title: 'Bookmarks',
  description: 'The lessons you saved for later.',
  scripts: ['bookmarks'],
  body: html`<header class="page-head"><h1>Bookmarks</h1><p>Lessons you saved for later in this browser.</p></header>
<p class="empty" data-empty>You have no bookmarks yet. Open a lesson and choose Bookmark at the top to save it here. <a href="${page.url('/learn/')}">Browse the learning paths</a></p>
<ul class="rows">${content.lessons.map((lesson) => html`<li class="row line-${lesson.track}" data-bookmark-row="${lesson.id}" hidden>
  ${sign(lesson.track)}<h2><a href="${page.url(`/learn/${lesson.id}/`)}">${lesson.title}</a></h2><p>${lesson.summary}</p>
  <button type="button" class="button button-quiet" data-bookmark="${lesson.id}" aria-label="Remove bookmark: ${lesson.title}">Remove</button></li>`)}</ul>`,
});

export const cheatsheetsPage = (page, { content }) => ({
  title: 'Cheat sheets',
  description: 'Searchable syntax and commands for HTML, CSS, PHP, Linux and Bash.',
  scripts: ['cheatsheets'],
  body: html`<header class="page-head"><h1>Cheat sheets</h1><p>Search ${Object.values(content.cheatsheets).flat().length} entries by syntax or by what you want to do.</p></header>
<form class="toolbar sheet-search" role="search">
  <label for="q">Search</label><input type="search" id="q" placeholder="grid, session, permissions" autocomplete="off">
  <div class="segmented" role="group" aria-label="Learning path"><button type="button" data-track="" aria-pressed="true">All</button>${content.tracks.map((track) => html`<button type="button" data-track="${track.slug}" aria-pressed="false">${track.name}</button>`)}</div>
  <p role="status" class="sheet-count"></p>
</form>
<p class="empty" data-empty hidden>Nothing matches your search. Try a shorter word, or select All.</p>
${content.tracks.map((track) => {
    const entries = content.cheatsheets[track.slug];
    const groups = [...new Set(entries.map(({ group }) => group))];
    return html`<section class="sheet line-${track.slug}" data-sheet="${track.slug}" aria-labelledby="sheet-${track.slug}"><h2 id="sheet-${track.slug}">${sign(track.slug)}${track.name}</h2>
  <div class="sheet-groups">${groups.map((group) => html`<section class="sheet-group"><h3>${group}</h3><ul>${entries.filter((entry) => entry.group === group).map((entry) => html`<li data-entry="${`${entry.syntax} ${entry.description} ${group}`.toLowerCase()}"><code>${entry.syntax}</code><button type="button" class="icon-button" data-copy-text="${entry.syntax}" aria-label="Copy ${entry.syntax}">${icon(page, 'copy')}</button><p>${entry.description}</p></li>`)}</ul></section>`)}</div></section>`;
  })}`,
});

export const aboutPage = (page, site) => ({
  title: 'How this site is built',
  description: 'The technology, structure and design decisions behind DevPath Lab.',
  body: html`<header class="page-head"><h1>How this site is built</h1><p>DevPath Lab is a static website written in HTML, CSS and JavaScript, without a framework or any other dependency.</p></header>
<div class="prose about">
<h2>From content to pages</h2>
<p>Lessons, quizzes and exercises are JSON files. A small build script reads them, checks them and writes one complete HTML page for each lesson. The text is therefore readable at once, and search engines can find it.</p>
<h2>Your progress stays with you</h2>
<p>There is no server, database, account or tracking. Completed lessons, quiz results, bookmarks and settings are kept in the LocalStorage of your browser. You can export them as a file on the <a href="${page.url('/dashboard/')}">dashboard</a>.</p>
<h2>Running code safely</h2>
<ul>
<li><strong>Playground:</strong> your page is shown in a sandboxed frame in which scripts cannot run.</li>
<li><strong>Terminal:</strong> a shell written in JavaScript works on a file system in memory. It has no access to your computer.</li>
<li><strong>PHP Lab:</strong> GitHub Pages cannot run PHP. The output of every possible combination was recorded with a real PHP interpreter, and automated tests repeat that recording to check it.</li>
</ul>
<h2>The design</h2>
<p>The site borrows from transit maps. Each path is a line, each lesson is a stop and each level is a zone. Strong colour always means a learning path, and everything else stays neutral.</p>
<h2>Read the code</h2>
<p>The <a href="${site.repository}">repository on GitHub</a> contains the source, the tests and a description of the architecture.</p>
</div>`,
});

export const notFoundPage = (page) => ({
  title: 'Page not found',
  description: 'This page does not exist.',
  body: html`<header class="page-head not-found"><p class="big-number">404</p><h1>This stop does not exist</h1>
<p>The address may be wrong, or the page has moved.</p>
<p><a class="button" href="${page.url('/')}">Go to the map</a> <a class="button button-line" href="${page.url('/cheatsheets/')}">Search the cheat sheets</a></p></header>`,
});

