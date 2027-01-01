<div align="right">
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="CONTRIBUTING.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="CONTRIBUTING.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Contributing to Hoàng Đức Sell

Thanks for wanting to help. This page explains how to set up a checkout, run the checks and send a
change.

## Setting up

You need a CachyOS / Arch machine with niri ≥ 26.04 and Quickshell 0.3.2 from the repo
(`quickshell-git` works too, see [Requirements](README.En.md#requirements)), plus `nodejs` (tests) and `qt6-declarative` (`qmllint`).

```sh
git clone https://github.com/<your-account>/hoangducdt-sell
cd hoangducdt-sell
scripts/install.sh --dry-run        # see which packages are needed
scripts/link.sh                     # ~/.config/quickshell/hoangducdt → this checkout
scripts/dev-nested.sh               # an isolated nested niri (own D-Bus, config, runtime; power-off blocked), shell from the repo
scripts/readme-shots.sh             # retakes the README screenshots in a nested niri, personal details replaced by neutral ones
```

`scripts/link.sh` never overwrites `~/.config/quickshell/hoangducdt` when it is a real directory. The
shell reloads by itself when a file changes; read QML errors with `qs log -c hoangducdt`. Check
things in a real session through IPC (`qs -c hoangducdt ipc show`) and screenshots.

## Checks

```sh
node --test 'tests/*.test.js'     # pure logic (lib/*.js), the login screen layout, scripts with fake system commands
scripts/lint.sh                     # qmllint
scripts/smoke-headless.sh           # the shell in a headless compositor (cage), own buses: it loads, no QML errors
scripts/smoke-tour.sh               # as CI: the shell in a headless niri, every panel / Settings page / style opened (~90 s)
scripts/quickshell-next.sh          # as the "Quickshell next" CI: builds Quickshell master in a container, then the smoke run
shellcheck -S warning scripts/*.sh dev/*.sh dev/fake-cups/* .githooks/*   # as in CI
npx eslint .                        # JavaScript (eslint.config.js; install for the run: npm i --no-save eslint@9 @eslint/js@9 globals)
ruff check .                        # Python (ruff.toml)
actionlint                          # GitHub Actions workflows
(cd onedrive && go vet ./... && go run honnef.co/go/tools/cmd/staticcheck@2026.2.2 ./...)   # Go
npx markdownlint-cli2 "**/*.md"     # as in CI (config: .markdownlint-cli2.yaml)
```

After changing a Settings page, run `node scripts/gen-settings-index.js` (a test fails if you
forget). CI runs all of the above on every pull request.

## Rules

1. **Test first, fix the root cause.** Write a test that reproduces the bug (see it fail), then fix it.
   Do not hide warnings and do not guess: read the code and the docs first. Pure logic goes in
   `lib/*.js` so node can test it.
2. **UI strings are written in Vietnamese** through `I18n.tr("…")` (`qs.services`), with the English
   and Chinese translations in `lib/i18n.js` (a test reports untranslated strings).
3. **UI** takes its values from `Theme` (`qs.theme`) and its settings through `Config.get/set`
   (`qs.config`). Styles and values are picked with visual preview tiles, not drop-down lists.
4. **Never touch a real config in tests.** Tests use isolated trees (temporary `HOME`/`XDG_*`,
   `cp -rL` copies).
5. **User files are written only through the safe writers**: `scripts/niri-cfg-write.sh` (niri
   config, checked on a copy with `niri validate` before writing) and `scripts/app-cfg-write.sh`
   (kitty, GTK, fish, starship, Claude Code). Both back up to `~/.local/state/hoangducdt/*-backups`
   and keep symlinks.
6. **Structural changes** (a new folder, a main data flow, a new service): update the two diagrams in
   [docs/architecture.md](docs/architecture.En.md) in the same commit.
7. **One item per task**: add an item to [ROADMAP.md](ROADMAP.En.md) and a `docs/X.Y-name.md` file from
   [docs/_TEMPLATE.md](docs/_TEMPLATE.En.md) (about 120 lines at most; split into sub-items when larger).
   When done, log the notes in that file and tick `[x]`.
8. Quickshell 0.3.2: `component X:` inside a `PanelWindow` root file does not work (use a separate
   file); a `Repeater` inside a `Singleton` creates nothing (use `Instantiator`); `set`/`unset` cannot
   be signal names.
9. Docs and code talk only about this project; credits to other projects go in
   [CREDITS.md](CREDITS.md).
10. **Three-language docs:** every document at the repository root (except `CHANGELOG.md`, `CREDITS.md`)
    and in `docs/`, `ROADMAP.md` included, comes in Vietnamese (`X.md`, the source), English (`X.En.md`) and
    Chinese (`X.Zh.md`). A change to one goes to all three in the same
    commit; `tests/translations.test.js` fails when they drift apart.
11. **No comments in the code** (tests, scripts and workflows included): the code speaks for itself, the reason
    goes in the docs, the commit or a test's name. Kept: lines a tool reads (shebang, `shellcheck …`…), `TODO …` and
    the only comment in an empty `catch { }` block. `node scripts/comments.js` lists them, `--fix` removes them;
    `tests/no-comments.test.js` refuses them.

## Commits

- An imperative summary line saying **what**; a body saying **why** (and how it was checked when
  useful). Example: `fix(dock): keep pinned order when an app is removed`.
- Commit with your own git identity (`git config user.name` / `user.email`).
- One complete task per commit: tests, lint and docs go with the change.

## Pull requests

1. Fork and branch from `main`.
2. Run every [check](#checks); attach screenshots for UI changes.
3. Open the pull request as ready for review (not a draft): describe the problem, the fix, how you
   checked it, and the ROADMAP item it belongs to.
4. CI must be green. Reviewers may ask for more tests or for the change to be split.

## Questions

Questions, ideas and showing off your setup: [Discussions](https://github.com/hoangducdt/hoangducdt-sell/discussions).
Bug reports and concrete feature requests: open a [GitHub issue](https://github.com/hoangducdt/hoangducdt-sell/issues). Security problems must **not**
go into a public issue — see [SECURITY.En.md](SECURITY.En.md).

By taking part in the project you agree to follow the code of conduct: [CODE_OF_CONDUCT.En.md](CODE_OF_CONDUCT.En.md).

By contributing you agree that your change is released under the project's MIT license.
