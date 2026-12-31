/*
 * PHP Lab exercises are code with gaps. Each gap has a fixed list of options, and the real output of
 * every combination is stored in data/. Nothing is executed in the browser.
 */

/** Keys of all combinations, for example "0,2,1". */
export function combinations(slots) {
  return slots.reduce(
    (keys, options) => keys.flatMap((key) => options.map((_, index) => [...key, index])),
    [[]],
  ).map((key) => key.join(','));
}

/** The code with the chosen option in place of {{0}}, {{1}} and so on. */
export function fillSlots(code, slots, key) {
  const choices = key.split(',').map(Number);
  return code.replace(/\{\{(\d+)\}\}/g, (_, index) => slots[index][choices[index]]);
}

export function checkSlots(exercise, key) {
  const output = exercise.results[key];
  return { output, passed: output === exercise.results[exercise.answer] };
}
