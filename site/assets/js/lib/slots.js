/*
 * PHP Lab exercises are code templates with {{slots}}. Each slot has a fixed list of options, and the
 * real output of every combination is stored in the content files. Nothing is executed in the browser.
 */

/** Keys of all combinations, for example "0,2,1". */
export function combinations(slots) {
  return Object.values(slots).reduce(
    (keys, options) => keys.flatMap((key) => options.map((_, index) => [...key, index])),
    [[]],
  ).map((key) => key.join(','));
}

/** The code with every slot filled in. */
export function fillSlots(code, slots, key) {
  const choices = key.split(',').map(Number);
  return Object.entries(slots).reduce(
    (result, [name, options], index) => result.replaceAll(`{{${name}}}`, () => options[choices[index]]),
    code,
  );
}

export function checkSlots(exercise, key) {
  const output = exercise.results[key];
  return { output, passed: output === exercise.results[exercise.answer] };
}
