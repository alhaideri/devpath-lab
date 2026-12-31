import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * JSON strings cannot contain line breaks, so long texts and code are stored as a list of lines.
 * The values of these keys become one string again when a file is loaded.
 */
const TEXT_KEYS = new Set(['body', 'source', 'output', 'markup', 'wrong', 'right', 'html', 'css', 'code', 'brief', 'files', 'shell']);

export function joinLines(value, key = '') {
  if (Array.isArray(value)) {
    return TEXT_KEYS.has(key) && typeof value[0] === 'string'
      ? value.join('\n')
      : value.map((item) => joinLines(item));
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, joinLines(item, name)]));
  }
  return value;
}

const load = (name) => joinLines(JSON.parse(readFileSync(join(ROOT, 'content', `${name}.json`), 'utf8')));

const withIds = (items) => Object.entries(items).map(([id, item]) => ({ id, ...item }));

/** Read all learning material and connect the parts. */
export function loadContent() {
  const tracks = Object.entries(load('tracks')).map(([slug, { levels, ...track }]) => {
    const lessons = Object.entries(levels).flatMap(([level, items]) =>
      Object.entries(items).map(([lessonSlug, info]) => ({
        id: `${slug}/${lessonSlug}`,
        slug: lessonSlug,
        track: slug,
        level,
        ...info,
        ...load(`lessons/${slug}/${lessonSlug}`),
      })));
    lessons.forEach((lesson, index) => {
      lesson.number = index + 1;
      lesson.previous = lessons[index - 1] ?? null;
      lesson.next = lessons[index + 1] ?? null;
    });
    return { slug, ...track, lessons };
  });

  return {
    tracks,
    lessons: tracks.flatMap((track) => track.lessons),
    challenges: withIds(load('challenges')),
    missions: withIds(load('missions')),
    exercises: withIds(load('exercises')),
    projects: Object.entries(load('projects')).map(([track, project]) => ({ track, ...project })),
    achievements: withIds(load('achievements')),
    cheatsheets: load('cheatsheets'),
    snippets: withIds(load('snippets')),
  };
}

/** What the browser needs to calculate progress, on every page. */
export function catalogOf(content) {
  return {
    lessons: Object.fromEntries(content.tracks.map((track) => [
      track.slug,
      track.lessons.map(({ id, title, minutes }) => ({ id, title, minutes })),
    ])),
    projects: Object.fromEntries(content.projects.map((project) => [
      project.track,
      Object.keys(project.requirements).map((key) => `${project.track}/${key}`),
    ])),
    practice: {
      challenge: content.challenges.length,
      mission: content.missions.length,
      exercise: content.exercises.length,
    },
    achievements: content.achievements,
  };
}

/** Whether the playground can show a code example. */
export const hasPreview = (code) => Boolean(code?.markup) || (code?.lang === 'html' && code.playground !== false);
