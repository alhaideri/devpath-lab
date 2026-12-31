import { html, raw } from '../../site/assets/js/lib/html.js';
import { highlight } from '../../site/assets/js/lib/highlight.js';
import { blocks, inline } from '../../site/assets/js/lib/text.js';
import { hasPreview } from '../../scripts/content.js';
import { LEVELS, codeBlock, icon, plural, sign } from '../helpers.js';

const editors = (idPrefix = '') => html`<div class="editors">
  ${['html', 'css'].map((language) => html`<div class="editor" data-editor="${language}">
    <label for="${idPrefix}${language}">${language.toUpperCase()}</label>
    <div class="editor-area"><pre aria-hidden="true"><code></code></pre><textarea id="${idPrefix}${language}" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-describedby="editor-help"></textarea></div>
  </div>`)}
  <p class="note" id="editor-help">Tab indents the code. To leave an editor with the keyboard, press Escape and then Tab.</p>
</div>`;

const preview = html`<div class="preview">
  <div class="preview-bar"><span>Preview</span><output class="preview-size"></output></div>
  <div class="preview-frame"><iframe title="Preview of your code" sandbox="allow-same-origin"></iframe></div>
</div>`;

export function playgroundPage(page, { content }) {
  const groups = [['Starters', content.snippets.map((snippet) => [snippet.id, snippet])]];
  for (const track of content.tracks.slice(0, 2)) {
    groups.push([`${track.name} exercises`, track.lessons.map((lesson) => [`${lesson.id}/exercise`, {
      title: lesson.exercise.title, html: lesson.exercise.starter.html, css: lesson.exercise.starter.css ?? '',
    }])]);
    groups.push([`${track.name} examples`, track.lessons.flatMap((lesson) => lesson.sections.flatMap(({ code, title }, index) => (
      hasPreview(code)
        ? [[`${lesson.id}/${index}`, { title: `${lesson.title}: ${title}`, html: code.markup ?? code.source, css: code.markup ? code.source : '' }]]
        : []
    )))]);
  }

  return {
    title: 'Playground',
    description: 'Write HTML and CSS and see the result while you type. Your code is saved in your browser.',
    scripts: ['playground'],
    hasPreview: true,
    data: { snippets: Object.fromEntries(groups.flatMap(([, items]) => items.map(([id, { html: markup, css }]) => [id, { html: markup, css }]))) },
    body: html`<header class="page-head">
  <h1>Playground</h1>
  <p>Write HTML and CSS. The preview follows as you type, and your code is saved in this browser. Scripts are switched off in the preview.</p>
</header>
<div class="toolbar">
  <label for="snippet">Load an example</label>
  <select id="snippet"><option value="">Your saved code</option>
    ${groups.map(([name, items]) => html`<optgroup label="${name}">${items.map(([id, { title }]) => html`<option value="${id}">${title}</option>`)}</optgroup>`)}
  </select>
  <div class="segmented" role="group" aria-label="Preview width">
    <button type="button" data-width="full" aria-pressed="true">Full</button>
    <button type="button" data-width="tablet" aria-pressed="false">Tablet</button>
    <button type="button" data-width="phone" aria-pressed="false">Phone</button>
  </div>
  <button type="button" class="button button-quiet" id="download">Download HTML</button>
  <button type="button" class="button button-quiet" id="reset">Start over</button>
</div>
<div class="playground">${editors()}${preview}</div>`,
  };
}

/** The terminal. A script fills it in, so without JavaScript only the message is visible. */
export const terminal = (label = 'Terminal simulator') => html`<div class="terminal" data-terminal>
  <div class="terminal-bar"><span>learner@devpath</span><button type="button" data-terminal-reset>Reset</button></div>
  <div class="terminal-screen" role="log" aria-label="${label} output" tabindex="0"><noscript>The terminal simulator needs JavaScript.</noscript></div>
  <form class="terminal-line">
    <label><span class="terminal-prompt">~$</span><span class="visually-hidden">Command</span>
    <input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"></label>
  </form>
</div>`;

const checklist = (checks) => html`<ul class="checks" aria-label="Goals">${checks.map((check) => html`<li data-check>${inline(check.label)}</li>`)}</ul>`;

export const terminalPage = (page, { content }) => ({
  title: 'Terminal simulator',
  description: 'Practise Linux commands safely. The file system and all processes exist only in your browser.',
  scripts: ['terminal'],
  data: { missions: content.missions.map(({ id, checks }) => ({ id, checks })) },
  body: html`<header class="page-head">
  <h1>Terminal simulator</h1>
  <p>A practice shell that runs completely in your browser. Nothing here can damage a real computer. Type <kbd>help</kbd> to see all commands.</p>
</header>
<div class="terminal-layout">
  <div class="terminal-main">${terminal()}
    <p class="note">Tab completes names, arrow keys show earlier commands, Ctrl+L clears the screen and <kbd>nano</kbd> opens an editor. To leave the terminal with the keyboard, press Escape and then Tab.</p>
  </div>
  <section class="missions" aria-labelledby="missions-title">
    <h2 id="missions-title">Missions</h2>
    <p>Pick a mission. It starts with a fresh file system and checks your work after each command.</p>
    ${content.missions.map((mission) => html`<details class="mission" name="mission" data-mission="${mission.id}" data-item="mission:${mission.id}">
      <summary><span>${mission.title}</span><small>${LEVELS[mission.level]}</small></summary>
      ${blocks(mission.brief)}
      ${checklist(mission.checks)}
      <details><summary>Show a hint</summary><p>${inline(mission.hint)}</p></details>
      <details><summary>Show a solution</summary>${codeBlock(page, { lang: 'bash', title: 'Solution', source: mission.solution.join('\n') })}</details>
    </details>`)}
  </section>
</div>`,
});

/** Code in which every {{slot}} is a list of options. */
function slotForm(exercise) {
  const parts = exercise.code.split(/(\{\{\w+\}\})/);
  // Highlight the code as one piece, so strings and comments that contain a slot are recognised.
  const marked = String(highlight(parts.map((part, index) => (index % 2 ? `SLOT${(index - 1) / 2}X` : part)).join(''), 'php'));
  const names = parts.filter((_, index) => index % 2).map((part) => part.slice(2, -2));
  const code = marked.split(/(?:<span class="t-\w+">)?SLOT(\d+)X(?:<\/span>)?/);

  const rendered = code.map((part, index) => {
    if (index % 2 === 0) return part;
    const name = names[Number(part)];
    return html`<select name="${name}" aria-label="Blank ${Number(part) + 1}">${exercise.slots[name].map((option, value) => html`<option value="${value}">${option}</option>`)}</select>`;
  }).join('');

  return html`<form class="slots" data-slots="${exercise.id}">
  <figure class="code"><figcaption><span class="code-title">exercise.php</span></figcaption><pre><code>${raw(rendered)}</code></pre></figure>
  <div class="slots-foot"><button type="submit" class="button">Run code</button><p role="status" class="slots-status"></p></div>
  <div class="code-output" hidden><span>Output</span><pre><samp></samp></pre></div>
  <p class="explanation" hidden>${inline(exercise.explanation)}</p>
  <noscript><p>This exercise needs JavaScript.</p></noscript>
</form>`;
}

const slotData = (exercise) => ({ slots: exercise.slots, results: exercise.results, answer: exercise.answer });

export const phpLabPage = (page, { content }) => ({
  title: 'PHP Lab',
  description: 'Complete PHP code by choosing the missing parts and see the real output of every combination.',
  scripts: ['php-lab'],
  data: { exercises: Object.fromEntries(content.exercises.map((exercise) => [exercise.id, slotData(exercise)])) },
  body: html`<header class="page-head">
  <h1>PHP Lab</h1>
  <p>Fill in the blanks and run the code. Wrong choices are worth trying too: every combination was run with PHP, so you see the real output, including warnings.</p>
</header>
<div class="lab">
  ${content.exercises.map((exercise) => html`<section class="lab-item" id="${exercise.id}" aria-labelledby="${exercise.id}-title" data-item="exercise:${exercise.id}">
    <div class="lab-text">
      <p class="lab-topic">${exercise.topic}</p>
      <h2 id="${exercise.id}-title">${exercise.title}</h2>
      <p>${inline(exercise.goal)}</p>
      <p><a href="${page.url(`/learn/${exercise.lesson}/`)}">Read the lesson</a></p>
    </div>
    ${slotForm(exercise)}
  </section>`)}
</div>`,
});

const TYPES = { web: 'Editor', slots: 'PHP Lab', shell: 'Terminal' };

export const challengesPage = (page, { content }) => ({
  title: 'Coding challenges',
  description: 'Solve small, realistic problems in HTML, CSS, PHP and Bash. Your solution is checked at once.',
  body: html`<header class="page-head">
  <h1>Coding challenges</h1>
  <p>Small, realistic problems without step-by-step instructions. Your solution is checked at once, and hints are there when you get stuck.</p>
</header>
<div class="challenge-groups">
${content.tracks.map((track) => html`<section aria-labelledby="group-${track.slug}" class="line-${track.slug}">
  <h2 id="group-${track.slug}">${sign(track.slug)}${track.name}</h2>
  <ul class="rows">
    ${content.challenges.filter((challenge) => challenge.track === track.slug).map((challenge) => html`<li class="row" data-item="challenge:${challenge.id}">
      <h3><a href="${page.url(`/challenges/${challenge.id}/`)}">${challenge.title}</a></h3>
      <p>${challenge.summary}</p>
      <span class="row-meta">${LEVELS[challenge.level]}</span>
    </li>`)}
  </ul>
</section>`)}
</div>`,
});

function challengeWorkspace(challenge) {
  if (challenge.type === 'web') {
    return html`<div class="playground compact">${editors()}${preview}</div>
  <div class="slots-foot"><button type="button" class="button" id="check">Check solution</button><button type="button" class="button button-quiet" id="reset">Start over</button><p role="status" class="slots-status"></p></div>`;
  }
  return challenge.type === 'slots' ? slotForm(challenge) : terminal(challenge.title);
}

function challengeSolution(page, challenge) {
  if (challenge.type === 'slots') {
    const choices = challenge.answer.split(',').map(Number);
    return html`<ul>${Object.values(challenge.slots).map((options, index) => html`<li>Blank ${index + 1}: <code>${options[choices[index]]}</code></li>`)}</ul>`;
  }
  const [[language, source]] = Object.entries(challenge.solution);
  const lang = language === 'shell' ? 'bash' : language;
  return codeBlock(page, { lang, title: 'One possible solution', source });
}

export function challengePage(page, { content }, challenge) {
  const next = content.challenges[content.challenges.indexOf(challenge) + 1];
  const data = challenge.type === 'slots'
    ? { id: challenge.id, type: 'slots', exercise: slotData(challenge) }
    : { id: challenge.id, type: challenge.type, checks: challenge.checks, html: challenge.html, css: challenge.css };

  return {
    title: challenge.title,
    description: challenge.summary,
    track: challenge.track,
    scripts: ['challenge'],
    hasPreview: challenge.type === 'web',
    data,
    body: html`<header class="page-head challenge-head">
  <p class="crumbs"><a href="${page.url('/challenges/')}">Challenges</a> ${sign(challenge.track)} ${LEVELS[challenge.level]}</p>
  <h1 data-item="challenge:${challenge.id}">${challenge.title}</h1>
</header>
<div class="challenge-layout">
  <div class="challenge-brief">
    ${blocks(challenge.brief)}
    ${challenge.checks && checklist(challenge.checks)}
    ${challenge.hints.map((hint, index) => html`<details><summary>Hint ${index + 1}</summary><p>${inline(hint)}</p></details>`)}
    <details><summary>Show a solution</summary>${challengeSolution(page, challenge)}</details>
    <div class="solved" hidden><strong>Challenge solved</strong>
      <p>${next ? html`Next: <a href="${page.url(`/challenges/${next.id}/`)}">${next.title}</a>` : html`That was the last one. Ready for a <a href="${page.url('/projects/')}">final project</a>?`}</p></div>
  </div>
  <div class="challenge-work" data-type="${TYPES[challenge.type]}">${challengeWorkspace(challenge)}</div>
</div>`,
  };
}

export const projectsPage = (page, { content }) => ({
  title: 'Final projects',
  description: 'One larger project for each learning path, with requirements, stretch goals and interview questions.',
  body: html`<header class="page-head">
  <h1>Final projects</h1>
  <p>Every path ends with a project that you build on your own computer and publish. The requirements read like a real assignment, so you can talk about your work in an interview.</p>
</header>
<ul class="paths">
  ${content.projects.map((project) => html`<li class="path line-${project.track}">
    <div class="path-field">${sign(project.track)}<h2><a href="${page.url(`/projects/${project.track}/`)}">${project.title}</a></h2><p>About ${project.hours} hours</p></div>
    <div class="path-body"><p>${project.summary}</p>
      <ul class="tags">${project.skills.map((skill) => html`<li>${skill}</li>`)}</ul>
      <div class="meter" data-project-meter="${project.track}" hidden><progress max="${Object.keys(project.requirements).length}" value="0" aria-label="Requirements met"></progress><span></span></div>
    </div>
  </li>`)}
</ul>`,
});

export const projectPage = (page, { content }, project) => {
  const track = content.tracks.find(({ slug }) => slug === project.track);
  const requirements = Object.entries(project.requirements);
  return {
    title: project.title,
    description: project.summary,
    track: project.track,
    body: html`<header class="field-head">
  <p class="field-sign">${sign(project.track)} <a href="${page.url(`/learn/${project.track}/`)}">${track.name}</a> <span>Final project</span></p>
  <h1>${project.title}</h1>
  <p>${project.summary}</p>
  <div class="meter on-field" data-project-meter="${project.track}"><progress max="${requirements.length}" value="0" aria-label="Requirements met"></progress><span>${plural(requirements.length, 'requirement')}</span></div>
</header>
<div class="lesson-layout">
  <article class="prose">
    <section aria-labelledby="brief"><h2 id="brief">The assignment</h2>${blocks(project.brief)}</section>
    <section aria-labelledby="requirements"><h2 id="requirements">Requirements</h2>
      <p>Tick a requirement when you have checked it yourself. Your list is saved in this browser.</p>
      <ul class="requirements">${requirements.map(([key, text]) => html`<li><label><input type="checkbox" data-requirement="${project.track}/${key}"><span>${inline(text)}</span></label></li>`)}</ul>
    </section>
    <section aria-labelledby="structure"><h2 id="structure">A possible structure</h2>
      ${codeBlock(page, { lang: 'text', title: 'Files', source: project.files })}</section>
    <section aria-labelledby="stretch"><h2 id="stretch">Going further</h2>
      <ul>${project.stretch.map((goal) => html`<li>${inline(goal)}</li>`)}</ul></section>
    <section aria-labelledby="interview"><h2 id="interview">Questions you may get in an interview</h2>
      <ul>${project.interview.map((question) => html`<li>${question}</li>`)}</ul></section>
  </article>
  <aside class="toc"><h2>Skills you show</h2><ul class="ticks">${project.skills.map((skill) => html`<li>${icon(page, 'check')}<span>${skill}</span></li>`)}</ul></aside>
</div>`,
  };
};
