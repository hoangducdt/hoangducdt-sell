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

## 4. 新功能

- [ ] `6.82` 存储与清理：磁盘图表、大文件、清理 pacman/journal 缓存
- [ ] `6.83` 合并的“关于本机”页面 + 重命名主机（hostname）
- [ ] `6.84` 按空闲阈值执行自定义命令（到达时、恢复时、睡眠前/后）
- [ ] `6.85` 界面密度（紧凑/宽松）
- [ ] `6.86` Dock：弹出文件夹、回收站按钮、启动器按钮、溢出按钮
- [ ] `6.87` 自定义模块：信号刷新、运行条件、自动重跑、为空时隐藏
- [ ] `6.88` 选项：项目数量上限、源应用关闭后保留内容、删除前确认
- [ ] `6.89` 锁屏：以模糊截图作为背景
- [ ] `6.90` 将手机通知镜像到 shell（设备图标、按设备分组）
- [ ] `6.91` 带版本或命令驱动自动的配置备份/恢复
- [ ] `6.92` 工作区窗口数标签
- [ ] `6.93` 栏上常驻滑块（音量、亮度、麦克风、键盘背光）
- [ ] `6.94` 多种样式的 Alt-Tab（轮播、网格、紧凑）、MRU、包含最小化窗口
- [ ] `6.95` 栏上聚焦窗口控制按钮（关闭 / 全屏 / 浮动）
- [ ] `6.96` 输入错误时的 Levenshtein 模糊匹配
- [ ] `6.97` 剪贴板图片的操作按钮（打开 satty/gimp）
- [ ] `6.98` 按级别/服务筛选的 `journalctl` 错误日志页
- [ ] `6.99` 壁纸切换条件/播放列表（时间、黎明、天气、电池、接入显示器；ANY/ALL）+ 按一天时段的壁纸
- [ ] `6.100` 查找手机 / ping
- [ ] `6.101` 快速切换 DNS（Cloudflare/Google/Quad9/自定义）
- [ ] `6.102` 蓝牙：选择 A2DP 编码（AAC/LDAC/aptX）+ 通过 OBEX 发送文件
- [ ] `6.103` 启动器中的浏览器书签（Firefox/Chromium）
- [ ] `6.104` SSH 插件（来自 `~/.ssh/config`/known_hosts）、密钥、在终端中运行
- [ ] `6.105` 带预览（图片/文本/PDF）的文件搜索，拖放文件到应用
- [ ] `6.106` 输入框中的 Emacs 风格编辑键（Ctrl+A/E/W/U/K）
- [ ] `6.107` 锁屏上的通知（显示/隐藏内容、锁屏上的按钮）
- [ ] `6.108` 固件更新（fwupd）
- [ ] `6.109` 桌面快捷方式（应用/URL/命令磁贴）
- [ ] `6.110` Tmux/zellij：列出、连接、重命名、删除会话
- [ ] `6.111` 运行任意 shell 命令（`$ cmd`）/ 在终端中运行，记住历史
- [ ] `6.112` 定位服务（GeoClue）带开关 + 应用使用位置时显示标签；按位置自动设置时区
- [ ] `6.113` 通过 OCR 翻译整屏/区域，将译文覆盖在原位（+ OCR 后查词典/Anki 卡片）
- [ ] `6.114` 游戏内网络测量：ping Cloudflare/Google/路由器、抖动、丢包
- [ ] `6.115` 游戏时的浮动工具栏（音量混合器、笔记、时钟、Discord 静音）
- [ ] `6.116` 按主题分组通知、dismiss-group、组内滚动
- [ ] `6.117` 自定义 System Monitor 小部件：任选传感器，显示样式（仪表/图表/表格）
- [ ] `6.118` 多标签/多文件笔记，弹出为浮动窗口
- [ ] `6.119` 游戏手柄：按键映射、电量显示
- [ ] `6.120` 开关 Orca（屏幕阅读器）+ 指示
- [ ] `6.121` 统计失败 systemd 单元数的标签（system + user）
- [ ] `6.122` 输出聚焦窗口的 cwd（在此处打开终端）
- [ ] `6.123` 编辑内容 + 为剪贴板条目打标签
- [ ] `6.124` 快速切换用户（switch user）+ 会话 runner
- [ ] `6.125` 栏上逐行滚动歌词
- [ ] `6.126` 搜索 fish/bash/zsh 命令历史，Enter 复制
- [ ] `6.127` 系统区域与格式（locale：日期/数字/货币）
- [ ] `6.128` 锁屏：锁定后短暂宽限期（grace）内无需密码
- [ ] `6.129` Folder View / 桌面图标（拖放文件/应用/链接）
- [ ] `6.130` 带用户自添加条目的速查表（自定义分区/行）
- [ ] `6.131` 局域网文件共享（兼容 LocalSend）
- [ ] `6.132` Notch / Dynamic Island 样式栏
- [ ] `6.133` 磁盘上加密剪贴板历史（Secret Service/gpg）
- [ ] `6.134` 内置截图标注/裁剪工具（箭头、方框、文字、模糊）
- [ ] `6.135` 准星覆盖层（圆点/十字，输入 Valorant 代码）
- [ ] `6.136` 悬停 dock/任务栏/切换器图标时的窗口预览（缩略图）

## 5. 优化与发布前审核

- *（无进行中的工作——已完成：`docs/DONE.md`；tag `v1.0.0` + Release + Discussions：`../hoangducdt-dot/docs/5.9-community-release.Zh.md`）*
