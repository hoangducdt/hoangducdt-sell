<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# 项目路线图 — Hoàng Đức Sell (hoangducdt-sell)

> **运行规则与节省 token（AI agent 必须遵守）：**
>
> 1. **状态：** `[ ]` = 未做 / 进行中（第 1–5 节）。完成并测试通过 → 标记 `[x]` 并**把该行移到 `docs/DONE.md`**（开始新工作时不要读该文件）；日志写在 `docs/X.Y-*.md`。
> 2. **最小阅读原则（Strict Context Isolation）：** 被要求做 `X.Y` 项时，**只**读该项链接的规格文件（`docs/X.Y-*.md`）及其中列出的源文件。**绝对不要**读整个 `docs/` 目录或无关的项。需要找其他文件：先查 `docs/architecture.md`。
> 3. **大小限制与拆分规则（Atomic Task Rule）：**
>    - `docs/` 中每个文件只服务**一个目标**，长度最多 **<= 120 行且 <= 15KB**（或影响范围 **<= 3 个代码/配置文件**）。
>    - 如果某项在规划或执行时超过该阈值，**必须先停下并拆分**为子项（`X.Y.1`、`X.Y.2`……）及对应的 `docs/` 文件，然后再写代码。
> 4. **完成后更新：** 把进度/技术笔记写入对应的 `docs/X.Y-*.md`（状态 `[x] 已完成`），标记 `[x]` 并把该行移到 `docs/DONE.md`。新项模板：`docs/_TEMPLATE.md`。
> 5. **项旁的 `CRITICAL`/`HIGH`/`MEDIUM`/`LOW` 标签** = 按 `docs/4.3-pre-release-audit.md` 的严重程度；从高到低处理。
> 6. **多步骤 / 多会话的工作：** 项文件带有 **"▶ LÀM TIẾP TỪ ĐÂY"** 一节（已完成、进行中、正在运行的进程、下一条命令）——每次提交时以及停止前更新。不要给旧项重新编号；新增工作写入该项自己的文件。完整通用规则：`AGENTS.md`。
> 7. **章节顺序：**“优化与发布前审核”始终是最后一节；新章节插在它之前。

---

## 1. 核心架构与安装（Shell / Installer）

- *（已完成：`docs/DONE.md`）*

## 2. Niri 与 Wayland 会话

- *（无进行中的工作——已完成：`docs/DONE.md`）*

## 3. Quickshell 界面（Shell UI 与模块）

- *（已完成：`docs/DONE.md`；2026-12-09/10 这一轮 `5.54`–`5.73`，2026-12-12 `5.74`，2026-12-14 `5.75`–`5.90`，2026-12-15 `5.91`–`5.95`（2026-12-15 实机检查；`5.76`、`5.79`、`5.84`、`5.87`、`5.90`、`5.91` 需要硬件 / 更新的 niri / SDDM，未检查），2026-12-09/10 已在真机上验证）*

## 4. 功能

- [ ] `6.157.1` `HIGH` 在设置中重命名有线网卡（root helper） → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.155` `MEDIUM` 通过 `steam://rungameid` 启动 Steam 游戏时黑屏（从 shell 和终端启动均会出现，原因未明）→ `docs/6.155-steam-cold-black-screen.Zh.md`
- [ ] `6.157.2` `MEDIUM` Ollama 设置（仅在已安装时）：服务、模型 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.3` `MEDIUM` OneDrive 设置（仅在已安装时）：同步、目录、登录 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.4` `MEDIUM` restic 备份（仅在已安装时）：计划、立即运行、恢复 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.5` `MEDIUM` 防火墙：开 / 关、开放端口 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.6` `MEDIUM` 账户：密码、名称、登录 shell、自动登录 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.7` `MEDIUM` 笔记本：合盖操作 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.8` `LOW` 启动时自动挂载的数据盘 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.9` `LOW` 设置中的打印机 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.10` `LOW` 其他磁盘上的 Steam 库 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.157.11` `LOW` 系统语言、Secure Boot、服务 → `docs/6.157-settings-gaps.Zh.md`
- [ ] `6.142` `LOW` 平铺 / 其他工作区窗口的预览画面——等待 niri 发布窗口截图 + Quickshell 支持（2026-12-17 检查）→ `docs/6.142-window-capture-wait.Zh.md`

## 5. 第 10 次审核修复（2026-12-17）

- *（无进行中的工作——已完成：`docs/DONE.md`）*

## 6. 优化与发布前审核

- *（无进行中的工作——已完成：`docs/DONE.md`；tag `v1.0.0` + Release + Discussions：`../hoangducdt-dot/docs/5.9-community-release.Zh.md`）*
