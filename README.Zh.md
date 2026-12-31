<div align="right">
  <a href="README.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="README.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="README.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Hoàng Đức Sell

[![CI](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/ci.yml/badge.svg)](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/codeql.yml/badge.svg)](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/codeql.yml)
![License](https://img.shields.io/badge/license-MIT-green)

> 为 **niri**（Wayland）打造的桌面外壳，使用 **Quickshell** 编写（纯 QML，无 C++ 插件）。状态栏、程序坞、
从屏幕边缘滑出的面板、桌面小组件、锁屏与 SDDM 登录界面风格统一；一切都可在 Settings 中可视化调整。
界面语言为越南语，另附 English 与中文。

网站：<https://hoangducdt.github.io/hoangducdt-sell/zh/>

![Desktop](docs/screenshots/desktop.jpg)

![打开应用启动器、仪表盘、系统面板](docs/screenshots/demo.gif)

| 仪表盘 — 媒体 | 控制中心 |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.jpg) | ![Control centre](docs/screenshots/control-centre.jpg) |
| **Settings — 状态栏** | **Settings — 程序坞** |
| ![Bar](docs/screenshots/settings-bar.jpg) | ![Dock](docs/screenshots/settings-dock.jpg) |

## 功能

- **状态栏**：6 种样式（悬浮、框架、扁平、玻璃、紧凑、贴边），可放在 4 条边，自动隐藏；模块可在各组之间拖放；
  鼠标悬停模块即打开面板；7 种工作区样式（pills、pacman、morph…）；自定义模块（图标 + 一条命令的输出）；
  悬停时钟可查看其他时区。
- **程序坞**：4 条边可选，样式与状态栏相同（状态栏和程序坞不共用一条边——选择对方所在的边即互换），悬停放大图标，
  拖动排列固定的应用，显示窗口数。
- **面板**：仪表盘（概览、带旋转唱片 + 均衡器环的媒体、歌词、系统均衡器、性能、天气），控制中心（亮度、
  分应用音量、Wi-Fi、蓝牙、通知），启动器（应用、计算器、命令、剪贴板、表情、最近文件、在主目录中查找文件、用 `!` 快速翻译），AI 聊天
  （Ollama、Claude Code、Codex CLI、Antigravity CLI），快捷工具（带复选框的便签、计时器 + 番茄钟、二维码），壁纸选择（图片与视频），
  电源菜单。
- **桌面小组件**：时钟（多种样式）、日历、资源（CPU/GPU/VRAM/RAM/多个磁盘/网络——每格独立样式，可拖动排序）、
  天气、音乐、歌词、可视化、便签、计时器、照片。
- **锁屏 + SDDM 登录界面**：与桌面共用同一套小组件，在全屏编辑器中调整（拖放、缩放）；图片/视频背景；PAM（密码、通过 fprintd 的指纹），
  空闲时 / 睡眠前自动锁定。
- **系统**：显示器（位置、缩放、刷新率；按已连接的显示器组合保存显示器配置 —— 插拔扩展坞时自动开关显示器并重新排列，
  可在 设置 → 显示器 → “插拔显示器时自动应用配置” 关闭）、键盘/鼠标、niri 快捷键（不覆盖你的按键）、GTK/图标（主套 + 备用套）/
  光标主题并带真实预览、字体、Plymouth、OSD、热角 + 边缘中点、截图/录屏 + 持续录制（保存刚才的片段）、polkit、
  蓝牙代理；安静时段（按时间段自动勿扰）；笔记本：键盘背光、电池充电上限。
- **Game HUD**（`Mod+Shift+F12`）：玩游戏时显示 FPS + GPU/VRAM/CPU/RAM 面板，FPS 由自带的 Vulkan layer 测量，
  自动识别 Steam 与非 Steam 游戏，无需启动选项。不想测量的程序：加入 设置 → 游戏 → Game HUD 的列表，
  或设置 `SELL_FPS=0`。OpenGL 游戏同样可以测量。
- **音效**：5 套内置音效（柔和、水晶、木质、复古、泡泡），可试听，也可为每个事件指定自己的文件。
- **精简**：设置 → 通用 → 功能 可整体关闭 AI 助手、仪表板、快捷工具、快捷键一览（关闭的部分不会被创建，
  不占内存）；bar 模块、小组件、dock、OSD…本来就可以逐项开关。
- **换机器**：设置 → 通用 → 已保存的配置 可把全部配置导出为一个文件 `~/sell-config-<日期>.json`（AI 的 API key 永远不会随附；带命令的 bar 模块只有在选择“包含命令”时才随附）；导入含有新命令的文件时，外壳会逐条列出命令，只有你同意才会运行。
- **通知与音乐**：通知含 OTP / 2FA 验证码时显示“复制验证码”按钮；用键盘操作通知历史；有多个 MPRIS 播放器时可选择播放器并固定首选；有待更新软件包时在系统面板显示 Arch 新闻；日历事件前提醒（默认 10 分钟），带打开会议链接的按钮。
- **窗口与空闲**：启动器 `#` 过滤窗口（`ws:2`、`app:firefox`），可关闭 / 浮动 / 移到其他工作区；niri 列在屏幕外时在屏幕边缘显示箭头（需要比 26.04 更新的 niri）；使用电池时单独设置关屏 / 睡眠 / 锁屏时间；可在栏上的屏幕共享标签切换来源；在设置中管理指纹。
- **网络与硬盘**：OneDrive 和 Google Drive 以文件夹形式挂载，打开时才下载；按日 / 月统计网络流量并可设上限，标记按流量计费的网络、
  系统代理、隐藏 Wi-Fi、随机 MAC；硬盘即将故障时提前提醒。
- **日常助手**：向当前应用听写（`Mod+Alt+V`）、放大镜（`Mod+Alt+Z`）、麦克风降噪、音乐定时停止、
  将一个屏幕镜像到另一个、应用崩溃提醒、键盘 / 鼠标 / 手柄测试。
- **配色**：取自壁纸（matugen）、预设调色板或自选；导出到 kitty、GTK、Qt、niri、starship；也可为任意应用编写自己的配色模板（`~/.config/hoangducdt/templates`，附 btop、fuzzel、Vesktop、fzf、Alacritty、foot、Ghostty、WezTerm、nvim、pywal 示例）。

## 系统要求

- **CachyOS 或 Arch Linux**（安装脚本使用 `pacman`）。
- **niri 26.04 或更新**。
- **官方仓库中的 Quickshell 0.3.2**（`sudo pacman -S quickshell`），或 `quickshell-git`（AUR，Quickshell 的
  主分支）：外壳每周在这两个版本上检查；git 版本的 API 可能走在前面，出问题时请退回仓库版本
  （`sudo pacman -Rdd quickshell-git && sudo pacman -S quickshell`）。dotfiles 安装器允许在安装时选择
  （`QS_BUILD`）。
- **paru**，用于官方仓库之外的软件包（AUR，例如 Lotus 输入法 `fcitx5-lotus-bin`）。CachyOS：
  `sudo pacman -S paru`。没有 paru 时，这些软件包会被列为未安装。
- 软件包列表：`packages/required.txt`（必需）和 `packages/optional.txt`（按组）。

## 安装

适用于已经装有 niri 的 CachyOS / Arch。若要从 CachyOS "No Desktop" 搭建**整个系统**，请改用
[Hoàng Đức Dot](https://github.com/hoangducdt/hoangducdt-dot)（图形安装程序，会一并安装本外壳）。

```sh
git clone https://github.com/hoangducdt/hoangducdt-sell ~/.local/share/hoangducdt-sell
~/.local/share/hoangducdt-sell/scripts/install.sh --dry-run   # 预览，不做任何更改
~/.local/share/hoangducdt-sell/scripts/install.sh
```

`scripts/install.sh` 依次执行：

| 步骤 | 内容 |
| --- | --- |
| 软件包 | `packages/required.txt` + 在 `packages/optional.txt` 中选择的组。仓库中的软件包用 `pacman` 安装，其余用 `paru` |
| 系统辅助程序 | 仅在选择 `login` 或 `loginmanager` 组时：把 `sddm-install`、`plymouth-video`、`nm-dns`（所有连接共用的 DNS）、`lan-name`（有线网卡名称）、`firewall`（ufw 防火墙）、`autologin`（自动登录）、`lid`（笔记本合盖）、`drives`（开机自动挂载的数据盘）、`docker-dir`（Docker 数据文件夹）、`printers`（添加、重命名、移除打印机）和 `login-ctl`（安装、开启、关闭 Sell 登录管理器）复制到 `/usr/lib/hoangducdt/`（属于 root），并安装 polkit 动作 `org.hoangducdt.sell.policy` |
| CPU 功耗测量服务 | 有 RAPL 计数器的电脑：复制 `/usr/lib/hoangducdt/cpu-power` 以及 `hoangducdt-cpu-power.service`、`.socket`（systemd）；仅在 Game HUD 读取时以无权限的临时账户运行；`--uninstall` 会移除全部三个文件 |
| 链接 | `~/.config/quickshell/hoangducdt` → 仓库；用 `~/.config/quickshell/hoangducdt/scripts/run.sh` 运行 |
| 自动启动 | 写入 `~/.config/niri/sell-autostart.kdl`；向 `~/.config/niri/config.kdl` 添加 6 行 `include "sell-*.kdl"`（先备份，用 `niri validate` 检查，失败则不写入） |
| 服务 | 先询问，再启用 NetworkManager、bluetooth、power-profiles-daemon（机器使用 iwd / systemd-networkd 时跳过 NetworkManager，装有 tlp / auto-cpufreq 时跳过 power-profiles-daemon） |

可选组（`scripts/install.sh --list groups`）：

| 组 | 内容 |
| --- | --- |
| `record` | 录屏（wf-recorder、gpu-screen-recorder）、录制区域（slurp） |
| `mirror` | 将一个屏幕镜像到另一个屏幕（wl-mirror） |
| `disks` | 将磁盘格式化为 NTFS、btrfs、XFS、F2FS |
| `codes` | 二维码 / 条形码：生成（zint）、扫描二维码并识别截图中的文字（zbar、tesseract） |
| `login` | 与外壳主题一致的 SDDM 登录界面 + Plymouth 开机画面 |
| `loginmanager` | Sell 自己的登录管理器（实验性，在本机编译：go、gcc、jq） |
| `voice` | 语音转文字：AI 标签页和向应用听写（本机运行 whisper.cpp，用 wtype 输入） |
| `input` | 越南语输入法 fcitx5 + Lotus（AUR，需要 paru） |
| `look` | 与外壳共用的 GTK / 光标主题 |
| `files` | 启动器 `@` 中的文件搜索：plocate（索引，快速；安装后运行 `sudo updatedb` 并启用 `plocate-updatedb.timer`）或 fd |
| `photos` | 文件管理器：照片拍摄日期和无损旋转 JPEG（exiv2、jpegtran） |
| `archives` | 文件管理器：在沙箱中压缩、解压（bubblewrap），打开加密的 7z / rar（7zip） |
| `pdf` | Sell 的 PDF 阅读器（poppler-glib、python-gobject、python-cairo），在沙箱中读取文件（bubblewrap） |
| `torrent` | Sell 的下载器：种子和磁力链接（libtorrent-rasterbar） |
| `fingerprint` | 用指纹解锁屏幕，在设置中录入 / 删除手指（fprintd、python-gobject） |
| `onedrive` | OneDrive：文件打开时才下载、始终保留在此设备上、释放空间、托盘图标、文件管理器菜单（go、fuse3） |
| `gdrive` | Google Drive：与 OneDrive 相同（同一程序和软件包）；Docs / Sheets / Slides 在浏览器中打开；在设置中登录 |
| `ed2k` | Sell 下载器：eD2k 文件链接（aMule 在后台运行） |
| `cliphist` | 旧式剪贴板历史：只在保留尚未迁移到 Sell 剪贴板存储的旧历史时需要 |

`scripts/install.sh` 的选项：

| 选项 | 作用 |
| --- | --- |
| `--dry-run` | 只打印将要执行的操作 |
| `--yes` | 不提问（所有问题都回答"是"） |
| `--groups a,b` / `all` / `none` | 直接指定可选组，不逐组询问 |
| `--link-only` | 不安装软件包，只链接外壳并让 niri 自动启动它 |
| `--no-services` | 不启用系统服务 |
| `--list required` / `groups` / `<组>` | 列出软件包 |
| `--uninstall` | 卸载（见[卸载 / 恢复](#卸载--恢复)） |

安装后登录 niri（或在已运行的 niri 会话中执行 `~/.config/quickshell/hoangducdt/scripts/run.sh`）。

- 无需手动添加 include：安装程序已加入全部 6 个片段 `sell-colors.kdl`、`sell-outputs.kdl`、`sell-input.kdl`、
  `sell-layout.kdl`、`sell-binds.kdl`、`sell-autostart.kdl`。若缺少某个，对应的 Settings 页面会显示
  "自动添加 include" 按钮。
- 配色：外壳会生成 `sell-theme.conf`（kitty）、`sell.css`（GTK）、`sell-colors.kdl`（niri）和 Qt 调色板，并
  **添加一行**——向 `kitty.conf` 添加 `include sell-theme.conf`，向 `gtk.css` 添加 `@import url("sell.css");`，
  向 `config.fish` 添加一行 `STARSHIP_CONFIG`——仅当该行尚不存在时。每次写入都经过
  `scripts/app-cfg-write.sh` 并带备份。每一项都可在 Settings 中关闭（`appearance.export.*` 键）。
- 登录 / 开机画面：安装 `login` 组（`scripts/install.sh --groups login`），然后 Settings → 登录 →
  编辑小组件 / 应用。需要 root 的步骤通过 `pkexec` 运行 `/usr/lib/hoangducdt` 中的辅助程序（会要求输入密码）。

### 合并到现有的 niri 配置

安装程序不会改动你自己的配置：它只在 `~/.config/niri/config.kdl` 的**末尾**添加 6 行 `include "sell-*.kdl"`
（先备份，并用 `niri validate` 检查），而 `sell-*.kdl` 文件起初是空的。

- **快捷键：** `sell-binds.kdl` 由 `niri/sell.kdl` 生成，并**跳过你已绑定的按键**，因此不会与你的按键冲突。
  同一个按键出现在两个 include 文件中时，niri 采用后面那个文件里的；同一个文件内按键重复则 niri 报配置错误。
- **布局、键盘与鼠标、显示器、颜色：** 只有当你在设置中修改时，外壳才会写入 `sell-layout.kdl`、`sell-input.kdl`、
  `sell-outputs.kdl`、`sell-colors.kdl`。不要在 `config.kdl` 和 `sell-*.kdl` 文件中设置同一个值：想保留自己的值，
  就不要在设置中改动该项（或从 `sell-*.kdl` 文件中删除那一行）。
- **自启动：** `sell-autostart.kdl` 负责启动外壳；如果 `config.kdl` 中已有其他状态栏 / 通知 / 锁屏在自启动，
  请把它们关掉，避免两个同时运行。
- 卸载：`scripts/install.sh --uninstall` 会移除这些 include 行（以及随附的注释行）；`config.kdl` 恢复原样。

### 仅从 AUR 软件包安装外壳（不使用 dot）

软件包 `hoangducdt-sell-bin`（跟随发布版本）自带在 GitHub Actions 上为 x86_64 和 aarch64 构建的 `sell-files`、`sell-clip`、`sell-get`、`sell-night`、`sell-drive`，因此不下载 `go`；它的 PKGBUILD 附在 GitHub 的每个发布版本中。软件包 `hoangducdt-sell-git`（跟随 `main`
分支）在打包时于本机构建这些二进制（`go` 只是 `makedepends`，之后可以卸载）。两者都把外壳放到
`/usr/share/hoangducdt-sell`；必需的软件包是它的依赖，可选分组是它的 `optdepends`。PKGBUILD 在仓库中（`packaging/aur/`，由 `node scripts/gen-aur.js` 生成）——
在发布到 AUR 之前，请手动构建：

```sh
git clone https://github.com/hoangducdt/hoangducdt-sell /tmp/sell && cd /tmp/sell/packaging/aur
makepkg -si                 # 构建 + 安装（拉取依赖）
hoangducdt-sell-setup       # 每个用户一次：链接 ~/.config/quickshell/hoangducdt、在 niri 中自动启动、服务
hoangducdt-sell-setup --groups onedrive   # （可选）OneDrive：安装 fuse3；sell-drive 已随软件包提供
```

`-bin` 软件包上架 AUR 之前：从 GitHub 发布页下载 `PKGBUILD-hoangducdt-sell-bin`，在空文件夹中保存为
`PKGBUILD`，然后在该处运行 `makepkg -si`（不需要 `go`）。

随系统更新（软件包上架 AUR 后用 `paru -Syu`，或再次 `makepkg -si`）。从软件包安装的版本没有 git，
所以 设置 → 关于 中的“新功能”不显示。

## 快捷键

外壳的按键定义在 `niri/sell.kdl` 中；外壳据此生成 `~/.config/niri/sell-binds.kdl`。**你已在 niri 配置中绑定的按键
保持不变**——外壳只占用空闲的按键（或启动的程序已不再安装的按键）。Settings → 快捷键 会列出哪些按键已使用、
哪些被跳过以及原因。

| 按键 | 作用 |
| --- | --- |
| Mod+Space | 启动器（`=` 计算器，`>` 命令，`;` 剪贴板，`:` 表情，`*` 最近文件，`@` 查找文件，`#` 已打开的窗口，`~` 壁纸，`?` 网页搜索，`!` 快速翻译，`+` 安装软件包，`%` 日历与待办，`&` 文本片段） |
| Mod+V | 剪贴板历史 |
| Mod+S | 系统面板（声音、网络…） |
| Mod+D | 仪表盘 |
| Mod+A | 快捷操作 |
| Mod+I | AI 聊天 |
| Mod+, | Settings |
| Mod+Shift+Return | 壁纸选择 |
| Mod+Shift+Q | 电源菜单（锁定、注销、关机…） |
| Mod+Alt+V | 听写：说话，文字输入到当前窗口（Esc 或再次按下停止） |
| Mod+Shift+N | 开关勿扰模式 |
| Mod+Shift+F12 | 开关游戏数据面板（Game HUD） |
| Mod+Ctrl+R | 重新加载外壳（QML；更新后请完全重启） |
| Mod+/ | 快捷键表 |
| Mod+Alt+L | 锁屏 |
| Mod+Alt+S | 开关 Orca 屏幕阅读器 |
| Mod+Alt+Z | 在定格的屏幕画面上使用放大镜 |
| Mod+Alt+Return | 在当前窗口的目录中打开终端 |
| Print / Ctrl+Print / Alt+Print | 截取区域 / 整个屏幕 / 窗口 |
| Mod+Shift+R / Mod+Alt+R | 录屏（开始/停止）/ 录制一个区域 |
| Mod+Shift+Alt+R | 保存刚才的片段（持续录制，设置 → 通用） |
| Mod+Ctrl+Alt+R | 暂停 / 继续录屏（gpu-screen-recorder） |
| Alt+Tab / Alt+Shift+Tab | 切换窗口（向前 / 向后） |
| 音量、麦克风、媒体、亮度键 | 音量、静音、播放/暂停、上一首/下一首、亮度（锁屏时也有效） |

niri 的默认配置已经绑定了其中一些按键：`Mod+D`（fuzzel）、`Mod+V`、`Mod+I`、`Mod+,`、`Mod+Shift+R`、
`Mod+Ctrl+R`、`Print`、`Ctrl+Print`、`Alt+Print`、`Mod+Alt+L`（swaylock）。在你删除或修改 `~/.config/niri/config.kdl` 中对应的行之前，
这些按键仍归 niri 所有（未安装 fuzzel 时 `Mod+D` 会让给外壳）。锁屏：删除上述 swaylock 那一行后使用 `Mod+Alt+L`（电源菜单中始终有，
或使用 `qs -c hoangducdt ipc call lock lock`）。

用 hoangducdt-dot 安装的机器：它的按键文件同样把 `Mod+Shift+R`、`Mod+,` 和 `Mod+Ctrl+R` 留给 niri（把窗口并入列、调整列 / 窗口大小），因此开始录屏、打开设置和重新加载外壳请用状态栏按钮、系统面板或 IPC。

## 命令行（IPC）

```sh
qs -c hoangducdt ipc show                                  # 所有命令
qs -c hoangducdt ipc call shell settingsPage "Màn hình"    # 打开某个 Settings 页面（使用越南语名称）
qs -c hoangducdt ipc call lock lock                        # 锁屏
qs -c hoangducdt ipc call lock edit                        # 编辑锁屏 / 登录界面的小组件
qs -c hoangducdt ipc call wallpaper set ~/Pictures/a.jpg
qs -c hoangducdt ipc call config set bar.position '"left"'
qs -c hoangducdt ipc call notifs activateLatest            # 还有：dismissLatest、copyCode（最新一条通知）
qs -c hoangducdt ipc call notifs action 2                  # 最新弹窗的第 2 个按钮（按钮上显示的编号）
qs -c hoangducdt ipc call media nextPlayer                 # 还有：prevPlayer、pinPlayer（音乐播放器）
qs -c hoangducdt ipc call config set desktop.widgets " $(jq -c '.desktop.widgets' file.json)"   # 一个参数；列表需前导空格（qs 会拆分以 [ 开头的参数）
```

## 配置与数据

| 路径 | 内容 |
| --- | --- |
| `~/.config/hoangducdt/config.json` | 配置（修改后自动重新加载；默认值在 `lib/defaults.js`） |
| `~/.local/state/hoangducdt/` | 状态（壁纸、AI 历史…） |
| `~/.local/state/hoangducdt/niri-backups/` | 外壳每次修改 `config.kdl` 之前的备份 |
| `~/.local/state/hoangducdt/cfg-backups/` | 外壳每次修改 `kitty.conf`、`gtk.css`、`config.fish`、`starship.toml`、Claude Code 配置之前的备份 |
| `~/.local/state/hoangducdt/template-backups/` | 配色模板输出路径上原有的、非外壳写入的文件，首次覆盖前的备份 |
| `~/.cache/hoangducdt/` | 缓存（缩略图、缩放后的壁纸、预览…），可以删除 |
| `~/.config/niri/sell-*.kdl` | 外壳生成的 niri 片段 |

AI 服务商的 API 密钥保存在密钥环（Secret Service，`gnome-keyring`）中，绝不写入 `config.json`。

## 更新

```sh
git -C ~/.local/share/hoangducdt-sell pull --ff-only
~/.local/share/hoangducdt-sell/scripts/install.sh   # 新版本需要更多软件包时；可安全地重复运行
```

文件变化时外壳会自动重新加载。如果安装了 `login` 组，请再次运行 `scripts/install.sh --groups login`，
以更新 `/usr/lib/hoangducdt` 中的辅助程序副本。

## 卸载 / 恢复

```sh
~/.local/share/hoangducdt-sell/scripts/install.sh --uninstall --dry-run   # 预览
~/.local/share/hoangducdt-sell/scripts/install.sh --uninstall
```

`--uninstall` 会删除链接 `~/.config/quickshell/hoangducdt`、`config.kdl` 中所有 `include "sell-*.kdl"` 行
（带备份 + 校验），以及外壳添加到 `kitty.conf`、`gtk.css`、`config.fish` 的行，并删除颜色模板生成的文件（之后被您修改过的除外）。它**不会**卸载软件包，并保留
`~/.config/hoangducdt`、`~/.local/state/hoangducdt` 中的数据。如果您在外壳中设置过自动登录、合盖、自定义 DNS 或有线网卡名，它会先询问再撤销这些设置（需要 sudo；`--yes`：直接撤销）。
Docker 自动任务（备份、自动更新、监视）会被关闭并移除。如果移动过 Docker 数据文件夹，`/etc/systemd/system` 中的 `var-lib-docker.mount` 和 `var-lib-containerd.mount` 会保留，以便 Docker 继续运行；若要把数据移回 `/var/lib`，请在卸载前于“设置 → Docker”中点击“恢复默认”。
其余部分如有需要请手动处理：

```sh
# 登录 / 开机画面（如果已应用）
sudo bash ~/.local/share/hoangducdt-sell/scripts/sddm-install.sh restore
sudo plymouth-set-default-theme -R bgrt
# login 组的辅助程序与 polkit 动作
sudo rm -r /usr/lib/hoangducdt /usr/share/polkit-1/actions/org.hoangducdt.sell.policy
# 外壳生成的文件
rm ~/.config/niri/sell-*.kdl ~/.config/kitty/sell-theme.conf ~/.config/gtk-3.0/sell.css ~/.config/gtk-4.0/sell.css
```

若要把某个配置文件恢复到外壳修改之前的样子，从 `~/.local/state/hoangducdt/niri-backups/` 或
`~/.local/state/hoangducdt/cfg-backups/` 中把需要的版本复制回原处。

## 故障排除

### 登录后看不到状态栏

1. 外壳是否在运行：`qs list`。若没有，打开 kitty 运行 `~/.config/quickshell/hoangducdt/scripts/run.sh`，直接在终端中查看错误。
2. 查看最近一次运行的日志：`qs log -c hoangducdt`（加 `-f` 持续跟踪）。
3. 日志提示 Qt 版本不匹配（Quickshell 编译时使用的 Qt 与当前安装的不同）：用 dotfiles 安装程序配置的机器
   会在每次 Qt 更新后在后台自动重建 quickshell（见 `journalctl -u hoangducdt-quickshell-rebuild`；来自 AUR 的 git 版 `quickshell-git` 不会自动重建）。
   仍不匹配时请重建（设置 → 关于 → 剩余步骤，或直接运行）。从仓库重新安装 quickshell 包**无法**修复（仍是同一构建）：

   ```sh
   ~/dotfiles/scripts/rebuild-quickshell.sh
   ```

4. 装有 `quickshell-git` 且更新后外壳出错：退回仓库版本（见[系统要求](#系统要求)）。
5. niri 没有启动外壳：检查 `~/.config/niri/config.kdl` 中是否有 `include "sell-autostart.kdl"`，且
   `niri validate` 不报错；若缺少该行，运行 `scripts/install.sh --link-only`。

### 其他

- 外壳的某个按键没有反应：该按键已在你自己的 niri 配置中绑定——见 Settings → 快捷键。
- `config.json` 有语法错误：外壳会发送带有出错行的通知，并在 Settings 中显示红色横幅（打开文件 · 恢复默认——
  出错的文件会保留为 `config.json.broken-<时间>`）。
- 重启外壳：设置 → 关于 → 重启，或 `qs kill -c hoangducdt; ~/.config/quickshell/hoangducdt/scripts/run.sh -n -d -c hoangducdt`（`Mod+Ctrl+R` 只重新加载 QML）。

## 开发

```sh
node --test 'tests/*.test.js'  # lib/*.js 中的纯逻辑（QML 与 node 均可运行）
scripts/lint.sh             # qmllint
scripts/dev-nested.sh       # 在窗口中运行嵌套的 niri，外壳在其中运行
```

结构：`shell.qml`（根）· `modules/`（状态栏、程序坞、面板、设置、锁屏、小组件…）· `services/`（单例：音频、
网络、niri、配置…）· `components/` · `lib/`（纯逻辑，有测试）· `sddm/hoangducdt/`（登录主题）· `scripts/` ·
`packages/`。代码地图：[docs/architecture.md](docs/architecture.Zh.md)；进行中的工作：[ROADMAP.md](ROADMAP.Zh.md)。
如何贡献：[CONTRIBUTING.Zh.md](CONTRIBUTING.Zh.md)。提问：
[Discussions](https://github.com/hoangducdt/hoangducdt-sell/discussions)。报告安全问题：[SECURITY.Zh.md](SECURITY.Zh.md)。行为准则：[CODE_OF_CONDUCT.Zh.md](CODE_OF_CONDUCT.Zh.md)。无障碍：[ACCESSIBILITY.Zh.md](ACCESSIBILITY.Zh.md)。

## 许可证

MIT——见 [LICENSE](LICENSE)。致谢：[CREDITS.md](CREDITS.md)。
