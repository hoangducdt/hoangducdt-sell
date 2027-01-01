<div align="right">
  <a href="architecture.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="architecture.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="architecture.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# 架构 — Hoàng Đức Sell

查找文件的地图：先查这些图，只打开需要的目录/文件（不要扫描整个仓库）。
使用方：`hoangducdt-dot` 安装器（模块 `20-sell.sh`）。本仓库不依赖它：开发、测试、CI 独立运行。

## 图 1 — 结构与主要模块

```mermaid
mindmap
  root((hoangducdt-sell))
    shell.qml
      ShellRoot 加载所有 panel
      IPC qs ipc call
    modules/
      bar · dock · corners – bar 有任务栏、模块抽屉、通知铃铛、OneDrive 和 Google Drive 托盘图标、自定义命令模块、“列”工作区样式 – niri 列图 · edgehints：屏幕边缘的屏外列箭头 · 世界时钟 · 屏幕共享菜单：切换 niri 动态投射来源 · dock: 悬停图标预览窗口
      dashboard · media · network · bluetooth – 配对设备：PairDialog、BtAgent 的 PIN / 确认码 · 性能：PerfView、PerfSparkline、PerfCores、PerfHardware、PerfServices、PerfProcs
      breaks – 全屏休息遮罩、应用时长用尽
      launcher – AI 快速翻译、命令面板：niri 操作 + 设置项 · switcher · quickactions – 计时器 + 番茄钟 + 秒表 + 闹钟 + 源时间，带勾选框的笔记，二维码
      notifications · undo – 撤销提示条 · osd · dictation – 聆听提示条 · osk – 屏幕键盘 · tray · outside – 点击其他显示器 → 关闭
      couch – 沙发模式：手柄用全屏菜单 · gamehud – Game HUD：Overlay 层上的游戏数据面板，鼠标穿透 · crosshair – 准星覆盖层：0;P;… 代码
      apps/ – 拥有独立窗口和进程的应用，根文件为 app-名称.qml：view – 图片查看器 · files – 文件管理器：Windows 11 风格标签页，与 sell-files 通信，压缩包 ArchiveDialog + PackDialog · edit – 文本编辑器与对比：lib/textbuf.js、lib/editcmds.js、DiffTools.qml 双/三栏 + 目录 + Git，通过 scripts/edit-io.sh 读写 · play – 视频与音乐播放器：Engine.qml 使用 mpv + lib/playengine.js，转码 lib/playconvert.js，局域网 LanLink.qml，MPRIS 经 sell-files mpris · pdf – PDF 阅读器：lib/pdf.js，scripts/pdf-worker.py 在沙箱中读取 · get – 下载管理器：GetWindow、GetChoice、GetRow 与 sell-get 通信 · disks – 磁盘：格式化、分区、加密、磁盘镜像
      lock – 密码 + 指纹 · session · polkit
      desktop · widgets – EditSurface：桌面 + 锁屏共用一个编辑器 · wallpaper · background
      settings/pages – 含 AudioPage：AudioMeterBar、AudioChannelsRow、录音与 PipeWire 设备配置
      ai · syspanel · colorpick · ocrtranslate · magnifier · cheatsheet · annotate – 截图标注
    services/
      Niri · Audio · Network · NetProfiles – 每个有线 / 正在使用的 Wi-Fi 配置的 IP、DNS、MTU，经 lan-name 辅助程序设置网卡名称 · NetUsage – 按日、月统计网络流量，每月限额 · CloudDrive – Sell 的一个云盘：通过套接字连接 sell-drive 守护进程，两个实例 OneDriveSell、GoogleDriveSell · OllamaLocal – 本机 Ollama：服务、模型——仅在已安装时 · Backup – 定期 restic 备份：计划、立即运行、恢复——仅在已安装时 · Firewall – ufw 防火墙：开 / 关，通过 firewall helper 开放端口——仅在已安装时 · Account – 账户：密码、名称、shell（经 passwd / chfn / chsh） · Lid – 笔记本合盖，经 lid helper，经 dot-options 保存给安装器 · DataDrives – 开机自动挂载的数据盘：经 drives helper 写 /etc/fstab · SteamLibs – Steam 游戏库：经 app-cfg-write 写 libraryfolders.vdf · SysCfg – 系统语言、控制台键盘、安全启动、系统服务 · VpnExtra – 经 nm-dns 辅助程序统一所有连接的 DNS 与 systemd-resolved，经 dot-options 保存给安装器、按 VPN 的代理 · Location – 定位开关 · RemoteDesktop – wayvnc · AutoRotate – 自动旋转 · NiriBinds – 按文件的用户快捷键 · Osk – 屏幕键盘，经 wtype · Hooks – 按事件运行用户命令 · Media · PwLists – PipeWire 列表由 handler 复制 — 4.17
      Equalizer – 均衡器 + 单声道 · MicClean – 麦克风降噪：PipeWire 的 WebRTC 模块生成的虚拟麦克风 · Cava · Weather · AutoLocation – 按 IP 定位：天气、时区 · OcrTranslate – 屏幕翻译：OCR + AI，覆盖原处 · Magnifier – 定格画面上的放大镜 · Feeds – 小部件 RSS · AirQuality – 空气质量 · MapTiles – OSM 地图瓦片缓存 · SysInfo – 机器数据 + 1 小时历史 · Gamepads – 手柄 + 电量，测试器：游戏页 · MouseDpi – 雷蛇鼠标 DPI 档位：OSD、测试器 · Rgb – 通过 OpenRGB 控制 RGB / ARGB 灯光 · Wol – Wake-on-LAN：系统面板磁贴，经 socat 发送数据包 · Docker – 仪表盘的 Docker 标签页：容器、CPU / 内存、实时日志、限制、镜像、卷、网络 · DockerStacks – compose 项目：运行、更新、通过 scripts/docker-stack.sh 编辑文件 · DockerAuto – Docker 自动化：故障通知、自动重启、新版本、通过 scripts/docker-auto.sh 备份，由用户 systemd 运行 · DockerSetup – Docker 服务及其数据文件夹，通过 docker-dir 辅助程序 · RgbReact – 灯光随音乐 / 温度 / 事件变化，经 scripts/rgb-direct.py · FailedUnits – 失败的 systemd 单元 · Crashes – 应用崩溃提醒：跟踪日志中的 core dump · WindowCwd – 当前窗口目录 · SysLocale – 所有应用的区域与格式：environment.d · LocalSend – 局域网发送文件 · Island – 栏灵动岛活动 · ClipCrypt – 磁盘上加密的剪贴板历史 · AiUsage – AI 用量限额：Codex、Antigravity、Claude Code · Recorder – 录制、暂停、丢弃 + 持续录制
      Battery · Brightness · KbdLight · DisplayProfiles · DisplayApply · DotOptions · ScreenMirror – 屏幕镜像，wl-mirror · PowerProfile · PowerTimer · MediaPause – 锁屏 / 睡眠时暂停播放 · MediaTimer – 媒体睡眠定时，音量渐弱 · Locks
      NiriCfg · AppCfg – 共用 CfgStore · AppWire · Fcitx · Notes · EditLang – 文本编辑器的语言：内置表 + 用户自定义文件 · Undo – 撤销最近的删除
      ShellState · I18n · EmacsKeys – 输入框中的 Emacs 按键 · Sounds – 5 套音效 + 每个事件单独文件 · Paths · Privacy · MicLevel – 正在录音的麦克风电平 · Updates · GameMode · Focus – 专注：勿扰 + 隐藏 bar/dock + 番茄钟 · Welcome · NextSteps – 安装后剩余事项、Qt/Quickshell 版本不一致 · RecentFiles · FileSearch – 启动器 @：plocate / fd · FilePreview – @ / * 中的文件预览：图片、PDF、文本 · Dict – 启动器 /define：Wiktionary · Bookmarks – 启动器 /bm：浏览器书签 · Ssh – 启动器 /ssh：主机、密钥 · Mux – 启动器 /tmux：tmux、zellij 会话 · ShellHistory – 启动器 /hist：fish、bash、zsh 命令历史 · RunHistory – 启动器 $：运行 shell 命令、历史 · ProcList – 启动器 /kill、/port：ps + ss · Places – 启动器中的文件夹、驱动器 · Drives · NetDrives – 网络/云盘：gio、rclone · Hotspot · Events – .ics、提前提醒 + 会议链接 · Usage – 应用使用时长、每日限制 · LoginEnv – 从 shell 启动的应用使用登录 shell 环境 – Apps.exec · OnlineWalls – 网络壁纸：Bing、Wallhaven、Wikimedia
      GameHud – 来自 Vulkan layer 的 FPS + 来自 SysInfo 的硬件数据 · GameProfiles – 按游戏配置：HUD、准星、RGB、游戏模式 · GameSessions – 游戏会话报告 + 历史 · Games – 启动器 "/game" 的游戏库：Steam、Heroic、Lutris · Couch – 沙发模式：用手柄操作的全屏菜单 · GitHub – PR 芯片：通过 gh 获取检查 + code scanning 警报
      Ai · Voice – 语音转文字 · Dictation – 听写到当前窗口，通过 Voice + wtype · Lyrics · Calc · Dmenu – 从管道列表中选择 · Emoji · Clipboard · Snippets – 文本片段，启动器 & · ScriptSearch – 脚本添加的搜索来源 · Printers – CUPS 打印机、队列 · FilePicker · Countdown · Stopwatch · Inhibitors – 阻止睡眠的应用 · Breaks – 休息提醒 · Alarms – 闹钟 · ScratchTerm – 下拉终端 · Trash – 回收站 · KdeConnect – 手机 · A11y – 快速无障碍 · WinSession – 保存/恢复窗口 · Software – 已安装软件，缺少软件包时的“安装”按钮 – InstallChip · PkgSearch – 查找并安装软件包，启动器 + · DiskWarn – 磁盘空间不足提醒 · DriveHealth – 硬盘健康：通过 UDisks2 读取 SMART · Firmware – 通过 fwupd 更新固件 · Storage – 仪表盘磁盘：大文件夹 / 文件、清理 · Journal – 仪表盘日志：按级别 / 服务查看 journalctl · MemPressure – 内存压力，PSI · Sticky – 跨工作区窗口 · Notifs
      Wallpaper – 规则：时间、太阳、天气、电池、屏幕 · WallColors – 壁纸颜色、尺寸 · Thumbs · ScaledVideos · PreviewClips – 视频壁纸 · Widgets · Presets – 导出 / 导入，遇到不熟悉的命令先询问 · ConfigBackup – config.json 版本备份 · Fingerprint – 录入 / 删除指纹 · ThemeExport · BrowserColors – VS Code、Firefox/Zen 配色 · Templates – 你的配色模板 · SysLook · Icons – 按当前图标集显示应用图标 · NightLight · AutoMode – 按时间 / 日出日落自动切换亮暗
      Idle · Session · Screenshot · Polkit · BtAgent · BtSend – 蓝牙发送文件 OBEX · Airplane · SysTime · BootSplash · LoginTheme · LoginManager – 安装、启用和停用 Sell 的登录管理器 · NiriConf – 生成 sell-*.kdl
    components/
      Styled* · Chip · IconButton · MenuRow · InputPill · SkewClip · Sparkline · KeyedListModel – 按键保留列表行，避免进度条闪烁
      DrawerWindow – 抽屉 + 对话框窗口框架
      EdgePanel · Planet · WaveRing
      DottedRing · OrbitLinks
      Visualiser · VinylDisc · VSlider · SmoothWheel
      CfgStore – 配置写入队列 · RerunProcess · SaveTimer – 离开页面时保存未写入的更改 · RetryLater – 下载失败后重试 · Hold – 显示时保持服务 · ScaleRepaint – 更改缩放后重绘窗口
    theme/ + config/
      Theme.qml 颜色 · 尺寸 · 圆角 · 按显示器的 bar/dock 边缘
      Config.qml config.json
    lib/*.js
      纯逻辑 · node 测试
      orbit · bolt · battery · proc · locks
      screencfg 按显示器：键 = 显示器标识 – make model serial
      dispprofiles 按已连接显示器组合的配置 – niri msg output
      nmcli 主要网络 · ai MODES
      sounds · translate · clipboard – 跳过密码、固定 · custommods · worldclock · todos · pomodoro · kbdlight · notifs – 安静时段 · automode – 日出日落时间 · caffeine – 定时常亮、按应用 · lunar – 农历、周数、节日
      loginenv – 登录 shell 环境：探测命令、解析 env -0、需添加的部分
      features – 整体开关 AI、仪表板、快捷工具、快捷键一览
      widgetedit – 小组件编辑器几何：拖动、调整大小、吸附网格、px ↔ 比例
      gamehud – 与 MangoHud 相同的 FPS、AVG、1 % / 0.1 % low，按焦点窗口选择游戏
      audioports · audiometer · perfextra · editdiff · playengine · playconvert · playlan · downloads · filearchive – 音频、性能、对比、播放器、下载、压缩包纯逻辑
    scripts/
      niri-cfg-write · app-cfg-write · template-write · fprint-delete-finger · lib.sh – 用户脚本共用函数
      app – 打开 Sell 的应用 · diff – 打开双/三文件或目录对比并作为 Git difftool / mergetool · browser-link – 安装 / 移除 Native Messaging 与浏览器扩展包 · audio-meter.py – 通过 parec 测量各流实时 VU 电平 · desktop-entries – 这些应用的应用条目、图标以及通过 show-files 运行的“在文件夹中显示”服务
      fps-layer-build · fps-listen – Game HUD：构建 layer、监听 socket · pad-rumble – 手柄震动测试 · pad-read – 供测试区独占读取手柄 · mouse-dpi – 读取雷蛇鼠标的 DPI 档位
      onedrive-build – 构建 sell-drive、安装 Nautilus 菜单、两个用户服务：OneDrive、Google Drive
      files-build – 构建 sell-files · clip-build – 构建 sell-clip · get-build – 构建 sell-get · night-build – 构建 sell-night · go-build: 关闭用户 go 配置的 Go 构建，共用；bin/ 中的预先构建版本与源码一致时直接使用 · prebuild: 为软件包预先构建 sell-files、sell-clip、sell-get、sell-night、sell-drive · login-setup, login-build, login-look, login-ctl – 构建登录管理器、收集界面文件、安装登录管理器
      ai-* · voice · plymouth
      packages/polkit root 辅助程序
      lint · smoke-headless · smoke-tour – 在无头 niri 中打开所有部分，CI · codeql – 在本机运行与 CI 相同的 CodeQL · quickshell-next – 每周 CI · gen-settings-index · gen-emoji – emoji 库 · gen-material-icons – 选择器用的图标名称 · icon-index – 查找图标文件 · link · install · i18n – vi/en/zh 消息
      gen-sounds · gen-login-bg · gen-wallpaper · gen-fetch-logos – 自制音效、登录背景、README 壁纸、fastfetch 动态 logo
      real-tour – 通过 IPC + grim 在真实会话中打开每个部分，不改设置 · real-admin-apply · real-admin-check – 安装 root 助手 + polkit，由用户输入密码，把已安装的副本与仓库比对 · dev-nested · dev/headless – 无显示器的 niri 测试环境 · dev/settings-cycle – 浏览设置时的警告 · readme-shots – README 截图 · dev/vinput – 虚拟鼠标 + 按键 · dev/upower-mock – 模拟 UPower · dev/onedrive-fake – 模拟 OneDrive / Google Drive 守护进程 · dev/anim-measure · dev/frame-log – 流畅度：Qt 日志，不截图 · dev/icon-probe – 引发警告的图标 · dev/aa-measure – 真机抗锯齿测量 · dev/netdrive-sftp – 沙箱中的真实 SFTP 挂载 · dev/wol-capture – 抓取 Wake-on-LAN 数据包 · dev/pipewire-private – 看不到真实声卡的独立 PipeWire · dev/mpris-fake – 假的 MPRIS 播放器 · fake-udisks – 私有总线上的模拟 UDisks2，用于测试磁盘应用
      git-guard + .githooks/ – 提交作者 hook · agent-room – 多 agent 讨论室
    site/
      公开网站，通过 pages.yml 发布到 GitHub Pages：content.js – 3 种语言的文字 · drive、privacy – 用于 Google OAuth 同意屏幕的 Sell Drive · style.css、app.js · 由 scripts/gen-site 构建，指南取自 README，配色取自 lib/palette
    native/
      fps-layer – 测 FPS 的 C 语言 Vulkan layer，不绘制任何内容 · 由 scripts/fps-layer-build.sh 构建
    files/
      sell-files – 文件管理器的 Go 后台程序，通过 stdin / stdout 逐行传 JSON · listing: 列出、自然排序文件名 · ops: 经临时文件复制、移动、重命名 · watch: 监视变化 · thumbs: 在 bwrap 中生成 freedesktop 缩略图 · cloud: 云盘状态、保留 / 释放、链接 · portal: Sell 为所有应用提供的 portal：文件选择框、屏幕共享、截屏、壁纸、自启动、USB、外观 · show: 在文件夹中显示，D-Bus FileManager1 · archive: 在 bwrap 中经 bsdtar / 7z 压缩、解压与管理压缩包，archive.Book · lan: 发现 DLNA / Chromecast，SSDP、mDNS并经本地 HTTP 投屏 · mpris: 播放器的 MPRIS 名称 · disks: 通过 UDisks2 管理磁盘
    get/
      sell-get – 下载管理器：队列、多段下载、继续前核对 · fetch: 单个文件 · queue: 列表、重试、限制 · torrent: 通过一个 libtorrent 子进程 session.py 下载种子和磁力链接 · edonkey: 通过独立的 amuled 处理 eD2k 链接 · media: 经 yt-dlp 下载视频 / HLS / DASH · browser, pack: Native Messaging 桥接与 .crx / .xpi 扩展打包 · tray：通过 D-Bus 的系统托盘图标
    browser/
      适用于 Edge、Brave、Firefox 的 Manifest V3，Firefox 版本打包为 V2， 浏览器扩展：background.js、button.js、rules.js、popup – 携 cookie/referer 接管下载、检测 HLS/DASH 流、图片/视频悬浮下载按钮、右键菜单
    night/
      sell-night – 夜间护眼：wlr-gamma-control 协议 · way: Wayland · colour: 色温转颜色表 · plan: 时间表
    clip/
      sell-clip – 剪贴板存储：每个条目一个文件，写入时即用 AES-256-GCM 加密 · vault: 存储 · keyring: 密钥环中的密钥 · clipboard.sellStore 开启时外壳通过 lib/clipstore.js 调用，否则用 cliphist
    login/
      Sell 的登录管理器，尚未安装到机器 – pam：询问 PAM 并打开会话的 root C 进程 · cmd/sell-login：无 root 权限的 Go 服务，D-Bus org.freedesktop.DisplayManager · internal：bus – 自行实现的 D-Bus，desk – 状态机，people – 用户和会话 · greeter：欢迎程序的启动脚本和 niri 配置 · system：unit、PAM 文件、polkit 规则 · rescue, kms, face：直接在显示器上绘制救援界面 · sessions：安全会话 · 用 dev/login-vm 在虚拟机中试验
    onedrive/
      OneDrive Go 守护进程 – cmd/sell-drive · cmd/gdrive-probe: Google Drive 登录测试，只读 · remote: 所有提供商共用的 Drive 接口 · graph: OneDrive – HTTP 重试、429、实现 remote.Drive · gdrive: Google Drive – 重名、链接页、不覆盖较新版本 · auth: device code、token 0600；Google 通过浏览器，token 在密钥环中 · quickxor · backup: 将桌面、文档、图片移入 OneDrive · graphtest, gdrivetest: 用于测试的模拟服务器
      store: SQLite 事实来源、持久 inode · delta: /delta 同步、保留本地更改
      place: 内容存放在所选磁盘，更换磁盘时移动 · content: 分块缓存、Range 下载、哈希校验 · fusefs: go-fuse 实现 FUSE、xattr user.sell.*、mount 命令
      fusefs/write: 先在本地应用更改，再将 upload、mkdir、move、delete 加入队列 · names: OneDrive 接受的名称
      queue: 单次上传 / 320 KiB 会话分块上传、mkdir、move、delete、冲突副本、批量删除保护
      integrations: Nautilus – 始终保留在此设备上 / 释放空间 / 共享：仅查看或可编辑链接 / 在线查看 / 版本历史记录菜单项、状态徽标
      通过扩展属性 user.sell.pinned、state 固定 / 释放空间 · 按 cacheLimitGB 限制 LRU 缓存大小
      daemon: 运行循环、状态 · ipc: 每行一条 JSON 的套接字、进度事件、ctl CLI
    资源
      assets – sounds/<套>/ · logos · templates · login · niri/sell.kdl
      packages · tests · docs · packaging/aur – 由 gen-aur 生成的 -git PKGBUILD；-bin PKGBUILD 由 release 工作流在每次发布时生成
```

## 图 2 — 主要数据流

```mermaid
flowchart TD
    subgraph IN["输入"]
        U["鼠标 / 按键 / IPC qs ipc call"]
        N["niri：工作区、窗口、输出、screencast 事件"]
        SYS["系统：PipeWire, NetworkManager, BlueZ, MPRIS, UPower, logind, fcitx5 D-Bus"]
        NET["网络：天气、歌词、AI"]
        CFG["~/.config/hoangducdt/config.json"]
    end
    CFG --> C["config/Config.qml"]
    C --> T["theme/Theme.qml"]
    N -->|"niri msg outputs：端口 → 显示器标识"| C
    C -->|"forScreen / screensOf / portOf：通用 + 各显示器独立"| M
    N --> S
    SYS --> S
    NET --> S
    OD["onedrive/ sell-drive: Go 守护进程"] -->|"remote.Drive → graph: Retry-After, 并发限制 · auth: device code, refresh"| MS["Microsoft Graph + consumers 登录"]
    OD -->|"token 0600 · onedrive.db: 条目、deltaLink、传输队列"| ODS["~/.local/state/hoangducdt/onedrive/"]
    MS -->|"分页 /delta: me + 共享文件夹"| OD
    MS -->|"/content Range: 仅读取所需的块"| OD
    OD -->|"remote.Drive → gdrive，独立进程 --account gdrive · auth: 浏览器, PKCE"| GG["Google Drive API"]
    OD -->|"FUSE: 持久 inode、xattr user.sell.state"| ODM["~/OneDrive、~/GoogleDrive 或所选文件夹: 文件管理器、应用"]
    OD -->|"按块存储的稀疏文件"| ODC["~/.local/state/hoangducdt/onedrive/files/，或其他磁盘上文件夹旁的 .OneDrive-data"]
    ODM -->|"先在本地写入，再入队"| OD
    OD -->|"ipc: onedrive.sock, 状态 + 事件"| S
    OD -->|"queue: PUT、上传会话、PATCH、DELETE，写入前检查 cTag"| MS
    CFG2["~/.config/hoangducdt/onedrive.json: 可选"] --> OD
    SVC["systemd 用户服务：sell-onedrive.service、sell-gdrive.service (scripts/onedrive-build.sh)"] -->|"挂载各云盘的文件夹"| OD
    APPP["app-play.qml: Engine.qml (mpv), lib/play*.js"] -->|"逐行 JSON：送出状态，收回命令"| MPR["sell-files mpris: org.mpris.MediaPlayer2.hoangducdt_sell"]
    APPP -->|"逐行 JSON：发现并投屏 DLNA / Chromecast"| LAN["sell-files lan: files/internal/lan"]
    APPD["app-disks.qml: disks/DisksWindow.qml, lib/disks.js"] -->|"逐行 JSON：输出所有磁盘快照，接收命令"| DSK["sell-files disks: files/internal/disks"]
    DSK -->|"系统 D-Bus；拒绝运行系统的磁盘"| UDK["org.freedesktop.UDisks2"]
    MPR -->|"媒体卡片、媒体键"| MEDIA["services/Media.qml、其他应用"]
    APPD["app-pdf.qml: lib/pdf.js"] -->|"打开、绘制页面、文字、查找、复制；BMP 图像输出到 XDG_RUNTIME_DIR"| PDFW["scripts/pdf-open.sh → scripts/pdf-worker.py: bwrap 中的 poppler-glib：只能看到这一个文件，无网络"]
    PRN["services/Printers.qml: lib/printers.js"] -->|"查找：ippfind；个人选项：lpoptions"| CUPS["CUPS"]
    PRN -->|"添加、重命名、移除：pkexec"| PRNH["scripts/printers.sh → lpadmin"] --> CUPS
    NLS["services/NightLight.qml: lib/nightlight.js"] -->|"逐行 JSON：色温、时间表"| NLP["sell-night"] -->|"wlr-gamma-control"| NIRIG["niri"]
    BEXT["browser/ 浏览器扩展（scripts/browser-link.sh）"] -->|"Native Messaging：sell-get browser"| GETD
    APPG["app-get.qml: lib/downloads.js"] -->|"逐行 JSON：sell-get talk → sell-get.sock"| GETD["sell-get serve：http(s) → .sellpart，media → yt-dlp，种子和磁力链接 → session.py（libtorrent），eD2k → amuled，ftp → curl，notify-send"]
    PERF["modules/dashboard/Perf*.qml: lib/processes.js, lib/gpuprocs.js, lib/perfextra.js"] -->|"仅在视图打开时：/proc、/sys、lsblk、busctl SMART、nvidia-smi、systemctl、top + ps"| PERFT["性能：CPU/内存/磁盘/网络/GPU/风扇、应用表、服务"]
    AUD["AudioPage.qml: lib/audioports.js, lib/audiometer.js"] -->|"pactl、scripts/audio-meter.py（parec）"| SYS
    APPE["app-edit.qml: lib/textbuf.js, lib/editor.js, lib/edit*.js, DiffTools.qml"] -->|"open、save、stamp、hex、sums；keep、start；scripts/diff.sh 用于 CLI / Git"| EIO["scripts/edit-io.sh"]
    APPF["app-files.qml: lib/filebrowser.js, lib/fileops.js, lib/fileshare.js, lib/filepick.js, lib/filearchive.js"] -->|"JSON 行：list、watch、copy、move、rename、mkdir、pack、extract、archive.Book；进度、重名询问"| FM
    APPF -->|"查看、恢复、彻底删除：lib/trash.js、components/TrashCan.qml；所有磁盘"| TRASH
    APPF -->|"gio trash；撤销：scripts/trash-restore.sh 读取 .trashinfo"| TRASH["freedesktop 回收站"]
    APPF -->|"共享（lib/fileshare.js）：scripts/localsend.py、scripts/bt-sendfile.sh、xdg-email"| SHARE["附近的设备、蓝牙、电子邮件"]
    APPF -->|"在侧栏弹出：gio mount -e（USB）、fusermount3 -u（sshfs、rclone）、umount（带 user 的 fstab）"| DRV["USB 盘、网络盘"]
    XDP["xdg-desktop-portal（GTK、Qt、Electron、Flatpak 应用）"] -->|"通过 D-Bus 的 FileChooser：sell-files portal 以选择模式打开 app-files.qml（SELL_PICK）；开 / 关：scripts/file-portal.sh；失败时转交 gtk 后端"| APPF
    XDP -->|"ScreenCast、Screenshot、Wallpaper、Usb：sell-files portal 通过 app-share.qml 询问（SELL_SHARE），lib/shareask.js"| APPSH["app-share.qml"]
    XDP -->|"RecordWindow / RecordMonitor：niri 的 org.gnome.Mutter.ScreenCast；画面直接经 PipeWire 传输"| N
    FM["files/ sell-files: Go 后台程序"] -->|"freedesktop 缩略图，生成器在 bwrap 中运行"| TH["~/.cache/thumbnails/"]
    FM -->|"每个项目的状态：xattr user.sell.state / pinned（仅在 FUSE 上）；保留、释放；通过 onedrive.sock / gdrive.sock 获取链接"| ODM
    NAU["Nautilus: integrations/nautilus/sell_drive.py"] -->|"徽标: xattr user.sell.state; 菜单: socket (pin, share, web, versions)"| ODM
    GAME["Vulkan / Proton 游戏 + native/fps-layer"] -->|"帧时间经 ~/.local/state/hoangducdt/fps.sock、scripts/fps-listen.py"| S
    GAMEX["OpenGL 游戏（X11 窗口）"] -->|"X 服务器的 Present 事件，sell-fps-x11，同一 fps.sock"| S
    GAMEW["OpenGL 游戏（Wayland 窗口）"] -->|"niri 报告焦点窗口的新画面，sell-fps-wayland，同一 fps.sock"| S
    CPUW["packages/cpu-power：systemd 服务，非 root"] -->|"每秒经 /run/hoangducdt-cpu-power.sock 发送整数瓦，services/CpuPower"| S
    U --> ST["services/ShellState：哪个 panel 打开，哪个标签页"]
    S["services/*.qml singletons"] --> L["lib/*.js：纯逻辑，有测试"]
    L --> S
    S --> M["modules/*：bar, dock, dashboard, network, settings…"]
    ST --> M
    T --> M
    M --> CMP["components/*：共用界面组件"]
    M -->|"Config.set"| C
    C -->|"写入"| CFG
    M -->|"更改 niri 配置"| W1["scripts/niri-cfg-write.sh：备份，niri validate，写入"]
    M -->|"kitty, fish, starship, Claude"| W2["scripts/app-cfg-write.sh：先备份再写入"]
    M -->|"输入法"| W3["scripts/fcitx-set.py：D-Bus SetConfig"]
    S -->|"Templates：配色模板"| W4["scripts/template-write.sh：仅限 $HOME 内，备份外来文件，flock"]
    W1 --> OUT1["~/.config/niri"]
    W2 --> OUT2["~/.config 其他应用"]
    W4 --> OUT2
    W1 & W2 & W4 --> BK["~/.local/state/hoangducdt/*-backups (flock, --expect md5)"]
    M -->|"pkexec 辅助程序"| ROOT["/usr/lib/hoangducdt/*：login-ctl, Plymouth"]
    M -->|"关于 → 维护：kitty"| DOT["hoangducdt-dot install.sh --update / --restore (dot-dir)"]
    M --> OUT["输出：屏幕上的 layer-shell、声音、通知、锁屏"]
```
