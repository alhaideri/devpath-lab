import { createWorkspace } from '../editor.js';
import { GoalTracker } from '../shell/checks.js';
import { connectSlotForm } from '../slot-form.js';
import { getPreference, setCompleted, setPreference } from '../store.js';
import { Terminal } from '../terminal-ui.js';
import { readPageData, setStatus } from '../ui.js';
import { runWebChecks } from '../web-checks.js';

const challenge = readPageData();
const items = [...document.querySelectorAll('[data-check]')];
const solved = document.querySelector('.solved');

const showGoals = (met) => items.forEach((item, index) => item.classList.toggle('is-met', Boolean(met[index])));

function finish() {
  solved.hidden = false;
  setCompleted('challenge', challenge.id);
}

const types = {
  slots() {
    connectSlotForm(document.querySelector('[data-slots]'), challenge.exercise, finish);
  },

  shell() {
    let tracker = new GoalTracker(challenge.checks);
    new Terminal(document.querySelector('[data-terminal]'), {
      onCommand(shell, line, result) {
        const met = tracker.update(shell, line, result);
        showGoals(met);
        if (met.every(Boolean)) finish();
      },
      onReset() {
        tracker = new GoalTracker(challenge.checks);
        showGoals([]);
      },
    });
  },

  web() {
    const status = document.querySelector('.slots-status');
    const key = `draft.${challenge.id}`;
    const original = { html: challenge.html, css: challenge.css };
    const workspace = createWorkspace(document.querySelector('.playground'), () => {
      setPreference(key, JSON.stringify(workspace.getCode()));
      setStatus(status, '', null);
    });

    let draft = original;
    try {
      draft = { ...original, ...JSON.parse(getPreference(key)) };
    } catch {
      // A damaged draft is ignored.
    }
    workspace.setCode(draft);

    document.getElementById('check').addEventListener('click', async () => {
      // Always measure at the same width, so the result does not depend on the visitor's screen or fonts.
      workspace.frame.style.width = '800px';
      const page = await workspace.render();
      const met = runWebChecks(challenge.checks, page, workspace.getCode());
      workspace.frame.style.width = '';
      const count = met.filter(Boolean).length;
      showGoals(met);
      if (count === met.length) {
        setStatus(status, 'All goals reached.', true);
        finish();
      } else {
        setStatus(status, `${count} of ${met.length} goals reached. The list shows what is missing.`, false);
      }
    });
    document.getElementById('reset').addEventListener('click', () => {
      setPreference(key, null);
      workspace.setCode(original);
      setStatus(status, '', null);
      showGoals([]);
    });
  },
};

types[challenge.type]();
