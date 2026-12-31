import { FileSystem, createDir, createFile } from './vfs.js';

/* The computer that the simulator pretends to be. Lessons and missions rely on this content. */

const LOG = `203.0.113.5 GET /index.html 200
198.51.100.7 GET /old-page 404
203.0.113.5 GET /style.css 200
192.0.2.44 GET /index.html 200
203.0.113.5 GET /courses 200
198.51.100.7 GET /favicon.ico 404
198.51.100.7 GET /index.html 200
203.0.113.5 GET /courses/php 200
192.0.2.44 GET /contact 500
198.51.100.7 GET /courses 200
203.0.113.5 GET /index.html 200
203.0.113.5 GET /contact 500
`;

const APP_LOG = `2026-03-02 09:00:01 INFO  Application started
2026-03-02 09:04:12 WARN  Slow query: 812 ms
2026-03-02 09:15:47 ERROR Mail server did not answer
2026-03-02 09:15:52 INFO  Mail sent on second attempt
2026-03-02 09:31:05 ERROR Contact form failed: missing table
`;

export function createSystem() {
  const mtime = new Date(2026, 2, 2, 9, 0);
  const file = (content, options) => createFile(content, { mtime, ...options });
  const dir = (children, options) => createDir(children, { mtime, ...options });
  const root = { owner: 'root' };

  const fs = new FileSystem(dir({
    bin: dir({}, root),
    etc: dir({
      hostname: file('devpath\n', root),
      hosts: file('127.0.0.1 localhost\n127.0.1.1 devpath\n', root),
      passwd: file('root:x:0:0:root:/root:/bin/bash\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nlearner:x:1000:1000:Learner:/home/learner:/bin/bash\n', root),
      shadow: file('root:*:19700:0:99999:7:::\n', { ...root, mode: 0o640 }),
      nginx: dir({ 'nginx.conf': file('server {\n    listen 80;\n    root /var/www/html;\n}\n', root) }, root),
    }, root),
    home: dir({
      learner: dir({
        '.bashrc': file('# Settings for interactive shells\nalias ll="ls -l"\n'),
        documents: dir({
          'notes.txt': file('Linux notes\nEverything is a file.\nSmall tools, joined by pipes.\n'),
          'todo.txt': file('Learn pipes\nWrite a backup script\nRead about permissions\n'),
        }),
        logs: dir({ 'access.log': file(LOG), 'app.log': file(APP_LOG) }),
        'old-draft.md': file('# Draft\n\nThis text is no longer needed.\n'),
        scripts: dir({ 'hello.sh': file('#!/usr/bin/env bash\n\necho "Hello from Bash"\n') }),
      }),
    }, root),
    root: dir({}, { ...root, mode: 0o700 }),
    tmp: dir({}, { ...root, mode: 0o777 }),
    var: dir({
      log: dir({ syslog: file('Mar  2 09:00:00 devpath systemd[1]: Started nginx.service\n', root) }, root),
      www: dir({ html: dir({ 'index.html': file('<!doctype html>\n<title>It works</title>\n<h1>It works</h1>\n', root) }, root) }, root),
    }, root),
  }, root));

  const processes = [
    { pid: 1, user: 'root', cpu: '0.0', mem: '0.3', command: '/sbin/init' },
    { pid: 612, user: 'root', cpu: '0.0', mem: '0.4', command: 'nginx: master process' },
    { pid: 613, user: 'www-data', cpu: '0.1', mem: '0.6', command: 'nginx: worker process' },
    { pid: 840, user: 'mysql', cpu: '0.4', mem: '4.1', command: '/usr/sbin/mysqld' },
    { pid: 1201, user: 'learner', cpu: '0.0', mem: '0.2', command: '-bash' },
    { pid: 1337, user: 'learner', cpu: '97.8', mem: '1.9', command: './endless-loop.sh' },
  ];

  const hosts = {
    'localhost': { address: '127.0.0.1', status: 200 },
    'example.com': { address: '192.0.2.10', status: 200 },
    'shop.example.com': { address: '192.0.2.20', status: 503 },
  };

  return { fs, processes, hosts };
}
