# Contributing

Corrections and new exercises are welcome.

1. Fork the repository and create a branch.
2. Run `npm run dev` and make your change. There are no packages to install.
3. Run `npm test` and `npm run check`. Both must pass.
4. Open a pull request that explains what changes for the learner.

Some conventions:

- Content is written in short, clear English. Every new command, attribute or function is explained the first time it appears.
- Code examples must work. The output of PHP examples and terminal sessions is tested.
- Pages are plain HTML in `site/`. Use semantic elements, and JavaScript only when HTML and CSS cannot do it.
- After changing a PHP Lab exercise, run `npm run record`.
- The project has no dependencies, and that should stay so.
