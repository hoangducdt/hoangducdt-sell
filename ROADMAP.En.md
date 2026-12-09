<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell)

> **OPERATING RULES & TOKEN SAVING (MANDATORY FOR AI AGENTS):**
>
> 1. **Status:** `[ ]` = not done / in progress (in sections 1–4). Done and tested → mark `[x]` and **move the line to `docs/DONE.md`** (do not read that file when starting new work); the log lives in `docs/X.Y-*.md`.
> 2. **Minimal-read principle (Strict Context Isolation):** when asked to do item `X.Y`, read **ONLY** the spec file linked at that item (`docs/X.Y-*.md`) and the source files listed inside it. **NEVER** read the whole `docs/` directory or unrelated items. To find another file: look it up in `docs/architecture.md` first.
> 3. **Size limit & splitting rule (Atomic Task Rule):**
>    - Each file in `docs/` serves **one single goal**, at most **<= 120 lines and <= 15KB** (or a scope of **<= 3 code/config files**).
>    - If an item exceeds this threshold while planning or executing, you **MUST stop and split** it into sub-items (`X.Y.1`, `X.Y.2`...) with matching `docs/` files before writing code.
> 4. **Update after finishing:** write progress/technical notes into the matching `docs/X.Y-*.md` file (status `[x] Done`), mark `[x]` and move the line to `docs/DONE.md`. Template for a new item: `docs/_TEMPLATE.md`.
> 5. **Labels `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** next to an item = severity per `docs/4.3-pre-release-audit.md`; work from high to low.
> 6. **Multi-step / multi-session work:** the item file has a **"▶ LÀM TIẾP TỪ ĐÂY"** section (what is done, what is in progress, running processes, next command) — update it at every commit and before stopping. Do not renumber old items; new work goes into that item's own file. Full general rules: `CLAUDE.md`.

---

## 1. Core architecture & installation (Shell / Installer)

- *(no open work — done: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(no open work — done: `docs/DONE.md`)*

## 3. Quickshell UI (Shell UI & Modules)

- *(done: `docs/DONE.md`; round of 2026-12-09 `5.54`–`5.65`, verified on the real machine 2026-12-09)*
- [ ] `5.66` `HIGH` Bugs found while auditing duplicated logic (stripped `đ`, drive monitoring, fixed temp files, clipboard restarting forever) → `docs/5.66-dup-audit-bugs.En.md`
- [ ] `5.67` `MEDIUM` Consolidate shared drawer / modal windows, input fields, menu rows → `docs/5.67-shared-windows.En.md`
- [ ] `5.68` `MEDIUM` Consolidate Settings controls and the services' process pattern → `docs/5.68-shared-settings-services.En.md`
- [ ] `5.69` `LOW` Consolidate `lib/` helpers and `scripts/lib.sh` → `docs/5.69-shared-helpers.En.md`
- [ ] `5.70` `LOW` Shared library for root helpers (separate security review) → `docs/5.70-root-helper-lib.En.md`

## 4. Optimization & pre-release verification

- [ ] `4.3` Pre-release audit (both repos, rules) — round 5 (2026-12-06/07) `NEEDS FIXES` → fixed (`4.25*`, dot `4.28*`); round 6 when the user says so → `docs/4.3-pre-release-audit.md` (log of the rounds: `docs/4.3.2-audit-log.md`)
- [ ] `4.3.1` `HIGH` Audit round 5 (after dot `4.15` + `4.21` + `4.20`; including the community batch: dot `4.18`–`4.21`, shell `4.24`) (history reset, `v1.0.0`, 2026-12-06) → `docs/4.3.1-audit5-and-history-reset.md`
- *(tag + Release + Discussions, after the repos are recreated: `../hoangducdt-dot/ROADMAP.En.md` — `5.9`)*
