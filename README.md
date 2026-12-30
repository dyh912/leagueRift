<div align="center">

<img src="assets/logo.png" alt="LeagueRift Logo" width="112" height="112" />

# 峡谷裂隙 · LeagueRift

**一座轻量桌面伴侣，装下你的每一场峡谷对局。**

免费开源的 Windows 英雄联盟本地桌面助手。自动直连本机 LCU / SGP 客户端，集实时十人对局分析、完整战绩复盘、OP.GG 一键符文出装、单人 BP 模拟、对局自动化、本机 MCP 与 AI 教练于一体——全程本地运行、免登录、不上传隐私。

[![最新版本](https://img.shields.io/badge/%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC-v0.14.5-6366f1?style=flat-square)](https://github.com/dyh912/leagueRift/releases)
[![平台](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0284c7?style=flat-square)](#本地开发与构建)
[![协议](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](LICENSE)
[![技术栈](https://img.shields.io/badge/Tauri%202-Rust%20%2B%20React-8b5cf6?style=flat-square)](#技术架构)

<br />

**[下载 Windows 版](https://github.com/dyh912/leagueRift/releases) · [快速上手](#第一次打开先试试这三件事) · [核心功能](#核心功能一览) · [本地构建](#本地开发与构建)**

首次安装选 `LeagueRift-Setup.exe`，开箱即用无需登录账号。

[安装步骤](#本地开发与构建) · [隐私边界](#本地运行与隐私边界) · [参与贡献](CONTRIBUTING.md) · [反馈问题](https://github.com/dyh912/leagueRift/issues)

</div>

<br />

<div align="center">
  <img src="assets/showcase-ongoing.png" alt="实时对局与选人助手" width="100%" />
</div>

<br />

<div align="center">
  <img src="assets/showcase-matches.png" alt="战绩复盘与 AI 教练" width="100%" />
</div>

<br />

<div align="center">
  <img src="assets/showcase-tools.png" alt="实用工具箱与本机 MCP" width="100%" />
</div>

---

## 第一次打开，先试试这三件事

1. **接入英雄联盟客户端，打开「概览」**
   启动英雄联盟客户端（或直接通过 LeagueRift 快捷拉起 WeGame / TCLS / Riot Client），应用会自动感知本机 LCU 与 SGP 连接，实时展示召唤师身份卡、单双排 / 灵活组排段位走势、常用英雄徽章与近期对局表现。

2. **进入匹配或选人，切换到「对局」**
   自动读取双方十名玩家的近期战绩、段位、常用英雄、开黑小队与本机历史相遇记录；右侧 OP.GG 攻略面板会自动跟随你选择的英雄，支持一键写入符文页、召唤师技能与推荐出装方案。

3. **探索「工具栏」，按需开启增强能力**
   可按习惯启用**对局自动化**（自动接受对局、自动预选/禁选）、维护自己的**玩家标记备注库**、体验**单人 BP 模拟**，或开启**本机 MCP 服务**与 **BYOK AI 教练**，让大模型协助复盘每一场关键团战。

---

## 核心功能一览

| 模块 | 核心能力 |
| :--- | :--- |
| **📊 概览仪表盘** | 召唤师身份分析、单双排与灵活组排段位卡及历史趋势、近期分路表现、常用英雄收藏与成长成就 |
| **⚔️ 实时对局分析** | 自动感知大厅 / 选人 / 加载 / 游戏中阶段；十人近期战绩速览、开黑关系识别、历史相遇提醒与自定义标签 |
| **📘 OP.GG 英雄助手** | 选人阶段自动跟随当前英雄，覆盖排位、极地大乱斗与斗魂竞技场；支持一键写入符文、召唤师技能与装备方案 |
| **📜 深度战绩与回放** | 全模式战绩分页筛选、跨区召唤师搜索、好友排行、单局完整数据与时间线、前 14 分钟打野路线分析、本机回放下载播放 |
| **🎯 单人 BP 模拟** | 支持常规 BP 与全局 BP（Fearless Draft）单人阵容演练，覆盖 BO1 / BO3 / BO5 与步骤撤销 |
| **⚡ 对局自动化** | 自动接受匹配（可自定义延迟）、自动预选与自动禁选，支持随时一键暂停与取消待执行动作 |
| **🏷 玩家标记管理** | 基于本机 SQLite 的玩家备注与标签库，后续对局再次相遇自动高亮提示 |
| **🧠 AI 教练（BYOK）** | 自带 API Key 连接任意 OpenAI 兼容模型（OpenAI / DeepSeek / 本地 Ollama 等），生成结构化赛后复盘与实时对局提示 |
| **🔌 本机 MCP 服务** | 内建标准 Model Context Protocol 本地服务（默认关闭，仅监听 `127.0.0.1` + 独立令牌），轻松接入 Claude Desktop / Cursor 等 AI 工具 |
| **🎨 主题与隐私控制** | 内置多套深色主题、一键隐藏本机账号身份（适合录屏与直播）、本机缓存精细管理与偏好备份恢复 |

---

## 本地运行与隐私边界

LeagueRift 坚持 **纯本地、零强登录、隐私最小化** 设计：

- **纯 Rust 原生本机桥接**：基于 Tauri 2 + Rust 原生实现，无需后台常驻 Node.js 服务进程，启动轻量、资源占用低。
- **不收集账号凭据**：LCU 端口与令牌仅在本机内存中用于与英雄联盟客户端通信，不会上传至任何第三方服务器。
- **本地持久化存储**：遭遇记录、玩家标记、战绩详情与静态资源磁盘缓存全部保存在本机应用数据目录，可在设置中随时清理。
- **可选能力严格隔离**：AI 教练采用 BYOK 模式直连用户自行配置的接口；本机 MCP 服务默认关闭且强制令牌鉴权。

---

## 本地开发与构建

### 环境要求

- **操作系统**：Windows 10 / 11（x64）
- **Node.js**：20.x 或更高版本
- **Rust**：Stable 工具链（`x86_64-pc-windows-msvc`）+ Visual Studio 2022 C++ Build Tools
- **WebView2**：Windows 11 默认内置（Windows 10 需安装 Microsoft Edge WebView2 Runtime）

### 安装与运行

```powershell
# 克隆仓库
git clone https://github.com/dyh912/leagueRift.git
cd leagueRift

# 安装依赖
npm install

# 启动前端开发预览（浏览器模式）
npm run dev

# 启动完整 Tauri Windows 桌面端（开发模式）
npm run desktop:dev
```

### 生产构建与校验

```powershell
# TypeScript 类型检查与代码规范检查
npm run check
npm run lint

# 构建前端生产产物
npm run build

# 构建 Windows NSIS 桌面安装包
npm run desktop:build
```

---

## 技术架构

```text
leagueRift/
├── apps/
│   ├── client/                  # React 19 + TypeScript + Vite 前端界面
│   └── desktop/                 # Tauri 2 + Rust 桌面壳层、LCU/SGP 桥接、自动化、MCP 与 AI 教练
├── packages/
│   ├── domain/                  # 共享领域类型与单人 BP 模拟规则引擎
│   └── game-bridge/             # 本机游戏客户端桥接接口与数据结构契约
└── assets/                      # Logo 与项目视觉展示素材
```

- **前端层**：React 19 · TypeScript · Vite 7 · 模块化 CSS
- **桌面核心**：Tauri 2 · Rust · Tokio · Reqwest · Rusqlite · Windows Native API
- **客户端协议**：本地 LCU WebSocket / HTTPS · SGP 战绩接口 · CommunityDragon / DataDragon 静态资源本地缓存

---

## 免责声明与开源协议

- LeagueRift 未获得 Riot Games 的官方认可，也不代表 Riot Games 或任何参与制作或管理《英雄联盟》的官方人员的观点或意见。《英雄联盟》及 Riot Games 为 Riot Games, Inc. 的商标或注册商标。
- 本项目基于 [MIT License](LICENSE) 开源发布，欢迎 Star、Fork、反馈建议或提交 Pull Request（详见 [贡献指南](CONTRIBUTING.md) 与 [安全策略](SECURITY.md)）。

<div align="center">
  <sub>Made with ❤️ for League of Legends players · <a href="LICENSE">MIT License</a></sub>
</div>
