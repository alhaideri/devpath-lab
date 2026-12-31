import { GoalTracker } from '../shell/checks.js';
import { setCompleted } from '../store.js';
import { Terminal } from '../terminal-ui.js';
import { readPageData } from '../ui.js';

const { missions, intro } = readPageData();
let active = null;

function start(details) {
  const mission = missions.find(({ id }) => id === details.dataset.mission);
  active = {
    id: mission.id,
    title: details.querySelector('summary span').textContent,
    items: [...details.querySelectorAll('[data-check]')],
    tracker: new GoalTracker(mission.checks),
    isSolved: false,
  };
  for (const item of active.items) item.classList.remove('is-met');
}

const terminal = new Terminal(document.querySelector('[data-terminal]'), {
  intro,
  onCommand(shell, line, result) {
    if (!active) return;
    const met = active.tracker.update(shell, line, result);
    active.items.forEach((item, index) => item.classList.toggle('is-met', met[index]));
    if (met.every(Boolean) && !active.isSolved) {
      active.isSolved = true;
      terminal.print(`Mission complete: ${active.title}`, 'terminal-hint');
      setCompleted('mission', active.id);
    }
  },
  onReset() {
    const open = document.querySelector('.mission[open]');
    if (open) start(open);
  },
});

for (const details of document.querySelectorAll('[data-mission]')) {
  details.addEventListener('toggle', (event) => {
    if (event.target !== details) return;
    if (details.open) {
      start(details);
      terminal.reset();
      terminal.print(`Mission started: ${active.title}`, 'terminal-hint');
    } else if (active?.id === details.dataset.mission) {
      active = null;
    }
  });
}
