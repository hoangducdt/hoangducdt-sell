<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell)

> **OPERATING RULES & TOKEN SAVING (MANDATORY FOR AI AGENTS):**
>
> 1. **Status:** `[ ]` = not done / in progress (in sections 1–5). Done and tested → mark `[x]` and **move the line to `docs/DONE.md`** (do not read that file when starting new work); the log lives in `docs/X.Y-*.md`.
> 2. **Minimal-read principle (Strict Context Isolation):** when asked to do item `X.Y`, read **ONLY** the spec file linked at that item (`docs/X.Y-*.md`) and the source files listed inside it. **NEVER** read the whole `docs/` directory or unrelated items. To find another file: look it up in `docs/architecture.md` first.
> 3. **Size limit & splitting rule (Atomic Task Rule):**
>    - Each file in `docs/` serves **one single goal**, at most **<= 120 lines and <= 15KB** (or a scope of **<= 3 code/config files**).
>    - If an item exceeds this threshold while planning or executing, you **MUST stop and split** it into sub-items (`X.Y.1`, `X.Y.2`...) with matching `docs/` files before writing code.
> 4. **Update after finishing:** write progress/technical notes into the matching `docs/X.Y-*.md` file (status `[x] Done`), mark `[x]` and move the line to `docs/DONE.md`. A section with no open work gets a "done" line; it is never left empty. Template for a new item: `docs/_TEMPLATE.md`.
> 5. **Labels `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** next to an item = severity per `docs/4.3-pre-release-audit.md`; work from high to low.
> 6. **Multi-step / multi-session work:** the item file has a **"▶ LÀM TIẾP TỪ ĐÂY"** section (what is done, what is in progress, running processes, next command) — update it at every commit and before stopping. Do not renumber old items; new work goes into that item's own file. Full general rules: `AGENTS.md`.
> 7. **Section order:** "Optimization & pre-release verification" is always the last section; a new section goes before it.

---

## 1. Core architecture & installation (Shell / Installer)

- *(done: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(no open work — done: `docs/DONE.md`)*

## 3. Quickshell UI (Shell UI & Modules)

- *(done: `docs/DONE.En.md`; round of 2026-12-09/10 `5.54`–`5.73`, 2026-12-12 `5.74`, 2026-12-14 `5.75`–`5.90`, 2026-12-15 `5.91`–`5.95`, 2026-12-20 `5.96`–`5.97` (real-run check 2026-12-15; `5.76`, `5.79`, `5.84`, `5.87`, `5.90`, `5.91` need hardware / a newer niri / SDDM, not checked), verified on the real machine 2026-12-09/10)*

## 4. Features

- [ ] `6.160` `MEDIUM` Sell's own Google Drive integration reusing the OneDrive daemon (runs for real beside OneDrive; the Google app ships with it; left: token check from 2026-12-28; audit F and the reruns by reviewers 1 and 3 are complete, 77 / 77 findings fixed, 0 CRITICAL / HIGH open, the `gdrive` group listed in the installer: [`6.160.8`](docs/6.160.8-gdrive-audit.En.md)) → `docs/6.160-google-drive.En.md`
- [ ] `6.169` `MEDIUM` Managing Docker in Sell: data folder, containers / images / volumes / networks, compose stacks, automation (code + tests done, checks on a real computer left) → `docs/6.169-docker-manager.En.md`
- [ ] `6.155` `MEDIUM` Steam games show a black screen when launched via `steam://rungameid` (from both the shell and a terminal, cause unknown) → `docs/6.155-steam-cold-black-screen.En.md`
- [ ] `6.171` `MEDIUM` Sell's file manager: browsing, cloud drives, file chooser, archives (after `6.170`) → `docs/6.171-file-manager.En.md`
- [ ] `6.175` `MEDIUM` Drop the packages Sell already replaces: `zenity`, `cliphist`, `swappy`, `ffmpegthumbnailer`, `slurp` → `docs/6.175-drop-replaced-packages.En.md`
- [ ] `6.176` `MEDIUM` Sell's video and music player → `docs/6.176-media-player.En.md`
- [ ] `6.177` `MEDIUM` Sell's PDF viewer → `docs/6.177-pdf-viewer.En.md`
- [ ] `6.178` `MEDIUM` Extend the performance view: GPU per process, grouping by app, a longer history → `docs/6.178-performance-view.En.md`
- [ ] `6.142` `LOW` Previews for tiled / other-workspace windows — waiting for a niri release with window capture + Quickshell support (checked 2026-12-17) → `docs/6.142-window-capture-wait.En.md`
- [ ] `6.172` `LOW` Sell's own login manager (security review done, waiting for a trial on a real computer, service + Quickshell greeter, fast user switching) sharing the lock screen's code; no third party, SDDM goes once it is done → `docs/6.172-greeter.En.md`
- [ ] `6.179` `LOW` Sell's download manager → `docs/6.179-download-manager.En.md`
- [ ] `6.180` `LOW` Add and edit printers in Settings → `docs/6.180-printer-setup.En.md`
- [ ] `6.181` `LOW` Night light without `wlsunset` → `docs/6.181-own-night-light.En.md`

## 5. Audit fixes

- *(nothing open; audits 3–14 are all fixed, latest 2026-12-25: audit 14 `4.40`, `4.40.1`; `R2#9` of audit 12 kept by decision → `docs/DONE.En.md`)*

## 6. Optimization & pre-release verification

- *(no open work — done: `docs/DONE.md`; tag `v1.0.0` + Release + Discussions: `../hoangducdt-dot/docs/5.9-community-release.En.md`)*
