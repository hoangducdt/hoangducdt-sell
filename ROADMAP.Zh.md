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
> 4. **完成后更新：** 把进度/技术笔记写入对应的 `docs/X.Y-*.md`（状态 `[x] 已完成`），标记 `[x]` 并把该行移到 `docs/DONE.md`。没有未完成工作的章节写一行“已完成”，不留空。新项模板：`docs/_TEMPLATE.md`。
> 5. **项旁的 `CRITICAL`/`HIGH`/`MEDIUM`/`LOW` 标签** = 按 `docs/4.3-pre-release-audit.md` 的严重程度；从高到低处理。
> 6. **多步骤 / 多会话的工作：** 项文件带有 **"▶ LÀM TIẾP TỪ ĐÂY"** 一节（已完成、进行中、正在运行的进程、下一条命令）——每次提交时以及停止前更新。不要给旧项重新编号；新增工作写入该项自己的文件。完整通用规则：`AGENTS.md`。
> 7. **章节顺序：**“优化与发布前审核”始终是最后一节；新章节插在它之前。

---

## 1. 核心架构与安装（Shell / Installer）

- *（已完成：`docs/DONE.md`）*

## 2. Niri 与 Wayland 会话

- *（无进行中的工作——已完成：`docs/DONE.md`）*

## 3. Quickshell 界面（Shell UI 与模块）

- *（已完成：`docs/DONE.Zh.md`；2026-12-09/10 这一轮 `5.54`–`5.73`，2026-12-12 `5.74`，2026-12-14 `5.75`–`5.90`，2026-12-15 `5.91`–`5.95`，2026-12-20 `5.96`–`5.97`（2026-12-15 实机检查；`5.76`、`5.79`、`5.84`、`5.87`、`5.90`、`5.91` 需要硬件 / 更新的 niri / SDDM，未检查），2026-12-09/10 已在真机上验证）*

## 4. 功能

- [ ] `6.160` `MEDIUM` Sell 自己的 Google Drive 集成，复用 OneDrive 守护进程（已与 OneDrive 同时真实运行；Google 应用已内置；还剩自 2026-12-28 起的令牌检查；审计 F 及审查员 1、3 的复审均已完成，已修复 77 / 77 个问题，无未解决的 CRITICAL / HIGH，`gdrive` 组已在安装器中列出：[`6.160.8`](docs/6.160.8-gdrive-audit.Zh.md)） → `docs/6.160-google-drive.Zh.md`
- [ ] `6.169` `MEDIUM` 在 Sell 中管理 Docker：数据文件夹、容器 / 镜像 / 卷 / 网络、compose 项目、自动化（代码 + 测试完成，尚待真机检查） → `docs/6.169-docker-manager.Zh.md`
- [ ] `6.155` `MEDIUM` 通过 `steam://rungameid` 启动 Steam 游戏时黑屏（从 shell 和终端启动均会出现，原因未明）→ `docs/6.155-steam-cold-black-screen.Zh.md`
- [ ] `6.171` `MEDIUM` Sell 的文件管理器：浏览文件、云盘、文件选择框、压缩包（在 `6.170` 之后） → `docs/6.171-file-manager.Zh.md`
- [ ] `6.175` `MEDIUM` 移除 Sell 已有替代的软件包：`zenity`、`cliphist`、`swappy`、`ffmpegthumbnailer`、`slurp` → `docs/6.175-drop-replaced-packages.Zh.md`
- [ ] `6.176` `MEDIUM` Sell 的视频与音乐播放器 → `docs/6.176-media-player.Zh.md`
- [ ] `6.177` `MEDIUM` Sell 的 PDF 阅读器 → `docs/6.177-pdf-viewer.Zh.md`
- [ ] `6.178` `MEDIUM` 扩展性能视图：每个进程的 GPU、按应用分组、更长的历史 → `docs/6.178-performance-view.Zh.md`
- [ ] `6.142` `LOW` 平铺 / 其他工作区窗口的预览画面——等待 niri 发布窗口截图 + Quickshell 支持（2026-12-17 检查）→ `docs/6.142-window-capture-wait.Zh.md`
- [ ] `6.172` `LOW` Sell 自己的登录管理器（安全审查已完成，等待实体机试验，服务 + Quickshell 欢迎程序，快速切换用户），与锁屏共用代码；不使用第三方，完成后移除 SDDM → `docs/6.172-greeter.Zh.md`
- [ ] `6.179` `LOW` Sell 的下载管理器 → `docs/6.179-download-manager.Zh.md`
- [ ] `6.180` `LOW` 在设置中添加和编辑打印机 → `docs/6.180-printer-setup.Zh.md`
- [ ] `6.181` `LOW` 不依赖 `wlsunset` 的夜间护眼 → `docs/6.181-own-night-light.Zh.md`

## 5. 审计修复

- *（没有未完成项；第 3–14 次审计均已修复，最近一次 2026-12-25：第 14 次 `4.40`、`4.40.1`；第 12 次的 `R2#9` 按决定保持不变 → `docs/DONE.Zh.md`）*

## 6. 优化与发布前审核

- *（无进行中的工作——已完成：`docs/DONE.md`；tag `v1.0.0` + Release + Discussions：`../hoangducdt-dot/docs/5.9-community-release.Zh.md`）*
