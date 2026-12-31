# Architecture

## Overview

```text
content/*.json ──┐
templates/*.js ──┼── scripts/build.js ── dist/ ── GitHub Pages
site/ ───────────┘
```

The build script renders every page completely. JavaScript in the browser adds the interactive parts: lessons can be read without it, but the tools, the quizzes and the saved progress need it.

| Folder | Content |
|---|---|
| `content/` | Lessons, quizzes, challenges, missions, projects, cheat sheets and badges as JSON |
| `templates/` | Functions that turn content into HTML |
| `site/` | Files that are copied as they are: CSS, browser scripts and images |
| `scripts/` | Build, development server, PHP recorder, browser checks and screenshots |
| `tests/` | Tests for `node --test` |

## Decisions

**Static pages instead of a single-page application.** Each lesson has its own address and works with the back button, bookmarks and search engines. A page loads only the script it needs.

**No dependencies.** Node.js includes a test runner, a file watcher and a WebSocket client, which is enough for the build, the tests and driving Chrome. The project can still be built in years without updating packages.

**Relative links.** `createLinks()` calculates links from the depth of the page, so the site works in any folder. Only `404.html` uses absolute links, because GitHub Pages shows it at any address.

**Shared libraries.** `site/assets/js/lib/` contains pure functions without access to the page. The build uses the same highlighter and text formatter as the browser, and the tests import them directly.

## Browser scripts

| File | Task |
|---|---|
| `theme.js` | Applies the saved theme before the page is drawn |
| `main.js` | On every page: progress marks, bookmarks, quizzes, copy buttons |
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

An exercise is a template with `{{slots}}` and a list of options for each slot. `npm run record` runs all combinations and stores the output. Tests require that exactly one combination is right.

## Security

- The Content Security Policy allows only scripts and styles from the site itself. Pages contain no inline scripts.
- `html` templates escape every value unless it is marked as safe.
- The preview frame has a sandbox without `allow-scripts`. It keeps `allow-same-origin` so that challenge checks can measure the page. This combination is safe only because scripts are blocked, and a test protects the attribute. The policy of the site also applies inside the frame. Pages with a preview allow inline styles and images from other hosts, because learners write both.
- GitHub Pages cannot send custom headers, so the policy is a `meta` element. `frame-ancestors` does not work there, which means that other sites can embed this one. There is no account and no sensitive action to protect.

## Tests

- **`npm test`** checks the content for completeness, runs the PHP examples, compares shell sessions with the simulator, solves all missions, sends random input to the parser, and examines the generated pages (links, ids, headings, labels, colour contrast, forbidden code).
- **`npm run check`** starts headless Chrome with an empty profile. It opens every page at three widths and looks for errors and horizontal overflow. Then it uses every feature with mouse and keyboard, and solves all challenges.

GitHub Actions runs both before each deployment.
