<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# 项目路线图 — Hoàng Đức Sell (hoangducdt-sell)

> **运行规则与节省 token（AI agent 必须遵守）：**
>
> 1. **状态：** `[ ]` = 未做 / 进行中（第 1–4 节）。完成并测试通过 → 标记 `[x]` 并**把该行移到 `docs/DONE.md`**（开始新工作时不要读该文件）；日志写在 `docs/X.Y-*.md`。
> 2. **最小阅读原则（Strict Context Isolation）：** 被要求做 `X.Y` 项时，**只**读该项链接的规格文件（`docs/X.Y-*.md`）及其中列出的源文件。**绝对不要**读整个 `docs/` 目录或无关的项。需要找其他文件：先查 `docs/architecture.md`。
> 3. **大小限制与拆分规则（Atomic Task Rule）：**
>    - `docs/` 中每个文件只服务**一个目标**，长度最多 **<= 120 行且 <= 15KB**（或影响范围 **<= 3 个代码/配置文件**）。
>    - 如果某项在规划或执行时超过该阈值，**必须先停下并拆分**为子项（`X.Y.1`、`X.Y.2`……）及对应的 `docs/` 文件，然后再写代码。
> 4. **完成后更新：** 把进度/技术笔记写入对应的 `docs/X.Y-*.md`（状态 `[x] 已完成`），标记 `[x]` 并把该行移到 `docs/DONE.md`。新项模板：`docs/_TEMPLATE.md`。
> 5. **项旁的 `CRITICAL`/`HIGH`/`MEDIUM`/`LOW` 标签** = 按 `docs/4.3-pre-release-audit.md` 的严重程度；从高到低处理。
> 6. **多步骤 / 多会话的工作：** 项文件带有 **"▶ LÀM TIẾP TỪ ĐÂY"** 一节（已完成、进行中、正在运行的进程、下一条命令）——每次提交时以及停止前更新。不要给旧项重新编号；新增工作写入该项自己的文件。完整通用规则：`CLAUDE.md`。

---

## 1. 核心架构与安装（Shell / Installer）

- *（无进行中的工作——已完成：`docs/DONE.md`）*

## 2. Niri 与 Wayland 会话

- *（无进行中的工作——已完成：`docs/DONE.md`）*

## 3. Quickshell 界面（Shell UI 与模块）

- （2026-12-09 这一轮：与其他 Wayland shell 对比 + 4 个子代理投票；按下列顺序进行。）
- [ ] `5.54` 专注模式：勿扰 + 隐藏 bar/dock + 番茄钟 → `docs/5.54-focus-mode.md`
- [ ] `5.55` 有全屏 / 列表中的应用时自动开启游戏模式 → `docs/5.55-auto-game-mode.md`
- [ ] `5.56` 命令面板：在启动器中查找 shell 操作、niri、设置页 → `docs/5.56-command-palette.md`
- [ ] `5.57` 剪贴板：跳过密码 + 固定条目 → `docs/5.57-clipboard-secrets-pin.md`
- [ ] `5.58` 通知：直接在通知内回复 → `docs/5.58-notif-inline-reply.md`
- [ ] `5.59` 无障碍：减少动效 + 高对比度 → `docs/5.59-reduce-motion-contrast.md`
- [ ] `5.60` bar 上的滚动工作区列图 → `docs/5.60-niri-column-map.md`

## 4. 优化与发布前审核

- [ ] `4.3` 发布前审计（两个仓库，规则）——第 5 轮（2026-12-06/07）`NEEDS FIXES` → 已修复（`4.25*`，dot `4.28*`）；第 6 轮待用户要求→ `docs/4.3-pre-release-audit.md`（各轮日志：`docs/4.3.2-audit-log.md`）
- [ ] `4.3.1` `HIGH` 第 5 轮审计（在 dot `4.15` + `4.21` + `4.20` 之后；包括社区这一批：dot `4.18`–`4.21`，shell `4.24`）（历史已重置，`v1.0.0`，2026-12-06）→ `docs/4.3.1-audit5-and-history-reset.md`
- *（tag + Release + Discussions，在重新创建仓库之后：`../hoangducdt-dot/ROADMAP.Zh.md` — `5.9`）*
