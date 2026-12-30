<div align="right">
  <a href="ACCESSIBILITY.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ACCESSIBILITY.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ACCESSIBILITY.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# 无障碍 — Hoàng Đức Sell

## 目标

让尽可能多的人能够使用这个 shell：文字清晰可读，动画可以关闭，日常操作可以用键盘完成。对比度以
[WCAG 2.2](https://www.w3.org/TR/WCAG22/) 为参考；本项目**尚未**经过独立的无障碍审查，也不声明符合任何标准。

## 已支持

在**设置 → 外观 → 无障碍**或系统面板的**无障碍**磁贴中开启：

- **大字体**：shell 和 GTK 应用的文字至少放大到 1.25 倍。shell 的界面缩放和字号也可以单独调整。
- **高对比度**：shell 界面上的文字对比度至少为 7:1，并去掉毛玻璃。关闭时文字仍至少为 4.5:1。
- **减少动态效果**：过渡立即完成，停止装饰性动画、视频壁纸和 niri 的动画。
- **Orca 屏幕阅读器**：用 `Mod+Alt+S` 开关；需要 `orca` 软件包（设置中有安装按钮）。

其他工具：

- **放大镜**（`Mod+Alt+Z`）：在定格的屏幕图像上放大 1–12 倍，可反色、增强对比度。
- **听写**（`Mod+Alt+V`）：说话，文字输入到当前窗口。
- **屏幕键盘**：从系统面板或状态栏上的标签打开；需要 `wtype` 软件包。
- **单声道音频**：合并两个声道，方便单耳聆听的人。
- **键盘**：启动器、窗口切换、电源菜单、快捷键表和壁纸选择器有按键操作；快捷键可在设置中修改。

## 环境

CachyOS / Arch，niri 和 Quickshell 版本见[要求](README.Zh.md#系统要求)。面向的屏幕阅读器是 Orca。对比度有自动化测试；其余部分由人工检查。

## 已知限制

- shell 自身的界面**尚未向屏幕阅读器提供名称和角色**：Orca 能读出支持它的应用，但不能正确读出 shell 的状态栏、面板和设置。
- 状态栏、面板和设置中的许多按钮只能用鼠标或触摸操作；还不能用 Tab 键切换。
- Orca 开关和屏幕键盘只用 `orca` 和 `wtype` 的替代程序试过，**尚未用真实程序验证**。
- 高对比度只作用于 shell，不改变其他应用。Qt 应用可能不跟随大字体。
- 放大镜放大的是静止图像，不跟随实时画面。
- **登录界面（SDDM、Sell 自己的登录管理器）和锁屏**同样尚未向屏幕阅读器提供名称和角色，而且那里不会运行屏幕阅读器：需要 Orca 才能登录的用户应保留系统默认的登录管理器，并关闭自动锁屏。SDDM 的屏幕键盘可在 设置 → 登录 中开启。

## 报告障碍

如果有无法使用的地方，请提交[无障碍 issue](https://github.com/hoangducdt/hoangducdt-sell/issues/new?template=accessibility.yml)。
请说明：想做什么、卡在哪里、使用的辅助工具（名称、版本）。越南语、英语、中文均可；无需说明你的健康状况。

维护者会查看这些报告；本项目由志愿者维护，因此不承诺修复时间。

## 贡献时

- 颜色、字号和动画时长取自 `Theme`，这样大字体、高对比度和减少动态效果才会生效。
- 不要只用颜色传达信息：同时加上图标或文字。
- 新增部分应能用键盘操作，并能用 Esc 关闭。
- 无障碍功能有变动时，在同一个提交中更新本文档。
