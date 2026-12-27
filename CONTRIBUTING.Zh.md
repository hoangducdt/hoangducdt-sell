<div align="right">
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="CONTRIBUTING.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="CONTRIBUTING.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# 为 Hoàng Đức Sell 做贡献

感谢你愿意参与。本页说明如何搭建开发环境、运行检查以及提交改动。

## 搭建环境

需要一台装有 niri ≥ 26.04 和官方仓库版 Quickshell 0.3.2（也支持 `quickshell-git`，见[系统要求](README.Zh.md#系统要求)）的 CachyOS / Arch 机器，
以及 `nodejs`（运行测试）和 `qt6-declarative`（`qmllint`）。

```sh
git clone https://github.com/<你的账户>/hoangducdt-sell
cd hoangducdt-sell
scripts/install.sh --dry-run        # 查看需要哪些软件包
scripts/link.sh                     # ~/.config/quickshell/hoangducdt → 当前检出目录
scripts/dev-nested.sh               # 隔离的嵌套 niri（独立 D-Bus、配置、运行目录；关机被拦截），外壳来自仓库
scripts/readme-shots.sh             # 在嵌套 niri 中重新截取 README 截图，个人信息替换为中性值
```

如果 `~/.config/quickshell/hoangducdt` 是一个真实目录，`scripts/link.sh` 不会覆盖它。文件变化时外壳会自动重新加载；
用 `qs log -c hoangducdt` 查看 QML 错误。在真实会话中通过 IPC（`qs -c hoangducdt ipc show`）和截图进行检查。

## 检查

```sh
node --test 'tests/*.test.js'     # 纯逻辑（lib/*.js）、SDDM 布局、使用假系统命令的脚本
scripts/lint.sh                     # qmllint
scripts/smoke-headless.sh           # 在无头合成器（cage）中启动外壳，独立总线：能加载、无 QML 错误
scripts/smoke-tour.sh               # 与 CI 相同：外壳在无头 niri 中运行，打开每个面板 / 设置页 / 样式（约 90 秒）
scripts/quickshell-next.sh          # 同 CI「Quickshell next」：在容器中构建 Quickshell master 后运行 smoke
shellcheck -S warning scripts/*.sh dev/*.sh dev/fake-cups/* .githooks/*   # 与 CI 相同
npx eslint .                        # JavaScript（eslint.config.js；临时安装：npm i --no-save eslint@9 @eslint/js@9 globals）
ruff check .                        # Python（ruff.toml）
actionlint                          # GitHub Actions 工作流
(cd onedrive && go vet ./... && go run honnef.co/go/tools/cmd/staticcheck@2026.2.2 ./...)   # Go
npx markdownlint-cli2 "**/*.md"     # 与 CI 相同（配置：.markdownlint-cli2.yaml）
```

修改 Settings 页面后，运行 `node scripts/gen-settings-index.js`（忘记时测试会报错）。CI 会对每个 pull request
运行以上全部步骤。

## 规则

1. **先写测试，修复根本原因。** 先写能复现问题的测试（看到它失败），再修复。不要隐藏警告，不要猜测：先阅读代码和
   文档。纯逻辑放在 `lib/*.js` 中，以便用 node 测试。
2. **界面字符串用越南语编写**，通过 `I18n.tr("…")`（`qs.services`），并在 `lib/i18n.js` 中提供英文和中文翻译
   （测试会报告未翻译的字符串）。
3. **界面**的取值来自 `Theme`（`qs.theme`），设置通过 `Config.get/set`（`qs.config`）。样式和数值用可视化预览块
   选择，不用下拉列表。
4. **测试中绝不触碰真实配置。** 测试使用隔离的目录树（临时 `HOME`/`XDG_*`，`cp -rL` 副本）。
5. **用户文件只能通过安全写入脚本写入**：`scripts/niri-cfg-write.sh`（niri 配置，写入前先在副本上用
   `niri validate` 检查）和 `scripts/app-cfg-write.sh`（kitty、GTK、fish、starship、Claude Code）。两者都会备份到
   `~/.local/state/hoangducdt/*-backups` 并保留符号链接。
6. **结构性改动**（新目录、主要数据流、新服务）：在同一个提交中更新 [docs/architecture.md](docs/architecture.Zh.md)
   中的两张图。
7. **每项任务一个条目**：在 [ROADMAP.md](ROADMAP.Zh.md) 中添加条目，并根据 [docs/_TEMPLATE.md](docs/_TEMPLATE.Zh.md)
   创建 `docs/X.Y-名称.md`（最多约 120 行；更大时拆分为子条目）。完成后在该文件中记录说明并勾选 `[x]`。
8. Quickshell 0.3.2：在根为 `PanelWindow` 的文件中不能使用 `component X:`（拆到单独文件）；`Singleton` 中的
   `Repeater` 不会创建任何东西（使用 `Instantiator`）；`set`/`unset` 不能用作信号名。
9. 文档和代码只描述本项目；对其他项目的致谢放在 [CREDITS.md](CREDITS.md)。
10. **三语文档：** 仓库根目录（`CHANGELOG.md`、`CREDITS.md` 除外）和 `docs/` 中的所有文档，包括 `ROADMAP.md`，
    都有越南语（`X.md`，原文）、英语（`X.En.md`）和中文（`X.Zh.md`）三个版本。修改其中一个，就在同一个提交中修改全部三个；三者不一致时
    `tests/translations.test.js` 会报错。
11. **代码中不写注释**（包括测试、脚本和工作流）：代码应自我说明，原因写在文档、提交信息或测试名称中。
    保留：工具读取的行（shebang、`shellcheck …` 等）、`TODO …`，以及空 `catch { }` 块中唯一的注释。
    `node scripts/comments.js` 列出注释，`--fix` 删除；`tests/no-comments.test.js` 会拦截。

## 提交

- 摘要行使用祈使语气，说明**做了什么**；正文说明**为什么**（必要时说明如何验证）。例如：
  `fix(dock): keep pinned order when an app is removed`。
- 使用你自己的 git 身份提交（`git config user.name` / `user.email`）。
- 每个提交是一项完整的任务：测试、lint 和文档随改动一起提交。

## Pull request

1. Fork 仓库，从 `main` 创建分支。
2. 运行全部[检查](#检查)；界面改动请附上截图。
3. 以可审阅状态（不是草稿）打开 pull request：描述问题、修复方式、验证方法以及对应的 ROADMAP 条目。
4. CI 必须通过。审阅者可能要求补充测试或拆分改动。

## 提问

提问、想法、分享配置：[Discussions](https://github.com/hoangducdt/hoangducdt-sell/discussions)。错误报告和具体的功能请求：请提交 [GitHub issue](https://github.com/hoangducdt/hoangducdt-sell/issues)。安全问题**不要**
发到公开 issue——见 [SECURITY.Zh.md](SECURITY.Zh.md)。

参与本项目即表示你同意遵守行为准则：[CODE_OF_CONDUCT.Zh.md](CODE_OF_CONDUCT.Zh.md)。

提交贡献即表示你同意改动以本项目的 MIT 许可证发布。
