<div align="right">
  <a href="DONE.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="DONE.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="DONE.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell) — 已完成

> 已完成并通过测试的工作，从 `ROADMAP.md` 移过来（结构相同）。开始新工作时无需阅读；
> 每项的日志在对应的 `docs/X.Y-*.md` 文件中。未完成的工作：`../ROADMAP.md`。

---

## 1. 核心架构与安装 (Shell / Installer)

- [x] `1.1` shell 骨架、Theme、Config、I18n → `docs/1.1-core.md`
- [x] `1.2` 安全写入用户配置 → `docs/1.2-safe-writes.md`
- [x] `1.3` 安装依赖并链接 shell → `docs/1.3-install-link.md`

## 2. Niri 与 Wayland 会话

- [x] `2.1` 同步 niri IPC（工作区、窗口、输出）→ `docs/2.1-niri-ipc.md`
- [x] `2.2` niri 配置片段与 niri 设置页 → `docs/2.2-niri-config.md`
- [x] `2.3` 锁屏、空闲、会话、polkit → `docs/2.3-lock-session.md`
- [x] `2.4` 从 shell 启动的应用获得登录 shell 环境（dotnetup PATH、`DOTNET_ROOT`）（2026-12-08）→ `docs/2.4-login-env.md`
- [x] `2.4.1` Dock 通过 `Apps.exec` 启动应用（2026-12-08）→ `docs/2.4.1-dock-login-env.md`

## 3. Quickshell 界面 (Shell UI & Modules)

- [x] `3.1` 栏与模块 → `docs/3.1-bar.md`
- [x] `3.2` Dock 与固定应用 → `docs/3.2-dock.md`
- [x] `3.3` Dashboard：概览/天气、媒体 + EQ、性能 → `docs/3.3-dashboard.md`
- [x] `3.4` 轨道面板：Wi-Fi、蓝牙、音频 → `docs/3.4-orbit-panels.md`
- [x] `3.5` 通知与 OSD → `docs/3.5-notifications-osd.md`
- [x] `3.6` 启动器、切换器、快捷操作、AI → `docs/3.6-launcher-ai.md`
- [x] `3.7` 桌面小部件与壁纸 → `docs/3.7-desktop-wallpaper.md`
- [x] `3.8` 设置 (Settings) → `docs/3.8-settings.md`
- [x] `3.9` SDDM 与 Plymouth → `docs/3.9-login-boot.md`
- [x] `3.10` 天气中心的时钟采用小部件时钟样式 → `docs/3.10-weather-clock.md`
- [x] `3.11.1` Wi-Fi/蓝牙像音频一样使用两圈轨道，圆点环 → `docs/3.11.1-orbit-rings.md`
- [x] `3.11.2` 网络：LAN 是卫星，中心是承载 Internet 的网络 → `docs/3.11.2-orbit-network.md`
- [x] `3.11.3` 带闪电的波纹连线，把中心与已连接设备相连 → `docs/3.11.3-orbit-links.md`
- [x] `3.11.4` 输入密码：中心放大 → `docs/3.11.4-orbit-password.md`
- [x] `3.12` 音频：点击滑块图标静音/取消静音，图标随扬声器/麦克风变化 → `docs/3.12-audio-mute-icon.md`
- [x] `3.13` 音乐波形模块：没有音源时仍显示为已停止 → `docs/3.13-visualiser-idle.md`
- [x] `3.14` 媒体：默认标签页是 Equalizer → `docs/3.14-media-default-eq.md`
- [x] `3.15` 电池选项只在笔记本上显示 → `docs/3.15-battery-laptop-only.md`
- [x] `3.16` AI 标签页的聊天框采用 Claude Code (VS Code) 样式 → `docs/3.16-ai-chat-input.md`
- [x] `3.17` 面板刚打开时背景闪烁 → `docs/3.17-panel-flash.md`

## 4. 优化与发布前验证

- [x] `4.1` 分离核心配置与个人自定义 → `docs/4.1-local-overrides.md`
- [x] `4.2` README：要求、快捷键、更新、卸载、故障排查 → `docs/4.2-docs-onboarding.md`
- [x] `4.3` 发布前审计 — 5 个独立评审 → `docs/4.3-pre-release-audit.md`
- [x] `4.4.1.1` 长时间运行的进程随 shell 一起结束：辅助程序 + 锁屏 → `docs/4.4.1.1-pdeathsig-lock.md`
- [x] `4.4.1.2` 长时间运行的进程随 shell 一起结束：监视器 → `docs/4.4.1.2-pdeathsig-watchers.md`
- [x] `4.4.1.3` 长时间运行的进程随 shell 一起结束：其余部分 → `docs/4.4.1.3-pdeathsig-rest.md`
- [x] `4.4.2` Caps/Num Lock 不再 fork → `docs/4.4.2-locks-poll.md`
- [x] `4.4.3` SysInfo 按需运行，AMD/Intel GPU，不唤醒独立显卡 → `docs/4.4.3-sysinfo-demand.md`
- [x] `4.4.4` Visualiser 的开销 → `docs/4.4.4-visualiser-cost.md`
- [x] `4.4.5` 拖动滑块的每一步都不写 config.json → `docs/4.4.5-config-debounce.md`
- [x] `4.4.6` 启动时不重写未改变的配置文件 → `docs/4.4.6-startup-writes.md`
- [x] `4.4.7` 剪贴板：只在打开时工作，清理图片缓存 → `docs/4.4.7-clipboard-cache.md`
- [x] `4.4.8` 减少后台轮询：电源、网络 → `docs/4.4.8-polling.md`
- [x] `4.4.9` 为面板选择屏幕的共用组件；修复 `screen` 绑定循环 → `docs/4.4.9-focused-panel-window.md`
- [x] `4.4.10` 配置写入器：锁、单一队列、内容经 stdin 传入 → `docs/4.4.10-cfg-writer-lock.md`
- [x] `4.4.11` 笔记：单一数据源 → `docs/4.4.11-notes-singleton.md`
- [x] `4.4.12` pkexec 只运行 root 的辅助程序；SDDM stage 不含符号链接 → `docs/4.4.12-pkexec-helpers.md`
- [x] `4.4.13` 缺少 XDG_RUNTIME_DIR 时去掉 /tmp 后备 → `docs/4.4.13-runtime-dir.md`
- [x] `4.4.14` config.json 语法错误必须报告 → `docs/4.4.14-config-parse-error.md`
- [x] `4.4.15.1` install.sh：冲突的包与缺少的会话包 → `docs/4.4.15.1-install-packages.md`
- [x] `4.4.15.2` install.sh：尚无 niri 配置、完整卸载、不重复运行 → `docs/4.4.15.2-install-niri.md`
- [x] `4.4.15.3` install.sh：启用服务前先询问，检查版本 → `docs/4.4.15.3-install-services.md`
- [x] `4.4.16.1` 笔记本：电池模块与低电量警告 → `docs/4.4.16.1-battery.md`
- [x] `4.4.16.2` 笔记本：背光就是真正的显示器 → `docs/4.4.16.2-backlight.md`
- [x] `4.4.16.3` 使用电池时自动省电 → `docs/4.4.16.3-battery-saver.md`
- [x] `4.4.17` 多显示器：后备、稳定的名称、屏幕内的小部件 → `docs/4.4.17-multi-monitor.md`
- [x] `4.4.18` 降低面板和背景的 GPU/RAM 开销 → `docs/4.4.18-render-cost.md`
- [x] `4.4.19` 其余的小问题 (sell) → `docs/4.4.19-low-fixes.md`
- [x] `4.4.20` Plymouth/SDDM：回滚与前置条件检查 → `docs/4.4.20-boot-login-checks.md`
- [x] `4.5` 用真实鼠标测试：设置、4.13、Lotus、应用 SDDM、语音（笔记本：需要用户）→ `docs/4.5-manual-checks.md`
- [x] `4.6` 三种语言的 CONTRIBUTING / SECURITY / README → `docs/4.6-contributing-security.md`
- [x] `4.8` 以用户署名提交，云端机器上也一样 (git-guard) → `docs/4.8-git-guard.md`
- [x] `3.18.1` 每个屏幕单独的栏设置：核心 + 栏 → `docs/3.18.1-screen-cfg-bar.md`
- [x] `3.18.2` 每个屏幕单独的 dock 设置 → `docs/3.18.2-screen-cfg-dock.md`
- [x] `3.18.3` 栏/Dock 设置页：选择共用或某个屏幕 → `docs/3.18.3-screen-cfg-settings.md`
- [x] `4.10` 降低空闲时的后台负载：GPU 显示更平滑、不再每 2 秒创建进程、dashboard 轨道 → `docs/4.10-idle-cost.md`
- [x] `4.11` 不解码没人看得到的视频：隐藏的锁屏预览、探测 mpvpaper 之前的 Qt 播放器 → `docs/4.11-hidden-video.md`
- [x] `4.11` 壁纸面板：编辑小部件按钮（提交 8ce3752）
- [x] `3.19` 资源小部件：CPU 温度立即显示 → `docs/3.19-usage-cpu-temp.md`
- [x] `3.20` 音频卫星环：不绘制空环 → `docs/3.20-empty-sound-ring.md`
- [x] `3.21` 系统托盘：在菜单上方显示应用的悬停信息（工具提示），无菜单时单独显示 → `docs/3.21-tray-tooltip.md`
- [x] `4.13` 屏幕静止时 qs 占用 CPU：basic 渲染循环（13,65% → 0,55%）→ `docs/4.13-static-screen-spin.md`
- [x] `4.9` niri 开关显示真实状态（包括用户的 cfg），可以关闭（移除一行，会先询问）→ `docs/4.9-niri-flags-state.md`
- [x] `4.14` IPC `config set`：写入前检查值，提示如何以单个参数传入 JSON → `docs/4.14-ipc-config-args.md`
- [x] `4.12.1` 壁纸视频：30 / 24 fps 选项（niri + mpvpaper 约 23% → 约 16,5% CPU）→ `docs/4.12.1-video-fps.md`
- [x] `4.12.2` 壁纸视频在 N 分钟无输入后暂停（GPU P8，23% → 0,5% CPU）→ `docs/4.12.2-video-idle-pause.md`
- [x] `4.7.1` 屏幕变暗/关闭时视频暂停；IdleWatch：idle.* 生效（qs 保留创建时的超时值）→ `docs/4.7.1-idle-dim-video.md`
- [x] `4.7.2` niri-cfg-write.sh：先加锁再 validate，--expect；NiriCfg 冲突时重试 → `docs/4.7.2-niri-cfg-write-lock.md`
- [x] `4.7.3` sddm-install：在 root 的副本上重新检查 (TOCTOU) → `docs/4.7.3-sddm-toctou.md`
- [x] `4.7.4` AI：每次附加文件/网页使用一个独立的 Process → `docs/4.7.4-ai-attach-race.md`
- [x] `4.7.5` Claude Code 的自动编辑/自动模式需要工作目录 → `docs/4.7.5-claude-workdir.md`
- [x] `4.7.6` nmcli: externally / modem / VPN → `docs/4.7.6-nmcli-devices.md`
- [x] `4.7.7` SysInfo AMD：dGPU + runtime_status → `docs/4.7.7-sysinfo-amd.md`
- [x] `4.7.9.1` bar.clock.dateStyle 后备值 `MEDIUM` → `docs/4.7.9.1-clock-datestyle.md`
- [x] `4.7.9.2` 合并 general.terminal / launcher.terminal `MEDIUM` → `docs/4.7.9.2-terminal-key.md`
- [x] `4.7.9.3` appearance.export.*：关闭即移除，开启立即应用 `MEDIUM` → `docs/4.7.9.3-theme-export-toggle.md`
- [x] `4.7.9.4` bar.screens 排除某个屏幕时 dock 预留空间 `MEDIUM` → `docs/4.7.9.4-dock-reserve.md`
- [x] `3.18.4.1` 核心：栏的位置/厚度，按屏幕设置 dock 位置 → `docs/3.18.4.1-geometry-core.md`
- [x] `3.18.4.2` 栏、预留空间、按屏幕设置圆角 → `docs/3.18.4.2-geometry-bar.md`
- [x] `3.18.4.3` 按屏幕设置栏模块（竖向/横向、图标大小）→ `docs/3.18.4.3-geometry-modules.md`
- [x] `3.18.4.4` 面板/弹窗按其所在屏幕的栏对齐 → `docs/3.18.4.4-geometry-panels.md`
- [x] `3.18.4.5` 按屏幕设置 dock + 设置允许单独编辑每个屏幕 → `docs/3.18.4.5-geometry-dock-settings.md`
- [x] `4.7.8.1` 测量 RSS 基线 + 每个背景层窗口的开销 `MEDIUM` → `docs/4.7.8.1-rss-baseline.md`
- [x] `4.7.8.2` 尝试把桌面小部件合并为每个屏幕一个窗口 `MEDIUM` → `docs/4.7.8.2-merge-widgets.md`
- [x] `3.19` 定时关机 / 重启 / 锁屏 / 睡眠 → `docs/3.19-power-timer.md`
- [x] `4.12` 减少空闲时的唤醒：一条 df 命令、背景层窗口数量、14 分钟后 CPU 降档 `LOW` → `docs/4.12-idle-wakeups.md`
- [x] `4.7.8.3` 长期跟踪 RSS 泄漏：空闲时无泄漏，有事件时按阶梯增长 `MEDIUM` → `docs/4.7.8.3-rss-leak.md`
- [x] `4.7.10` 屏幕标识（make model serial；重复 → 端口；读取旧的端口键）`LOW` → `docs/4.7.10-screen-identity.md`
- [x] `4.7` 健壮性、安全与性能：LOW 部分（R1–R5，监视器 A/C）`LOW` → `docs/4.7-hardening.md`
- [x] `4.7.11` `/web`：只连接已检查过的地址 (DNS rebinding) `LOW` → `docs/4.7.11-web-dns-rebinding.md`
- [x] `4.15` 设置 → 关于：维护 + 窗口默认使用圆角 → `docs/4.15-about-maintenance.md`
- [x] `5.1` 覆盖层形式的快捷键速查表，带搜索框 (2026-12-03) → `docs/5.1-cheatsheet.md`
- [x] `5.2` 麦克风 / 摄像头 / 屏幕共享指示器 (2026-12-03) → `docs/5.2-privacy-indicator.md`
- [x] `5.3` 统计等待更新的包数量 (2026-12-03) → `docs/5.3-package-updates.md`
- [x] `5.4` VPN 开关 (2026-12-03) → `docs/5.4-vpn-toggle.md`
- [x] `5.5` 外设电池 (2026-12-03；真实设备尚未验证) → `docs/5.5-peripheral-battery.md`
- [x] `5.6` 滑动清除弹出通知 (2026-12-03) → `docs/5.6-swipe-notifications.md`
- [x] `5.7` 带惯性的鼠标滚轮滚动 (2026-12-03) → `docs/5.7-smooth-wheel.md`
- [x] `5.8` 通知规则 + 自动勿扰 (2026-12-03) → `docs/5.8-notification-rules.md`
- [x] `5.9` 手动开启的游戏模式 (2026-12-03) → `docs/5.9-game-mode.md`
- [x] `5.10` 栏上的保持屏幕常亮芯片 (2026-12-03) → `docs/5.10-caffeine-chip.md`
- [x] `5.11` 首次问候 + 更新后的新内容 (2026-12-03) → `docs/5.11-welcome-whats-new.md`
- [x] `5.12` 在壁纸的突出颜色中选择主色 (2026-12-03) → `docs/5.12-wallpaper-source-colour.md`
- [x] `5.13` 启动器中的单位换算 + 按区域设置修正小数点 (2026-12-03) → `docs/5.13-unit-conversion.md`
- [x] `5.14` 进程列表 + 停止前确认 (2026-12-03) → `docs/5.14-process-list.md`
- [x] `5.8.1` 在设置中编辑通知规则 (2026-12-03) → `docs/5.8.1-notification-rules-ui.md`
- [x] `5.8.2` 直接在通知历史中将应用静音 1 小时 (2026-12-03) → `docs/5.8.2-mute-app-from-history.md`
- [x] `5.15` WallColors 记住运行期间收到的请求 (2026-12-03) → `docs/5.15-wallcolors-rerun.md`
- [x] `5.16` 飞行模式 (2026-12-03) → `docs/5.16-airplane-mode.md`
- [x] `5.17` 屏幕录制列表 (2026-12-03) → `docs/5.17-recordings-list.md`
- [x] `5.18` 扫描二维码 / 对屏幕区域做 OCR (2026-12-03) → `docs/5.18-qr-ocr.md`
- [x] `5.19.1` 快速切换音频输出 + 提示设备的 OSD (2026-12-03) → `docs/5.19.1-output-switch-osd.md`
- [x] `5.19.2` 在弹窗中选择音频卡配置档（BT A2DP/HFP…）(2026-12-03) → `docs/5.19.2-card-profiles.md`
- [x] `5.20` 自动锁屏前屏幕逐渐变暗 (2026-12-03) → `docs/5.20-dim-before-lock.md`
- [x] `5.21` 启动器：最近的文件（前缀 `*`）(2026-12-03) → `docs/5.21-recent-files.md`
- [x] `5.23` Wi-Fi 热点 (2026-12-03) → `docs/5.23-hotspot.md`
- [x] `5.24.1` 读取本地 `.ics` 日历（纯逻辑）(2026-12-03) → `docs/5.24.1-ics-parser.md`
- [x] `5.24.2` 月历上的 `.ics` 日历事件 (2026-12-03) → `docs/5.24.2-calendar-events.md`
- [x] `5.24.3` `.ics` 日历文件夹设置 (2026-12-03) → `docs/5.24.3-calendar-settings.md`
- [x] `5.25` 应用使用时间统计 (2026-12-03) → `docs/5.25-app-usage.md`
- [x] `5.26` 生成二维码 / 条形码（快捷工具）(2026-12-03) → `docs/5.26-qr-barcode.md`
- [x] `5.27` 设置：折叠 / 展开侧栏分组和页面内的小节 (2026-12-03) → `docs/5.27-settings-collapse.md`
- [x] `5.22.1` 系统面板中的 USB 驱动器 / 存储卡 (2026-12-04) → `docs/5.22.1-removable-drives.md`
- [x] `5.22.2` 插入驱动器时通知 (2026-12-04) → `docs/5.22.2-drive-notice.md`
- [x] `4.13.1` basic 渲染循环：“帧率减半”来自测量方法；用户确认没有卡顿 (2026-12-04) → `docs/4.13.1-basic-loop-frame-drops.md`
- [x] `5.38` 日历自动切换到新的一天 + 点击某天时添加事件 (2026-12-04) → `docs/5.38-calendar-today.md`
- [x] `5.34` 在另一个屏幕上点击外部也会关闭设置 / 面板 (2026-12-04) → `docs/5.34-settings-click-outside.md`
- [x] `5.29` 音频面板显示错误 (2026-12-04) → `docs/5.29-audio-panel-layout.md`
- [x] `5.39` 播放源结束后 Visualiser 不再归零 (2026-12-04) → `docs/5.39-eq-idle-zero.md`
- [x] `5.36` 系统面板触底时与底边相连 (2026-12-04) → `docs/5.36-syspanel-bottom-edge.md`
- [x] `5.31.1` 让壁纸适配不同比例的屏幕 (2026-12-04) → `docs/5.31.1-wallpaper-fit.md`
- [x] `5.31.2` 在设置中选择壁纸的适配方式 (2026-12-04) → `docs/5.31.2-wallpaper-fit-settings.md`
- [x] `5.33` 更换壁纸时的等待圈 (2026-12-04) → `docs/5.33-wallpaper-loading.md`
- [x] `5.40` GPU 始终 ≥ 30 %：壁纸视频默认 30 fps，visualiser 限制为每秒 30 次绘制 (2026-12-04) → `docs/5.40-gpu-idle.md`
- [x] `5.28` 性能：选择数据源、多数据源图表、清晰的进程列 (2026-12-04) → `docs/5.28-perf-sources.md`
- [x] `5.30` 把电源定时合并进“定时”标签页 + 在指定时间预约 (2026-12-04) → `docs/5.30-timer-merge.md`
- [x] `5.32` 图标按钮的工具提示 (2026-12-04) → `docs/5.32-tooltips.md`
- [x] `5.35` AI 面板：加载/释放 Ollama 模型，拖放图片/文件 (2026-12-04) → `docs/5.35-ai-models-drop.md`
- [x] `5.37` 浅色模式：WCAG AA 对比度、不透明玻璃、桌面小部件 (2026-12-04) → `docs/5.37-light-mode.md`
- [x] `4.16` 第 3 轮审计的修复 (shell) — HIGH、MEDIUM、LOW 于 2026-12-05 完成（+ 关闭/开启屏幕时的 GTK 崩溃，空闲 CPU 3 % → 1 %）→ `docs/4.16-audit3-fixes.md`, `docs/4.16.2-audit3-low.md`
- [x] `4.17` shell 关闭时的 QML 警告 — 12 次 `qs kill` 后为 0 行 (2026-12-05) → `docs/4.17-teardown-warnings.md`
- [x] `5.0` 新功能 + 2026-12-04 的需求（2026-12-05 完成）→ `docs/5.0-feature-ideas.md`
- [x] `5.41` 通过 niri 自定义 shader 实现窗口打开/关闭效果样式（从底部升起、淡入淡出、缩放、滑动、弹跳、帘幕）(2026-12-05) → `docs/5.41-window-open-close-effects.md`
- [x] `4.18` 全新安装后的错误：从设置打开的窗口位于设置下面 (2026-12-05) → `docs/4.18-clean-install-fixes.md`
- [x] `4.19.1` 第 4 轮审计 — shell MEDIUM (2026-12-05) → `docs/4.19.1-audit4-medium.md`
- [x] `4.19.2` 第 4 轮审计 — shell LOW（2026-12-05；3 项移至 `4.20`）→ `docs/4.19.2-audit4-low.md`
- [x] `4.19` 第 4 轮审计的修复 — shell CRITICAL/HIGH + 共同事项（git-guard、身份）（2026-12-05；git 历史 → `4.3.1`）→ `docs/4.19-audit4-fixes.md`
- [x] `4.20` `LOW` 第 4 轮审计后的重构：缺少命令的 Process 仍会结束、合并重复代码、为每个可读取的键提供设置项 (2026-12-06) → `docs/4.20-audit4-refactors.md`
- [x] `4.21` `MEDIUM` 每周 CI 用 Quickshell master 运行 shell（无头 cage）— GitHub 上首次运行通过 (2026-12-06) → `docs/4.21-ci-quickshell-git.md`
- [x] `4.22` `HIGH` 修复 2026-12-05 调查中发现的问题：有代理时 web-read 仍保留 DNS rebinding 拦截、允许列表预设、Node 22 测试命令、root helper 仅复制普通文件（2026-12-06）→ `docs/4.22-survey-fixes.md`
- [x] `5.42` 持续录制（gpu-screen-recorder 回放缓冲）— 代码 + 测试，实际运行未验证（2026-12-06）→ `docs/5.42-replay-buffer.md`
- [x] `5.43` 自定义 bar 模块（图标 + 命令输出，不在预设中）— 代码 + 测试，实际运行未验证（2026-12-06）→ `docs/5.43-custom-bar-modules.md`
- [x] `5.44` 启动器中通过 AI 快速翻译（`!`，不使用 CLI agent，消息视为不可信）— 代码 + 测试，实际运行未验证（2026-12-06）→ `docs/5.44-quick-translate.md`
- [x] `5.45` 笔记中的勾选框 + 计时器上的番茄钟 — 代码 + 测试，实际运行未验证（2026-12-06）→ `docs/5.45-todos-pomodoro.md`
- [x] `5.46` 安静时段：按每日时间段的勿扰，一个定时器指向下一个时间点 — 代码 + 测试，实际运行未验证（2026-12-06）→ `docs/5.46-quiet-hours.md`
- [x] `5.47` 笔记本键盘背光：按键 + 通过 brightnessctl 的 OSD — 代码 + 测试，真实笔记本未验证（2026-12-06）→ `docs/5.47-kbd-backlight.md`
- [x] `5.48` 通过 UPower EnableChargeThreshold 限制笔记本电池充电（无 root helper）— 代码 + 测试，真实笔记本未验证（2026-12-06）→ `docs/5.48-charge-limit.md`
- [x] `5.49` 世界时钟：bar 时钟提示框，悬停时向 tzdata 查询时区 — 代码 + 测试，实际运行未验证（2026-12-06）→ `docs/5.49-world-clock.md`
- [x] `4.23` 按消息语言回答的规则 + 三个同步版本的文档（`translations` 测试），两个仓库 (2026-12-06) → `docs/4.23-three-languages.md`
- [x] `4.24` 当 Quickshell 不是 0.3 版本时，shell 自行警告（设置 → 关于 + 通知）（2026-12-06）→ `docs/4.24-quickshell-version.md`
- [x] `4.25` `HIGH` 第 5 轮审计修复——shell + 共同工作（root helper、显示器、从软件包安装、git-guard/邮箱/PR）→ `docs/4.25-audit5-fixes.md`
- [x] `4.25.1` `MEDIUM` 第 5 轮审计修复——shell MEDIUM/LOW：git-guard `reference-transaction`、两台相同显示器的显示器配置、README 图片不再暴露应用/测量数据、4.3 日志拆出（2026-12-07）→ `docs/4.25.1-audit5-medium-low.md`
- [x] `4.30` `HIGH` 第 6 轮审计修复 — shell + 共同工作（AI markdown 过滤、拔屏时按屏幕的设置/壁纸、历史中的邮箱）（2026-12-10：测试先失败；`dev/md-remote-check.sh`；真实 shell 日志 0 个警告）→ `docs/4.30-audit6-fixes.md`
- [x] `4.26` `LOW` 打开启动器时的 `qt.svg.draw` 警告：`IconImage` 创建时即有尺寸，不再以 ≥4096 px 绘制 SVG（2026-12-07）→ `docs/4.26-svg-buffer-warning.md`
- [x] `4.27` `LOW` `scripts/install.sh`（+ `link.sh`、`niri-include.sh`）的消息跟随界面语言：`scripts/i18n.sh` + `install-i18n.tsv` 表，dot 安装器为英文/中文 → 日志为英文/中文（2026-12-07）→ `docs/4.27-install-sh-i18n.md`
- [x] `5.53` 整体开关大型功能（AI、仪表板、快捷工具、快捷键一览）：关闭 = 不创建 — 测量等待审计 5（2026-12-06）→ `docs/5.53-feature-toggles.md`
- [x] `5.54` 专注模式：勿扰 + 隐藏 bar/dock + 番茄钟，关闭时恢复，与游戏模式相互交接（2026-12-09，2026-12-09 已在真机上验证）→ `docs/5.54-focus-mode.md`
- [x] `5.55` 自动游戏模式（全屏 / 应用列表），只关闭自己开启的，用户刚关闭后不会再次开启（2026-12-09，2026-12-09 已在真机上验证）→ `docs/5.55-auto-game-mode.md`
- [x] `5.56` 启动器 `>` 中的命令面板：15 个 niri 操作（固定列表，附快捷键）+ 所有设置项（2026-12-09，2026-12-09 已在真机上验证）→ `docs/5.56-command-palette.md`
- [x] `5.57` 剪贴板：监视器跳过密码管理器标记的条目（`CLIPBOARD_STATE=sensitive`）+ 固定文本（`Ctrl+P`，0600 文件）（2026-12-09，2026-12-09 已在真机上验证）→ `docs/5.57-clipboard-secrets-pin.md`
- [x] `5.58` 通知：直接在弹窗中回复（inline reply），输入时弹窗保持显示（2026-12-09，2026-12-09 已在真机上验证）→ `docs/5.58-notif-inline-reply.md`
- [x] `5.59` 无障碍：减少动效（过渡即时、停止装饰性动画与 niri 动画）+ 高对比度（文字 7:1，取消毛玻璃）（2026-12-09，2026-12-09 已在真机上验证）→ `docs/5.59-reduce-motion-contrast.md`
- [x] `5.60` bar 上的滚动工作区列图：**列** 指示样式（按比例显示真实列，聚焦列高亮，点击/滚动切换列；数据来自事件流，不轮询）（2026-12-09，2026-12-09 已在真机上验证）→ `docs/5.60-niri-column-map.md`
- [x] `5.59.1` 固定的动画时长 → 跟随 `Theme.animScale` / `Theme.calm`；测试禁止裸数字和裸名称（2026-12-09）→ `docs/5.59.1-fixed-anim-durations.md`
- [x] `5.61` 默认图标集 Tela-circle-dark + Tela-circle-dracula（必需软件包；只应用一次，不覆盖已有选择）（2026-12-09）→ `docs/5.61-default-icons.md`
- [x] `5.62` 完整的 emoji 库：3944 个 Unicode 17.0 emoji（旗帜、肤色、键帽、ZWJ）（2026-12-09）→ `docs/5.62-full-emoji.md`
- [x] `5.63` AI 标签页在长回答时不再闪烁：文字流入时块保持不变（1656 → 29 个块）（2026-12-09）→ `docs/5.63-ai-stream-flicker.md`
- [x] `5.64` fastfetch logo：目录加锁 + 按 PID 命名的临时文件——两次同时生成曾导致 `magick` 失败（2026-12-09）→ `docs/5.64-orbit-logo-magick.md`
- [x] `5.65` 桌面与锁屏共用一个小组件编辑器（`EditSurface` + `lib/widgetedit.js`；锁屏获得网格、吸附、Esc/Delete、按分组的添加面板）（2026-12-09）→ `docs/5.65-shared-widget-editor.md`
- [x] `5.66` 排查重复逻辑时发现的缺陷：主题搜索中的 `đ`、驱动器监视不再永久停止、按 PID 命名的临时文件（usage、ics、autostart）、剪贴板重启逐步退避（2026-12-09）→ `docs/5.66-dup-audit-bugs.md`
- [x] `5.67` 共用抽屉 / 对话框窗口（`DrawerWindow`）、输入框（`InputPill`）、菜单行（`MenuRow`）——12 个窗口、3 个输入框、4 个菜单（2026-12-09）→ `docs/5.67-shared-windows.md`
- [x] `5.68` 共用 Settings 控件（`CfgSwitch`/`CfgSlider`、`KindRow`、`OptionField`）与服务进程模式（`Hold`、`restartPlan`、`RerunProcess`）——NightLight 崩溃 5 次后不再永久关闭（2026-12-09）→ `docs/5.68-shared-settings-services.md`
- [x] `5.69` 共用工具函数：所有通知同一应用名（`Proc.notifyArgv`）、`scripts/lib.sh`（带 ffmpeg 后备的视频帧、0644 写入）、`Proc.haveArgv`（2026-12-09）→ `docs/5.69-shared-helpers.md`
- [x] `5.70` root helper：两份 `copy_as_caller` 保持独立，测试保证逐字节相同——不新增 root 文件（2026-12-09）→ `docs/5.70-root-helper-lib.md`
- [x] `5.71` 壁纸卡片斜边锯齿：`components/SkewClip.qml`（`CurveRenderer` + `fillItem`，不用模板裁剪）、禁止 `clip` + 斜切的测试、`dev/aa-measure.sh`（6 % → 31–35 %）（2026-12-09）→ `docs/5.71-skewed-card-aa.md`
- [x] `5.72` 游戏 HUD 取代 MangoHud：测 FPS 的 Vulkan layer（`native/fps-layer`）、sell 自绘的 Overlay 层面板、设置页；与 MangoHud 一致（AVG / 1 % / 0.1 % low 相差不到 1 FPS），可在 Proton 下运行；dot 仓库移除 MangoHud + goverlay（2026-12-10）→ `docs/5.72-game-hud.md`
- [x] `5.73` Game HUD——5.72 最终复查后的小问题：layer 的表会增长、通过正确的 instance 查找函数、HUD 的快节奏单独读取、每个 socket 只有一个监听器、重载时无警告（2026-12-10）→ `docs/5.73-game-hud-followups.md`
- [x] `5.74` AI：Codex CLI 适配 Codex 0.177——模式 → 沙箱、图片走 `--image`、模型取自 Codex 缓存、等级 low…max、API 错误清晰；dot 仓库新增 Codex 模块（AI 组）（2026-12-12）→ `docs/5.74-ai-codex.md`
- [x] `5.75` 录屏：暂停 / 继续（gpu-screen-recorder，SIGUSR2）、丢弃录制；系统面板、状态栏按钮、IPC、按键 `Mod+Ctrl+Shift+R`（2026-12-14，未在真机验证）→ `docs/5.75-record-pause.md`
- [x] `5.76` 屏幕共享：状态栏隐私图标的菜单切换 niri 的动态屏幕投射来源（聚焦窗口 / 其他窗口 / 显示器 / 隐藏），停止 PipeWire cast（2026-12-14，未在真机验证）→ `docs/5.76-dynamic-cast.md`
- [x] `5.77` 通知：有 2FA / OTP 验证码时显示“复制验证码”按钮（英 / 越 / 中），复制时带敏感标记让剪贴板历史跳过；通知历史中也有（2026-12-14，未在真机验证）→ `docs/5.77-notif-otp-copy.md`
- [x] `5.78` 音乐：有多个 MPRIS 播放器时选择播放器（上一个 / 下一个、点击卡片上的“切换到 …”），固定首选播放器 `media.pinnedPlayer`，IPC `media nextPlayer|prevPlayer|pinPlayer`（2026-12-14，未在真机验证）→ `docs/5.78-media-player-pick.md`
- [x] `5.50` 按已连接显示器组合的显示器配置，插拔时自动应用（niri IPC，始终保留一个开启的屏幕）— 真实会话 OK，真实扩展坞未验证（2026-12-06）→ `docs/5.50-display-profiles.md`
- [x] `5.51` 跟进新的 Quickshell：同一份代码运行于 0.3.2 和 `quickshell-git`（用 `//@ if hasVersion` 包裹），两个版本 CI 均为绿色，已在 `master` 上实际运行（2026-12-06）→ `docs/5.51-quickshell-compat.md`
- [x] `5.52` AUR 软件包 `hoangducdt-sell-git`（PKGBUILD 由软件包列表生成，namcap 0 错误，从 `/usr/share` 实际运行）+ README“仅安装外壳”（2026-12-06）→ `docs/5.52-aur-package.md`
- [x] `4.30.1` 第 6 轮审计修复 — shell MEDIUM/LOW（git-guard、KDL、嵌套 niri、Game HUD、mpvpaper…）（2026-12-10）→ `docs/4.30.1-audit6-medium-low.md`
- [x] `4.3` 发布前审计（两个仓库，规则）——第 6 轮（2026-12-10）`NEEDS FIXES` → 在 `4.30*`、dot `4.31*` 中修复（包括 R4 部分：24 个 dot 模块、真实 `--repair`）→ `docs/4.3-pre-release-audit.md`
- [x] `4.3.1` 第 5 轮审计（在 dot `4.15` + `4.21` + `4.20` 之后；包括社区这一批：dot `4.18`–`4.21`，shell `4.24`）（历史已重置，`v1.0.0`，2026-12-06）→ `docs/4.3.1-audit5-and-history-reset.md`
