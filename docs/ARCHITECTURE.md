# Architecture

## Overview

```text
site/ ──────┐
partials/ ──┼── scripts/build.js ── dist/ ── GitHub Pages
data/ ──────┘
```

The pages are written in HTML. JavaScript in the browser adds the interactive parts: lessons can be read without it, but the tools, the quizzes and the saved progress need it.

| Folder | Content |
|---|---|
| `site/` | Every page as an `index.html` in the folder of its address, plus CSS, browser scripts and images |
| `partials/` | HTML that all pages share: security policy, head, menu and footer |
| `data/` | JSON that only scripts need: playground examples, goals of missions and challenges, recorded PHP output |
| `scripts/` | Build, development server, PHP recorder, browser checks and screenshots |
| `tests/` | Tests for `node --test` |

### The build

`scripts/build.js` copies `site/` to `dist/` and does three things in each page:

1. It replaces `<!-- include: partials/header.html -->` with that file, and `{{root}}` in it with the `data-root` of the page.
2. It marks the current page in the menu with `aria-current`.
3. It inserts a file from `data/` where a page asks for it inside `<script type="application/json">`.

## Decisions

**HTML as the source.** Text, structure, quiz answers and code examples are in the page where they appear, so there is one place to read and change them. Shared parts are the exception, because 64 copies of the menu would drift apart. Lists that repeat facts from the pages (`catalog.js`, the sitemap, the menu) are written by hand, and tests compare them with the pages.

**Static pages instead of a single-page application.** Each lesson has its own address and works with the back button, bookmarks and search engines. A page loads only the script it needs.

**No dependencies.** Node.js includes a test runner, a file watcher and a WebSocket client, which is enough for the build, the tests and driving Chrome. The project can still be built in years without updating packages.

**Relative links.** Pages link to each other with relative addresses, so the site works in any folder. Only `404.html` uses absolute links, because GitHub Pages shows it at any address.

**Shared libraries.** `site/assets/js/lib/` contains pure functions without access to the page. The tests import them directly.

## Browser scripts

| File | Task |
|---|---|
| `theme.js` | Applies the saved theme before the page is drawn |
| `main.js` | On every page: progress marks, bookmarks, quizzes, copy buttons |
| `code-colors.js` | Adds syntax colours to code examples, which are plain text in the HTML |
| `catalog.js` | List of lessons, projects and badges for calculating progress |
| `store.js` | The only file that reads and writes LocalStorage |
| `lib/progress.js` | Rules for streaks, badges, the next lesson and data validation |
| `editor.js` | Code editors and preview |
| `web-checks.js` | Checks for HTML and CSS challenges |
| `shell/` | File system, parser, interpreter, commands and goals |
| `terminal-ui.js` | The visible terminal |
| `pages/*.js` | One small entry point for each interactive page |

### Saved data

Progress is one versioned object under the key `devpath.progress`. `cleanState()` checks everything that is read from storage or from an imported file and drops what it does not know. Preferences and drafts have keys of their own. When storage is blocked, the site works until the page is closed and tells the visitor.

### The shell

1. `parser.js` turns a line or script into a tree. An unfinished command asks for another line.
2. `shell.js` expands words and runs the tree. Each command receives input and output functions, which makes pipes and redirection the same for all commands.
3. `commands.js` contains the commands. Each has its usage and options next to the code, and `man` prints them.
4. `vfs.js` is the file system with owners and permissions.

A step limit, a depth limit and an output limit end commands that would run forever. Input is never evaluated as JavaScript. Arithmetic has its own small parser.

The simulator covers what the lessons teach. It is not a complete Bash: `case`, arrays and here-documents are missing, commands in the background finish at once, and the network knows only fictional hosts.

### PHP Lab

An exercise is a form whose code contains `select` elements. `npm run record` reads it from the page, runs all combinations and stores the output in `data/`. Tests require that exactly one combination is right.

## Security

- The Content Security Policy allows only scripts and styles from the site itself. Pages contain no inline scripts.
- The highlighter escapes all text, and other scripts insert text with `textContent`.
- The preview frame has a sandbox without `allow-scripts`. It keeps `allow-same-origin` so that challenge checks can measure the page. This combination is safe only because scripts are blocked, and a test protects the attribute. The policy of the site also applies inside the frame. Pages with a preview allow inline styles and images from other hosts, because learners write both.
- GitHub Pages cannot send custom headers, so the policy is a `meta` element. `frame-ancestors` does not work there, which means that other sites can embed this one. There is no account and no sensitive action to protect.

## Tests

- **`npm test`** reads the content back from the pages and checks it for completeness, runs the PHP examples, compares shell sessions with the simulator, solves all missions, sends random input to the parser, and examines the finished pages (well-formed HTML, links, ids, headings, labels, colour contrast, forbidden code).
- **`npm run check`** starts headless Chrome with an empty profile. It opens every page at three widths and looks for errors and horizontal overflow. Then it uses every feature with mouse and keyboard, and solves all challenges.

GitHub Actions runs both before each deployment.
