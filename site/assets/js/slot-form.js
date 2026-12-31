import { checkSlots } from './lib/slots.js';
import { setStatus } from './ui.js';

/** Connects a PHP exercise to its recorded results. */
export function connectSlotForm(form, exercise, onSolved) {
  const status = form.querySelector('.slots-status');
  const output = form.querySelector('.code-output');
  const explanation = form.querySelector('.explanation');
  const selects = Object.keys(exercise.slots).map((name) => form.elements[name]);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = checkSlots(exercise, selects.map(({ value }) => value).join(','));
    output.hidden = false;
    output.querySelector('samp').textContent = result.output || '(no output)';
    explanation.hidden = !result.passed;
    setStatus(status, result.passed ? 'Correct.' : 'Not yet. Compare the output with the goal.', result.passed);
    if (result.passed) onSolved();
  });
  form.addEventListener('change', () => {
    setStatus(status, '', null);
    output.hidden = true;
    explanation.hidden = true;
  });
}
