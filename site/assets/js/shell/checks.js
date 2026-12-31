import { HOME } from './vfs.js';

/** Remembers what happened in a shell and compares it with the goals of a mission or challenge. */
export class GoalTracker {
  constructor(checks) {
    this.checks = checks;
    this.seen = checks.map(() => false);
  }

  /** Call this after each command. Returns one boolean for each goal. */
  update(shell, line, result) {
    const output = result.output.map(({ text }) => text).join('').replace(/\n+$/, '');
    return this.checks.map((check, index) => {
      // Commands and output count once they have happened. Files and processes must be right at the end.
      if (check.type === 'command') this.seen[index] ||= new RegExp(check.matches).test(line.trim());
      else if (check.type === 'output') this.seen[index] ||= new RegExp(check.matches, 'm').test(output) && isWhole(check.matches, output);
      else if (check.type === 'process') this.seen[index] = shell.processes.some(({ pid }) => pid === check.pid) === check.running;
      else if (check.type === 'file') this.seen[index] = checkFile(check, shell.fs);
      else throw new Error(`Unknown goal: ${check.type}`);
      return this.seen[index];
    });
  }
}

/** A pattern from ^ to $ must describe the complete output, not one of its lines. */
const isWhole = (pattern, output) => !(pattern.startsWith('^') && pattern.endsWith('$')) || new RegExp(pattern).test(output);

function checkFile(check, fs) {
  let node = null;
  try {
    node = fs.get(check.path.replace('~', HOME));
  } catch {
    return false;
  }
  if (check.exists === false) return node === null;
  if (!node) return false;
  return (!check.kind || node.type === check.kind)
    && (!check.contains || node.content?.includes(check.contains))
    && (!check.matches || new RegExp(check.matches).test(node.content ?? ''))
    && (!check.mode || (node.mode & Number.parseInt(check.mode, 8)) !== 0)
    && (!check.exactMode || node.mode === Number.parseInt(check.exactMode, 8));
}
