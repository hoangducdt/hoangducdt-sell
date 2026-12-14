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

- *(done: `docs/DONE.md`; round of 2026-12-09/10 `5.54`–`5.73`, 2026-12-12 `5.74`, 2026-12-14 `5.75`, verified on the real machine 2026-12-09/10)*
- Round of 2026-12-14 (survey of other Wayland shells, scored by 3 independent reviewers): `5.76`–`5.85`, done in the order below; move each item to `docs/DONE.md` when finished.
- [ ] `5.77` Copy 2FA / OTP codes right from the notification
- [ ] `5.78` Pick and pin the media player when several MPRIS players exist
- [ ] `5.79` Separate idle / lock / sleep thresholds on battery
- [ ] `5.80` Launcher: system-wide file search (plocate / fd)
- [ ] `5.81` Arch / CachyOS news that needs manual intervention before updating
- [ ] `5.82` Keyboard control of notifications and history
- [ ] `5.83` User-defined color templates for other apps
- [ ] `5.84` Lock screen: unlock by fingerprint alongside the password
- [ ] `5.85` Export / import shell config, ask before unfamiliar commands

## 4. Optimization & pre-release verification

- *(no open work — done: `docs/DONE.md`; tag `v1.0.0` + Release + Discussions: `../hoangducdt-dot/docs/5.9-community-release.En.md`)*
