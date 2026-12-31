# DevPath Lab

An interactive website for learning HTML, CSS, PHP and Linux/Bash, from the first tag to a finished project.

**Live site: [alhaideri.github.io/devpath-lab](https://alhaideri.github.io/devpath-lab/)**. It is free and needs no account.

[![Site](https://github.com/alhaideri/devpath-lab/actions/workflows/site.yml/badge.svg)](https://github.com/alhaideri/devpath-lab/actions/workflows/site.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1a7446.svg)](LICENSE)

![Landing page with all lessons drawn as a transit map](docs/screenshots/home.png)

## What it offers

- **32 lessons in four paths**, each at beginner, intermediate and advanced level. Every lesson has explanations, working code, common mistakes, an exercise with a solution, and a quiz with instant feedback.
- **Playground** for HTML and CSS with a live preview at desktop, tablet and phone width.
- **Terminal simulator** with its own file system, processes and network. It understands pipes, redirection, variables, loops, functions, permissions and scripts, and offers eight missions.
- **PHP Lab** in which you complete real code and see the real output of every choice, including warnings.
- **12 challenges** that are checked in the browser, with hints and solutions, and **four final projects** with requirements and interview questions.
- **Dashboard** with progress, quiz results, activity, streaks and 14 badges, plus bookmarks and searchable cheat sheets.
- Light and dark theme, full keyboard support, and layouts for phone, tablet and desktop.

| | |
|---|---|
| ![A CSS lesson](docs/screenshots/lesson.png) | ![The playground](docs/screenshots/playground.png) |
| ![The terminal simulator in the dark theme](docs/screenshots/terminal.png) | ![The PHP Lab in the dark theme](docs/screenshots/php-lab.png) |
| ![The dashboard with example progress](docs/screenshots/dashboard.png) | <img src="docs/screenshots/mobile-home.png" alt="Landing page on a phone" width="48%"> <img src="docs/screenshots/mobile-lesson.png" alt="A PHP lesson on a phone" width="48%"> |

## How it is built

The site is static: HTML, CSS and vanilla JavaScript, with **no framework, no npm packages, no server and no database**. Every page is a hand-editable HTML file in [`site/`](site), written with semantic elements, and four stylesheets in [`site/assets/css/`](site/assets/css) contain the whole design. JavaScript is used only for what HTML and CSS cannot do: the terminal, the editors, the quizzes and saved progress. Progress stays in the LocalStorage of the visitor's browser.

The only build step copies `site/` and fills in the parts that all pages share, such as the menu ([`scripts/build.js`](scripts/build.js), about 50 lines).

| Folder | Content |
|---|---|
| [`site/`](site) | All pages, stylesheets, browser scripts and images |
| [`partials/`](partials) | Menu, footer and the shared part of the head |
| [`data/`](data) | Data for scripts: playground examples, goals and recorded PHP output |
| [`scripts/`](scripts) | Build, development server and tools |
| [`tests/`](tests) | Tests for `node --test` |

Some parts that were interesting to solve:

- **A shell without a server.** [`shell/`](site/assets/js/shell) contains a parser, an interpreter and about 80 commands that work on a file system in memory. Limits stop endless loops and recursion. A test compares the sessions printed in the lessons with what the simulator really prints.
- **Real PHP output on a static host.** GitHub Pages cannot run PHP. Each exercise has a fixed set of choices, and `npm run record` runs every combination with PHP and stores the output. Tests repeat this to detect differences.
- **Checking HTML and CSS by result.** Challenges measure the rendered page (position, size, computed style) instead of comparing text, so different solutions can pass.
- **Safe previews.** User code runs in a sandboxed frame without scripts, and a strict Content Security Policy covers every page.

[Architecture](docs/ARCHITECTURE.md) explains the structure and the decisions, [Design system](docs/DESIGN_SYSTEM.md) the visual language, and [Roadmap](docs/ROADMAP.md) what is done and what could follow.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install.

```bash
git clone https://github.com/alhaideri/devpath-lab.git
cd devpath-lab
npm run dev
```

Open <http://localhost:8000/devpath-lab/>. The site is rebuilt when you change a file. Reload the page to see the result.

| Command | What it does |
|---|---|
| `npm run dev` | Builds the site and serves it at port 8000 |
| `npm run build` | Writes the finished site to `dist/` |
| `npm test` | Tests the content, the shell, the code examples and the finished pages |
| `npm run check` | Opens every page in headless Chrome at three sizes and uses every feature |
| `npm run check -- URL` | Does the same with a published copy |
| `npm run record` | Records the PHP Lab output again after a change |
| `npm run screenshots` | Creates the pictures in this file |

PHP 8.2 or newer with `pdo_sqlite` is optional. Without it, the tests that run PHP are skipped. Set `PHP_BIN` or `CHROME_BIN` if a program is not found.

## Publish your own copy

1. Fork the repository and replace `https://alhaideri.github.io/devpath-lab/` with your address in `site/`, `partials/` and `package.json`. Do the same with `/devpath-lab/` in `site/404.html`.
2. Under **Settings > Pages**, choose **GitHub Actions** as the source.
3. Push to `main`. The [workflow](.github/workflows/site.yml) tests the site and publishes it.

`dist/` contains plain files, so any static web host works too.

## Add or change content

To change a lesson, edit its page, for example [`site/learn/css/grid/index.html`](site/learn/css/grid/index.html). The quiz is part of the page: `data-correct` marks the right answer.

For a new lesson, copy an existing page and add the lesson to the page of its path, the landing page, `partials/header.html`, `site/sitemap.xml` and `site/assets/js/catalog.js`. Run `npm test` afterwards. It finds missing entries, wrong output and broken links.

## License

[MIT](LICENSE) © 2026 Abdullah Alhaideri
