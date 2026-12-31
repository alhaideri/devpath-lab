import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/*
 * Drives an installed Chrome through the DevTools protocol, without any package.
 * Set CHROME_BIN if Chrome is in an unusual place.
 */

const PLACES = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

const KEYS = {
  Enter: { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Tab: { code: 'Tab', windowsVirtualKeyCode: 9 },
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
  ArrowUp: { code: 'ArrowUp', windowsVirtualKeyCode: 38 },
};

export async function launchChrome() {
  const binary = PLACES.find((place) => place && existsSync(place));
  if (!binary) throw new Error('Chrome was not found. Set CHROME_BIN to its location.');
  // A fresh profile: no accounts, cookies, extensions or saved progress.
  const profile = mkdtempSync(join(tmpdir(), 'devpath-chrome-'));
  const child = spawn(binary, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb',
    // The virtual machines of GitHub Actions do not allow the sandbox of Chrome.
    ...(process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let messages = '';
  child.stderr.on('data', (chunk) => { messages = (messages + chunk).slice(-2000); });

  const portFile = join(profile, 'DevToolsActivePort');
  let address = [];
  for (let attempt = 0; address.length < 2; attempt += 1) {
    if (attempt === 200) throw new Error(`Chrome did not start.\n${messages}`);
    await sleep(100);
    if (existsSync(portFile)) address = readFileSync(portFile, 'utf8').trim().split('\n');
  }
  const [port, path] = address;
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error('Chrome did not accept the connection.'));
  });

  const waiting = new Map();
  const listeners = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params, sessionId } = JSON.parse(data);
    if (id === undefined) {
      listeners.get(sessionId)?.(method, params);
      return;
    }
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error.message));
    else resolve(result);
  };
  const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
    lastId += 1;
    waiting.set(lastId, { resolve, reject });
    socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });

  return {
    /** A page in its own, empty browser context, so pages do not share LocalStorage. */
    async newPage() {
      const { browserContextId } = await send('Target.createBrowserContext');
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const page = new Page((method, params) => send(method, params, sessionId));
      listeners.set(sessionId, (method, params) => page.receive(method, params));
      await Promise.all(['Page', 'Runtime', 'Log', 'Network'].map((domain) => page.send(`${domain}.enable`)));
      await send('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId });
      page.close = () => send('Target.disposeBrowserContext', { browserContextId });
      return page;
    },
    async close() {
      const ended = new Promise((resolve) => { child.once('exit', resolve); });
      await send('Browser.close').catch(() => {});
      await Promise.race([ended, sleep(3000)]);
      socket.close();
      // Windows may keep files open for a moment after Chrome has ended.
      for (let attempt = 0; attempt < 20; attempt += 1) {
        try {
          rmSync(profile, { recursive: true, force: true });
          return;
        } catch {
          await sleep(250);
        }
      }
    },
  };
}

class Page {
  /** Errors that the browser reported: exceptions, blocked content and failed requests. */
  problems = [];

  constructor(send) {
    this.send = send;
  }

  receive(method, params) {
    if (method === 'Runtime.exceptionThrown') {
      this.problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      this.problems.push(`${params.entry.text} ${params.entry.url ?? ''}`);
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
      this.problems.push(params.args.map(({ value, description }) => value ?? description).join(' '));
    } else if (method === 'Page.loadEventFired') {
      this.loaded?.();
    }
  }

  async goto(url) {
    const loaded = new Promise((resolve) => { this.loaded = resolve; });
    const { errorText } = await this.send('Page.navigate', { url });
    if (errorText) throw new Error(`${url}: ${errorText}`);
    await loaded;
  }

  async reload() {
    const loaded = new Promise((resolve) => { this.loaded = resolve; });
    await this.send('Page.reload');
    await loaded;
  }

  setSize(width, height, options = {}) {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700, ...options });
  }

  setScheme(value) {
    return this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
  }

  /** Run a function in the page and return its result. */
  async run(callback, ...args) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression: `(${callback})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async waitFor(callback, ...args) {
    const end = Date.now() + 5000;
    while (Date.now() < end) {
      if (await this.run(callback, ...args)) return;
      await sleep(40);
    }
    throw new Error(`Nothing happened within 5 seconds: ${callback} ${JSON.stringify(args)}`);
  }

  text(selector) {
    return this.run((query) => document.querySelector(query)?.innerText ?? null, selector);
  }

  /** Click with the mouse. Fails if something else covers the element. */
  async click(selector, index = 0) {
    const point = await this.run((query, position) => {
      const element = document.querySelectorAll(query)[position];
      if (!element) return `${query} does not exist`;
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = element.getClientRects()[0];
      if (!box) return `${query} is not visible`;
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      const top = document.elementFromPoint(x, y);
      return element.contains(top) || top?.contains(element) ? { x, y } : `${query} is covered by ${top?.outerHTML.slice(0, 100)}`;
    }, selector, index);
    if (typeof point === 'string') throw new Error(point);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  }

  type(text) {
    return this.send('Input.insertText', { text });
  }

  async press(key, modifiers = 0) {
    const { text, ...options } = KEYS[key];
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, text, modifiers, ...options });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, modifiers, ...options });
  }

  async screenshot() {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }
}
