import { html } from '../../site/assets/js/lib/html.js';
import { blocks, inline } from '../../site/assets/js/lib/text.js';
import { LEVELS, codeBlock, icon, plural, sign } from '../helpers.js';

export const learnPage = (page, { content }) => ({
  title: 'Learning paths',
  description: 'Four learning paths from beginner to advanced: HTML, CSS, PHP, and Linux with Bash.',
  body: html`<header class="page-head">
  <h1>Learning paths</h1>
  <p>Each path runs from beginner to advanced and ends with a project for your portfolio. New to web development? Start with HTML, then take CSS.</p>
</header>
<ul class="paths">
  ${content.tracks.map((track) => html`<li class="path line-${track.slug}">
    <div class="path-field">${sign(track.slug)}
      <h2><a href="${page.url(`/learn/${track.slug}/`)}">${track.name}</a></h2>
      <p>${track.tagline}</p>
    </div>
    <div class="path-body">
      <p>${track.description}</p>
      <p class="path-meta">${plural(track.lessons.length, 'lesson')}, about ${Math.round(track.lessons.reduce((sum, { minutes }) => sum + minutes, 0) / 60)} hours</p>
      <div class="meter" data-track-meter="${track.slug}" hidden><progress max="${track.lessons.length}" value="0" aria-label="${track.name} progress"></progress><span></span></div>
    </div>
  </li>`)}
</ul>`,
});

export const trackPage = (page, { content }, track) => {
  const project = content.projects.find((item) => item.track === track.slug);
  return {
    title: `${track.name} path`,
    description: track.description,
    track: track.slug,
    body: html`<header class="field-head">
  <p class="field-sign">${sign(track.slug)} ${track.tagline}</p>
  <h1>${track.name}</h1>
  <p>${track.description}</p>
  <div class="meter on-field" data-track-meter="${track.slug}"><progress max="${track.lessons.length}" value="0" aria-label="${track.name} progress"></progress><span>${plural(track.lessons.length, 'lesson')}</span></div>
</header>
<div class="track-layout">
  <div>
    ${Object.entries(LEVELS).map(([level, name]) => html`<section class="zone" aria-labelledby="${level}">
      <h2 id="${level}">${name}</h2>
      <ol class="stops">
        ${track.lessons.filter((lesson) => lesson.level === level).map((lesson) => html`<li class="stop" data-item="lesson:${lesson.id}">
          <h3><a href="${page.url(`/learn/${lesson.id}/`)}">${lesson.title}</a></h3>
          <p>${lesson.summary}</p>
          <span class="stop-time">${lesson.minutes} min</span>
        </li>`)}
      </ol>
    </section>`)}
    <section class="zone terminus" aria-labelledby="project">
      <h2 id="project">Final project</h2>
      <ol class="stops"><li class="stop">
        <h3><a href="${page.url(`/projects/${track.slug}/`)}">${project.title}</a></h3>
        <p>${project.summary}</p>
        <span class="stop-time">${project.hours} hours</span>
      </li></ol>
    </section>
  </div>
  <aside class="aside" aria-labelledby="outcomes">
    <h2 id="outcomes">After this path you can</h2>
    <ul class="ticks">${track.outcomes.map((outcome) => html`<li>${icon(page, 'check')}<span>${outcome}</span></li>`)}</ul>
  </aside>
</div>`,
  };
};

const TOOLS = {
  html: (id) => ['Open the exercise in the playground', `/playground/?load=${id}/exercise`],
  css: (id) => ['Open the exercise in the playground', `/playground/?load=${id}/exercise`],
  php: () => ['Practise in the PHP Lab', '/php-lab/'],
  linux: () => ['Open the terminal simulator', '/terminal/'],
};

const mistake = (page, item) => html`<section class="mistake">
  <h3>${item.title}</h3>
  <div class="compare">
    <div class="compare-wrong"><h4>${icon(page, 'close')}Avoid</h4>${codeBlock(page, { lang: item.lang, title: 'Avoid', source: item.wrong })}</div>
    <div class="compare-right"><h4>${icon(page, 'check')}Better</h4>${codeBlock(page, { lang: item.lang, title: 'Better', source: item.right })}</div>
  </div>
  <p>${inline(item.why)}</p>
</section>`;

const quiz = (lesson) => html`<form class="quiz" data-quiz="${lesson.id}">
  ${lesson.quiz.map((question, number) => html`<fieldset data-question="${number}">
    <legend><span class="quiz-number">Question ${number + 1} of ${lesson.quiz.length}</span>${inline(question.question)}</legend>
    ${question.options.map((option, index) => html`<label><input type="radio" name="q${number}" value="${index}"><span>${inline(option)}</span></label>`)}
    <p class="quiz-why" hidden></p>
  </fieldset>`)}
  <div class="quiz-foot">
    <button type="submit" class="button">Check answers</button>
    <p class="quiz-result" role="status"></p>
  </div>
  <noscript><p>The quiz needs JavaScript to check your answers.</p></noscript>
</form>`;

export const lessonPage = (page, { content }, lesson) => {
  const track = content.tracks.find(({ slug }) => slug === lesson.track);
  const [toolLabel, toolPath] = TOOLS[lesson.track](lesson.id);
  const { exercise } = lesson;
  const anchors = lesson.sections.map((section) => section.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));

  return {
    title: `${lesson.title} (${track.name})`,
    description: lesson.summary,
    track: lesson.track,
    data: { quiz: lesson.quiz.map(({ answer, why }) => ({ answer, why: String(inline(why)) })) },
    body: html`<header class="field-head">
  <p class="field-sign">${sign(track.slug)} <a href="${page.url(`/learn/${track.slug}/`)}">${track.name}</a> <span>Stop ${lesson.number} of ${track.lessons.length}</span></p>
  <h1>${lesson.title}</h1>
  <p>${lesson.summary}</p>
  <p class="field-meta"><span>${LEVELS[lesson.level]}</span> <span>${lesson.minutes} minutes</span>
    <button type="button" class="bookmark" data-bookmark="${lesson.id}" aria-pressed="false">${icon(page, 'bookmark')}<span>Bookmark</span></button></p>
</header>
<div class="lesson-layout">
  <article class="prose">
    <section class="objectives" aria-labelledby="objectives">
      <h2 id="objectives">In this lesson you learn to</h2>
      <ul>${lesson.objectives.map((objective) => html`<li>${objective}</li>`)}</ul>
    </section>
    ${lesson.sections.map((section, index) => html`<section aria-labelledby="${anchors[index]}">
      <h2 id="${anchors[index]}">${section.title}</h2>
      ${blocks(section.body)}
      ${section.code && codeBlock(page, section.code, { load: `${lesson.id}/${index}` })}
    </section>`)}
    <section aria-labelledby="mistakes">
      <h2 id="mistakes">Common mistakes</h2>
      ${lesson.mistakes.map((item) => mistake(page, item))}
    </section>
    <section class="exercise" aria-labelledby="exercise">
      <h2 id="exercise">Exercise: ${exercise.title}</h2>
      ${blocks(exercise.brief)}
      <ol>${exercise.steps.map((step) => html`<li>${inline(step)}</li>`)}</ol>
      <p><a class="button" href="${page.url(toolPath)}">${toolLabel}</a></p>
      <details><summary>Show a hint</summary><p>${inline(exercise.hint)}</p></details>
      <details><summary>Show a solution</summary>${codeBlock(page, { title: 'One possible solution', ...exercise.solution })}</details>
    </section>
    <section aria-labelledby="quiz">
      <h2 id="quiz">Check your knowledge</h2>
      ${quiz(lesson)}
    </section>
    <section class="finish" aria-label="Finish this lesson">
      <button type="button" class="button button-line" data-complete="lesson:${lesson.id}" aria-pressed="false" data-on="Lesson completed" data-off="Mark lesson as completed">${icon(page, 'check')}<span>Mark lesson as completed</span></button>
      <nav class="pager" aria-label="Lessons">
        ${lesson.previous && html`<a rel="prev" href="${page.url(`/learn/${lesson.previous.id}/`)}"><small>Previous stop</small>${lesson.previous.title}</a>`}
        ${lesson.next
    ? html`<a rel="next" href="${page.url(`/learn/${lesson.next.id}/`)}"><small>Next stop</small>${lesson.next.title}</a>`
    : html`<a rel="next" href="${page.url(`/projects/${track.slug}/`)}"><small>End of the line</small>Final project</a>`}
      </nav>
    </section>
  </article>
  <nav class="toc" aria-labelledby="toc-title">
    <h2 id="toc-title">On this page</h2>
    <ol>
      ${lesson.sections.map((section, index) => html`<li><a href="#${anchors[index]}">${section.title}</a></li>`)}
      <li><a href="#mistakes">Common mistakes</a></li>
      <li><a href="#exercise">Exercise</a></li>
      <li><a href="#quiz">Quiz</a></li>
    </ol>
  </nav>
</div>`,
  };
};
