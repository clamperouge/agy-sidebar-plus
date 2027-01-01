# agy-sidebar-plus（侧栏增强）

让 Google Antigravity 2.0 左边的对话栏更好用、更清楚的小插件：最近在聊的和正在跑的会话放在最上面，项目自带柔和颜色和图标，后台任务跑完会挂个不抢眼但不会误消的「已完成」提醒。

不改安装包、不改快捷方式、不联网、不碰别的插件，不想要了直接卸载就能恢复原样。

> A lightweight, standalone sidebar plugin for Google Antigravity 2.0 desktop: recent timeline above the project tree, automatic soft project colors and custom icons, and anti-accidental-dismiss completion badges. No app patching, no shortcut edits, no network calls.

---

## 装上之后有什么变化？

如果你平时同时开着好几个项目、十几个对话，原生侧栏经常要来回翻找，也很难一眼分清哪个刚跑完。装上之后，左边会多出这几样实用的小改动：

1. **顶部多了一块「最近对话」，不用来回翻项目树**
   下面的项目折叠树原封不动，最上面多出一个可以折叠、限高滚动的「最近对话」小区块（默认显示 6 行，可以往下滚看最近 20 条）。正在跑的、等你确认的会自动排在最前，点一下直接切过去。
2. **每个项目自带柔和底色，改名也不丢**
   装上就自动给每个项目配上柔和的浅底色和细边框，深浅模式都看得清。鼠标移上去点小铅笔，就能随时换颜色、选 Emoji，或者传自己的 PNG / WebP / SVG 图标。项目底下的对话会带一条细细的同色竖线，一眼知道属于哪个项目。
3. **重要对话可以单独标色换图标**
   某个对话特别关键，想跟同项目的其他对话区分开？悬停点它自己的小铅笔（或者 `Shift+右键`），就能单独换颜色、换图标，不影响项目里其他对话。
4. **后台任务跑完挂「已完成」提醒，点一下标题不会误消**
   以前最烦的就是刚点进来看一眼，未读提醒就消失了。现在只有你在右边聊天区或输入框里操作过（或者自己点徽标 / 顶栏「全部已读」），提醒才会消掉。而且会老老实实区分「运行中」和真正的「待审批」，不会因为有个后台命令在跑就一直虚报「待审批」。鼠标放上去时徽标会自动让位，不挡原生按钮。
5. **随时在左侧栏改设置，不折腾**
   左侧栏「插件」下面直接多了一个常驻的「侧栏增强」按钮，不管你在首页、新建对话还是插件页（甚至插件暂停时）都能点开完整设置；「最近对话」标题栏右边也有个 `⚙` 小齿轮可以快捷调语言、行数和自动配色。整体风格克制安静，没有跑马灯和闪烁动效。

---

## 快速安装（Quick Install）

### 方式 1：发给 AI 一句话自动安装（推荐）

直接把下面这句话发给你的 AI 助手（Antigravity / Codex / Claude Code 等都可以）：

```text
请帮我安装或更新 Google Antigravity 插件 https://github.com/clamperouge/agy-sidebar-plus ：下载最新 Release 压缩包（或克隆仓库）到临时目录，运行 node scripts/install.mjs 安装到本机插件目录，完成后清理临时目录并提醒我重启或启用插件；不要修改我的快捷方式、app.asar 或 config.json。
```

English prompt:

```text
Install or update the Google Antigravity plugin from https://github.com/clamperouge/agy-sidebar-plus: download the latest Release archive (or clone the repo) into a temp directory, run node scripts/install.mjs, clean up the temp directory, and let me know when to restart or enable it. Do not modify my shortcuts, app.asar, or config.json.
```

### 方式 2：直接下载 Release 压缩包安装（无需 Git）

前往 [Releases 页面](https://github.com/clamperouge/agy-sidebar-plus/releases/latest) 下载：

- Windows：`agy-sidebar-plus-v0.1.0.zip`
- macOS / Linux：`agy-sidebar-plus-v0.1.0.tar.gz`
- 校验文件：`SHA256SUMS.txt`

解压后进入 `agy-sidebar-plus/` 目录执行：

```bash
node scripts/install.mjs
```

### 方式 3：源码克隆与开发命令

```bash
git clone https://github.com/clamperouge/agy-sidebar-plus.git
cd agy-sidebar-plus

# 安装到 ~/.gemini/config/plugins/agy-sidebar-plus/
node scripts/install.mjs

# 运行全部单元测试
node --test tests/*.test.mjs

# 检查客户端注入包构建
npm run build

# 打包发布文件（输出到 dist/）
npm run pack

# 真实窗口只读 CDP 锚点健康检查（支持 --screenshot <path>）
node scripts/smoke-cdp.mjs

# 卸载（默认保留 plugin_data，加 --purge 一并删除）
node scripts/uninstall.mjs
```

安装完成后重启 Antigravity（或在 Plugins 管理页开启插件）即可生效。

---

## 环境要求

- Google Antigravity 2.0 桌面端（已实测 `2.43.1`），启动时需带 `--remote-debugging-port=0` 参数（插件只复用已有调试端口，不会擅自修改你的快捷方式）。
- Node.js `>= 22.13` / 推荐 `24+`（直接使用内置 `node:sqlite` 与原生 `WebSocket`，零第三方 npm 依赖）。

---

## 技术与安全细节（给想看实现的人）

- **稳定绑定不丢样式**：项目配色与图标按不可变 `projectId` 存储（FNV-1a 哈希自动分配 8 组 `@radix-ui/colors@3.0.0` 色阶），单会话覆盖按 `data-cascade-id` 存储；虚拟滚动复用 DOM 节点时主动清理旧样式防串色。
- **状态识别准确**：只读解析本地 `conversation_summaries.db` 的 `raw_summary` protobuf，区分后台任务（`not_fully_idle = 1` 显示「运行中」）与真实审批等待（`waiting_steps` 显示「待审批」），不误置顶残留后台计数的空闲对话。
- **双通道本机回环鉴权**：Aux Pane 绑定 `127.0.0.1:$ANTIGRAVITY_SIDECAR_WEB_PORT` 并校验 `ANTIGRAVITY_SIDECAR_UI_TOKEN`（`?token=` 仅限图片 GET，强制 `Origin` 与 `CSP`）；CDP 客户端回连 Bridge 绑定 `127.0.0.1:0` 临时端口，使用启动随机生成的 32 字节令牌（`timingSafeEqual`）与 fail-closed CORS。
- **零危险 DOM API 与安全图标**：客户端与 Aux Pane 全程纯安全 DOM API（零 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval` / `new Function`）；自定义图标限 512 KB、做魔数校验与 O(n) SVG XSS/XXE/外链拦截，仅通过 `<img>` 渲染。
- **单适配层抗升级与隔离卸载**：全部宿主 DOM/Fiber 选择器集中在 `client/adapter.js`；配置与图标隔离保存在 `~/.gemini/antigravity/plugin_data/agy-sidebar-plus/`（含 Windows `EPERM`/`EBUSY` 原子写重试与降级）；CSS 类名 `asp-*`、属性 `data-asp-*`、样式表 `#asp-style`、单例 `window.__aspSidebarPlus`，支持 `teardown()` 无痕还原。

---

## 目录结构

```text
├── plugin.json                # Antigravity 插件清单
├── package.json               # 零运行时依赖清单与脚本
├── assets/logo.svg            # 插件图标
├── sidecars/sidebar/          # Sidecar 入口与 sidecar.json
├── lib/                       # 路径、Radix 色板、i18n、原子写、存储、图标校验、只读 SQLite、Bridge、Aux Pane、CDP 宿主
├── client/                    # 单适配层 adapter.js + 样式/时间流/配色引擎/未读跟踪/浮层/完整设置弹窗 settings-modal.js/拼接器
├── scripts/                   # install.mjs / uninstall.mjs / smoke-cdp.mjs / pack-release.mjs
└── tests/                     # node:test 单元测试
```

---

## 许可证

本项目采用 **MIT + No Capture License (`MITNC-1.1`)**（SPDX：`LicenseRef-MITNC-1.1`，源码公开协议，非 OSI 开源协议），完整条款见根目录 [LICENSE](./LICENSE)。
