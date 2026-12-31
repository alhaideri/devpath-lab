/* Checks for HTML and CSS challenges. They look at the finished page, so different solutions can pass. */

const isNear = (a, b) => Math.abs(a - b) <= 1.5;

const checks = {
  count({ selector, equals, min }, { page }) {
    const { length } = page.querySelectorAll(selector);
    return equals === undefined ? length >= min : length === equals;
  },
  labels({ selector, min }, { page }) {
    const fields = [...page.querySelectorAll(selector)];
    return fields.length >= min
      && fields.every((field) => [...field.labels ?? []].some((label) => label.textContent.trim() !== ''));
  },
  text: ({ selector, includes }, { page }) => Boolean(page.querySelector(selector)?.textContent.includes(includes)),
  source({ in: language, matches, excludes }, { code }) {
    const source = code[language].replace(/\/\*[\s\S]*?\*\//g, '');
    return excludes ? !new RegExp(excludes).test(source) : new RegExp(matches).test(source);
  },
  style({ selector, property, equals }, { page, view }) {
    const element = page.querySelector(selector);
    return element !== null && view.getComputedStyle(element).getPropertyValue(property) === equals;
  },
  width({ selector, equals, property = 'width' }, { box }) {
    return isNear(box(selector)?.[property], equals);
  },
  centred({ selector, within }, { box }) {
    const [inner, outer] = [box(selector), box(within)];
    return Boolean(inner && outer)
      && isNear(inner.left - outer.left, outer.right - inner.right)
      && isNear(inner.top - outer.top, outer.bottom - inner.bottom);
  },
  atEnd({ selector, within }, { page, view, box }) {
    const [inner, outer] = [box(selector), box(within)];
    if (!inner || !outer) return false;
    const padding = Number.parseFloat(view.getComputedStyle(page.querySelector(within)).paddingRight);
    return isNear(inner.right, outer.right - padding) && inner.left > outer.left + padding + 1;
  },
  sameRow({ selector }, { page }) {
    const boxes = [...page.querySelectorAll(selector)].map((element) => element.getBoundingClientRect());
    return boxes.length > 1 && boxes.every(({ top, left }, index) => (
      isNear(top, boxes[0].top) && (index === 0 || left > boxes[index - 1].left)));
  },
  spans({ selector, compare, columns }, { page, view, box }) {
    const [wide, single] = [box(selector), box(compare)];
    if (!wide || !single) return false;
    const gap = Number.parseFloat(view.getComputedStyle(page.querySelector(selector).parentElement).columnGap) || 0;
    return isNear(wide.width, single.width * columns + gap * (columns - 1));
  },
};

/** Returns one boolean for each check. */
export function runWebChecks(list, page, code) {
  const view = page.defaultView;
  const box = (selector) => page.querySelector(selector)?.getBoundingClientRect();
  return list.map((check) => checks[check.type](check, { page, view, code, box }));
}
