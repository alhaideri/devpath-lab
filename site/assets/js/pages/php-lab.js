import { connectSlotForm } from '../slot-form.js';
import { setCompleted } from '../store.js';
import { readPageData } from '../ui.js';

const { exercises } = readPageData();

for (const form of document.querySelectorAll('[data-slots]')) {
  const id = form.dataset.slots;
  connectSlotForm(form, exercises[id], () => setCompleted('exercise', id));
}
