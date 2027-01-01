# agy-sidebar-plus（侧栏增强）

**面向 Google Antigravity 2.0 桌面端的 100% 独立原生侧栏增强插件。**

零修改 `app.asar`、零 npm 运行时依赖、零外网请求、不篡改启动快捷方式，也不耦合任何第三方伴生套件的内部钩子。基于 Node 24 原生 ESM、只读 SQLite 与单一 DOM 适配层，提供克制耐看的中英双语侧栏体验。

> Independent native sidebar enhancement plugin for Google Antigravity 2.0 (desktop). Zero `app.asar` patching, zero npm runtime dependencies, zero network requests, no coupling to third-party companion internals.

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

安装完成后重启 Antigravity（或在 Plugins 管理页开启插件）即可由客户端原生宿主管家接管 Sidecar。

---

## 核心特性

1. **顶部时间流 + 下方项目树同屏**
   - 保持 Antigravity 原生 `Group By: Project` 折叠树不丢失。
   - 在原生虚拟滚动列表上方插入独立可折叠、限高可滚动的「最近对话」区（默认可见 6 行，可滚近 20 条）。
   - 「运行中 / 待审批」对话自动置顶，按 `raw_summary` protobuf 精准区分后台任务（`not_fully_idle = 1` 显示「运行中」）与真实审批等待（`waiting_steps` 显示「待审批」），标题优先跟随侧栏实时渲染文字（兼容各类标题翻译插件），点击毫秒级 SPA 无刷新切换。
2. **项目级默认自动柔和配色与自定义图标**
   - 基于不可变 `projectId`（FNV-1a 哈希），开箱自动为每个项目分配 8 组 `@radix-ui/colors@3.0.0` 官方柔和色阶（亮/暗双模式自适应），项目重命名不丢样式。
   - 项目标题行整行柔和底色填充 + `0.5px` 细描边；支持随时手工改色、显式选「无」关闭、或点「清除样式」恢复自动配色。
   - 支持 Emoji 与本地 PNG / WebP / SVG 自定义图标（512 KB 上限、魔数校验、O(n) SVG XSS/XXE/外链严格拦截、仅通过 `<img>` 渲染）。
3. **单会话独立配色与图标覆盖**
   - 按永久 `conversationId`（`data-cascade-id`）单独覆盖配色和图标。
   - 未覆写的项目子会话保持素净，仅左侧 `2.5px` 垂直胶囊色条提示归属；顶部时间流同步显示对应项目色点。
   - 虚拟滚动复用 DOM 节点时主动清理旧样式、图标和徽标，杜绝串色。
4. **防误消未读完成徽标**
   - 后台对话（含窗口失焦期间当前对话）完成后自动挂上克制的「已完成」徽标并持久化到本地。
   - 点选左侧会话标题**不会**误消；仅当聚焦或交互右侧对话/输入区后才自动消除，也支持点击徽标单消与顶栏「全部已读」。
   - 悬停行时徽标与相对时间自动淡出让位，不遮挡原生归档与更多操作按钮。
5. **克制当前会话高亮与双语界面**
   - 上下两区同步标识当前查看的会话（`2.5px` 左条 + Radix Step 3 柔和底色 + 字重增强），无跑马灯、极光流动或频闪动效。
   - 左侧栏顶部导航常驻 **「侧栏增强」** 入口（首页、新建对话、插件页及暂停态均可直接打开），也可从「最近对话」标题栏 **`⚙`** 浮层点击 **「打开完整设置页」** 呼出内置完整设置弹窗；行内悬停外观按钮（兼支持 `Shift+右键`，零劫持原生右键菜单）与右侧 Aux Pane 设置页同时保留。
   - 内置轻量中英双语（`自动 / 中文 / EN`），默认跟随客户端侧栏语言。

---

## 环境要求

- Google Antigravity 2.0 桌面端（已实测 `2.43.1`），启动参数需开启 `--remote-debugging-port=0`（本插件只复用已有 `DevToolsActivePort`，不擅自修改快捷方式）。
- Node.js `>= 22.13` / 推荐 `24+`（使用内置 `node:sqlite` 与原生 `WebSocket`）。

---

## 架构与安全设计

- **双通道本机回环鉴权**：Aux Pane 绑定 `127.0.0.1:$ANTIGRAVITY_SIDECAR_WEB_PORT` 并校验 `ANTIGRAVITY_SIDECAR_UI_TOKEN`（`?token=` 仅限图片 GET，强制 `Origin` 与 `CSP`）；CDP 客户端回连 Bridge 绑定 `127.0.0.1:0` 临时端口，使用每次启动随机生成的 32 字节令牌（`timingSafeEqual`）与 fail-closed CORS。
- **零危险 DOM API**：客户端与 Aux Pane 全程纯安全 DOM API（零 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval` / `new Function`）。
- **单适配层抗升级**：全部宿主 DOM/Fiber 选择器集中在 `client/adapter.js`，客户端更新后仅需维护这一处文件。
- **隔离持久化**：配置、未读队列与图标存放在 `~/.gemini/antigravity/plugin_data/agy-sidebar-plus/`，内置 Windows `EPERM`/`EBUSY` 原子写重试与降级策略。
- **命名空间隔离**：CSS 类名 `asp-*`、属性 `data-asp-*`、样式表 `#asp-style`、全局单例 `window.__aspSidebarPlus`，支持 `teardown()` 无痕还原。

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
