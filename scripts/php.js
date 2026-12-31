import { spawnSync } from 'node:child_process';

/*
 * Runs PHP on a developer's computer or in CI, to record and verify the output of code examples.
 * The published site never runs PHP.
 */
const PHP = process.env.PHP_BIN ?? 'php';
// Xdebug changes the format of errors and of var_dump.
const env = { ...process.env, XDEBUG_MODE: 'off' };

export function phpAvailable() {
  const result = spawnSync(PHP, ['-r', 'echo extension_loaded("pdo_sqlite") ? "ok" : "no";'], { encoding: 'utf8', env });
  return result.stdout === 'ok';
}

export function runPhp(code) {
  const { stdout } = spawnSync(
    PHP,
    ['-d', 'display_errors=1', '-d', 'html_errors=0', '-d', 'log_errors=0', '-d', 'error_reporting=-1'],
    { input: code, encoding: 'utf8', timeout: 10_000, env },
  );
  return cleanErrors(stdout.replaceAll('\r\n', '\n'));
}

/** Remove file paths and stack traces, which differ between computers. */
function cleanErrors(output) {
  return output
    .replace(/\nStack trace:[\s\S]*?thrown in [^\n]*/g, '')
    .replace(/ in (?:Standard input code|php shell code|-|\S*[\\/]\S*)(?: on line |:)(\d+)/g, ' on line $1')
    .replace(/^\n+(?=(?:Warning|Fatal error|Deprecated|Parse error|Notice):)/, '');
}

export function lintPhp(code) {
  const result = spawnSync(PHP, ['-l'], { input: code, encoding: 'utf8', env });
  return result.status === 0 ? null : result.stdout + result.stderr;
}
