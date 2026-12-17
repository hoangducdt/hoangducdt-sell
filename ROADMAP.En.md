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
> 4. **Update after finishing:** write progress/technical notes into the matching `docs/X.Y-*.md` file (status `[x] Done`), mark `[x]` and move the line to `docs/DONE.md`. Template for a new item: `docs/_TEMPLATE.md`.
> 5. **Labels `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** next to an item = severity per `docs/4.3-pre-release-audit.md`; work from high to low.
> 6. **Multi-step / multi-session work:** the item file has a **"▶ LÀM TIẾP TỪ ĐÂY"** section (what is done, what is in progress, running processes, next command) — update it at every commit and before stopping. Do not renumber old items; new work goes into that item's own file. Full general rules: `AGENTS.md`.
> 7. **Section order:** "Optimization & pre-release verification" is always the last section; a new section goes before it.

---

## 1. Core architecture & installation (Shell / Installer)

- *(done: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(no open work — done: `docs/DONE.md`)*

## 3. Quickshell UI (Shell UI & Modules)

- *(done: `docs/DONE.md`; round of 2026-12-09/10 `5.54`–`5.73`, 2026-12-12 `5.74`, 2026-12-14 `5.75`–`5.90`, 2026-12-15 `5.91`–`5.95` (real-run check 2026-12-15; `5.76`, `5.79`, `5.84`, `5.87`, `5.90`, `5.91` need hardware / a newer niri / SDDM, not checked), verified on the real machine 2026-12-09/10)*

## 4. Features

- [ ] `6.147` `MEDIUM` Per-game profiles (RGB, HUD, crosshair, power, Do Not Disturb, keyboard layout) → `docs/6.147-game-profiles.En.md`
- [ ] `6.148` `MEDIUM` Post-session report (duration, FPS, 1% low, temperature, power draw) and per-game history → `docs/6.148-session-report.En.md`
- [ ] `6.149` `MEDIUM` GitHub chip on the bar for CI and code scanning alerts on open PRs → `docs/6.149-github-chip.En.md`
- [ ] `6.150` `LOW` Game library in the launcher (Steam, Heroic, Lutris, cover art and playtime) → `docs/6.150-game-library.En.md`
- [ ] `6.151` `LOW` Couch mode for controlling the shell with a gamepad → `docs/6.151-couch-mode.En.md`
- [ ] `6.152` `LOW` Event-driven RGB lighting (music, temperature, notifications) → `docs/6.152-rgb-reactive.En.md`
- [ ] `6.153` `LOW` Docker panel in the dashboard (containers, logs, images) → `docs/6.153-docker-panel.En.md`
- [ ] `6.154` `LOW` Wake-on-LAN tile in the system panel → `docs/6.154-wake-on-lan.En.md`
- [ ] `6.142` `LOW` Previews for tiled / other-workspace windows — waiting for a niri release with window capture + Quickshell support (checked 2026-12-17) → `docs/6.142-window-capture-wait.En.md`

## 5. Audit 10 fixes (2026-12-17)

- *(no open work — done: `docs/DONE.md`)*

## 6. Optimization & pre-release verification

- *(no open work — done: `docs/DONE.md`; tag `v1.0.0` + Release + Discussions: `../hoangducdt-dot/docs/5.9-community-release.En.md`)*
