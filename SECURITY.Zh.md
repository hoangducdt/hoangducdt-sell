<div align="right">
  <a href="SECURITY.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="SECURITY.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="SECURITY.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# 安全策略 — Hoàng Đức Sell

## 受支持的版本

只有 `main` 分支上的最新版本会获得安全修复。报告前请先更新
（`git -C ~/.local/share/hoangducdt-sell pull --ff-only`）。

## 私下报告

**不要为安全问题创建公开 issue。** 请使用 GitHub 的私有漏洞报告功能：

1. 打开 [hoangducdt-sell](https://github.com/hoangducdt/hoangducdt-sell/security) 仓库的 **Security** 标签页。
2. 选择 **Report a vulnerability**（Security Advisories）并提交报告。

请包含：版本（commit）、复现步骤、影响（谁能做什么），以及你想到的修复方式。可以用英语或越南语撰写。

## 范围

属于范围内：

- **安装程序** `scripts/install.sh`：它如何使用 `sudo`、通过 `pacman`/`paru` 安装的软件包、它写入的文件。
- **以 root 运行的辅助程序**，位于 `/usr/lib/hoangducdt`：`sddm-install`、`plymouth-video`、`nm-dns`、`lan-name`、`firewall`、`autologin`、`lid`、`drives`、`docker-dir`、`printers`、`login-ctl`
  （`scripts/sddm-install.sh`、`scripts/plymouth-video.sh`、`scripts/nm-dns.sh`、`scripts/lan-name.sh`、`scripts/firewall.sh`、`scripts/autologin.sh`、`scripts/lid.sh`、`scripts/drives.sh`、`scripts/docker-dir.sh`、`scripts/printers.sh`、`scripts/login-ctl.sh` 的副本），以及 Settings 如何通过 `pkexec` 调用它们。
- **Sell 登录管理器**（`login/`，仅在已安装时）：以 root 运行、询问 PAM 并打开会话的 C 程序，D-Bus 服务，欢迎程序，救援界面，PAM 文件，polkit 规则。
- **polkit 动作** `org.hoangducdt.sell.policy`（`packages/polkit/`）。
- **写入用户配置的脚本**：`scripts/niri-cfg-write.sh`、`scripts/app-cfg-write.sh`、`scripts/niri-include.sh`，
  以及外壳写入 `~/.config` 的所有位置。
- 密钥环中（`secret-tool`）的 **AI 服务商 API 密钥**及其传递给 `curl` 的路径（`scripts/ai-request.sh`、
  `scripts/ai-models.sh`、`scripts/stt.sh`）。
- **云盘**：后台程序 `sell-onedrive`（OneDrive 和 Google Drive，代码在 `onedrive/`）、它保存的登录令牌，以及它挂载、上传、下载和删除文件的方式。
- **网络访问**：Microsoft Graph、Google Drive，对 AI 服务商、天气、歌词的请求，whisper 模型的下载。
- AI 标签页读取工作文件夹中的文件（`scripts/ai-files.sh`）以及 AI 提议的操作。

不属于范围：niri、Quickshell、Qt、SDDM、Plymouth 或 AUR 软件包中的问题（请向相应项目报告）；已经能以你的账户
运行命令的人可以修改你的配置。

## 响应

本项目由一人在业余时间维护。目标：约 7 天内确认收到，约 14 天内完成评估，并尽快修复严重问题。修复进入 `main`
时会通知你；之后发布安全公告，并按你的意愿致谢。

## 安全设计

- **只通过 root 所有的辅助程序获得 root 权限。** Settings 中需要 root 的操作（登录界面、启动视频、DNS、网卡名称、防火墙、自动登录、合盖、磁盘）运行
  `/usr/lib/hoangducdt` 中属于 root 的副本，每项操作有各自绑定到该确切路径的 polkit 动作（`auth_admin`）。
  Settings 从不对用户可修改的文件运行 `pkexec bash`；`pkexec` 会丢弃环境变量，因此辅助程序始终使用系统路径。每次安装 / 更新（`install.sh`，包括 `--groups none`）在已安装的辅助程序与仓库不同时会重新复制，
  因此对它们的修复能到达已安装的机器。
- **安全写入配置。** 用户文件只通过 `scripts/niri-cfg-write.sh`（写入前在副本上用 `niri validate` 检查）和
  `scripts/app-cfg-write.sh`（检查语法，仅当文件仍是读取时的内容才写入，并加锁）写入。每次写入都备份到
  `~/.local/state/hoangducdt/*-backups`；符号链接保持不变。
- **API 密钥绝不出现在命令行或配置文件中。** 密钥保存在密钥环中，通过文件描述符传给 `curl`（不会出现在
  `/proc/*/cmdline` 中），并且只通过 `https://` 发送（`localhost` 除外）。
- **下载会被校验。** whisper 模型在使用前会校验 sha256。
- **云盘令牌只有你的账户能读取。** Google 令牌保存在密钥环中（密钥环拒绝时暂存于权限为 `0600` 的文件）；OneDrive 令牌保存在守护进程状态目录里权限为 `0600` 的文件中。
- **通过 PAM 的指纹解锁。** 锁屏使用外壳自带的 PAM 文件（`assets/pam/sell-fprint`），不修改 `/etc/pam.d`；密码始终可用。
- **配色模板只写入主目录内。** `scripts/template-write.sh` 会检查真实路径（已跟随符号链接）位于 `$HOME` 内；上次不是由它写入的文件（按 md5 比较）会先备份再覆盖；写入时锁定 md5 列表。
- **外部命令有时间限制。** Arch 新闻通过 `https://` 下载并有时间限制；`agy` 和 `fprintd-list` 在 `timeout` 下运行。
- **仓库中没有机密。** 没有提交任何用户的密钥、令牌或密码。一个有意的例外：`onedrive/internal/auth/google_app.go` 中的 Google 桌面应用客户端；
  Google 不把这类客户端视为机密，在用户登录之前它也打不开任何数据。你的配置和历史记录位于仓库之外
  （`~/.config/hoangducdt`、`~/.local/state/hoangducdt`）。
- **可以移除。** `scripts/install.sh --uninstall` 会删除外壳添加到你配置中的每一行；备份可以让你逐个恢复文件。
