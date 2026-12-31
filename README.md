<div align="center">

<img src="assets/logo.png" alt="LeagueRift Logo" width="112" height="112" />

# 峡谷裂隙 · LeagueRift

**一座轻量桌面伴侣，装下你的每一场峡谷对局。**

免费开源的 Windows 英雄联盟本地桌面助手。基于 **Tauri 2 + Rust 原生核心** 直连本机 LCU / SGP 客户端，集 **实时十人对局分析**、**OP.GG 英雄榜与一键符文出装**、**深度战绩与跨区搜索**、**7 阶铝箔宝石成就殿堂**、**单人全局 BP 模拟**、**对局自动化**、**本机 MCP** 与 **BYOK AI 教练** 于一体——全程本地运行、免登录、不上传隐私。

[![最新版本](https://img.shields.io/badge/%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC-v1.2.2-6366f1?style=flat-square)](https://github.com/dyh912/leagueRift/releases/latest)
[![Windows 构建](https://img.shields.io/github/actions/workflow/status/dyh912/leagueRift/build-windows.yml?style=flat-square&label=Windows%20EXE%20%E6%9E%84%E5%BB%BA)](https://github.com/dyh912/leagueRift/actions/workflows/build-windows.yml)
[![平台](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0284c7?style=flat-square)](#下载与安装)
[![协议](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](LICENSE)
[![技术栈](https://img.shields.io/badge/Tauri%202-Rust%20%2B%20React%2019-8b5cf6?style=flat-square)](#技术架构)

<br />

**[📥 下载 Windows 安装包 (.exe)](https://github.com/dyh912/leagueRift/releases/latest) · [🖥 实机界面预览](#实机界面展示) · [✨ 核心功能](#核心功能一览) · [🚀 快速上手](#第一次打开先试试这四件事) · [🛠 本地构建](#本地开发与构建)**

下载最新 Release 中的 `LeagueRift_1.2.2_x64-setup.exe` 安装即可，开箱即用无需登录账号，且**内置基于 GitHub Releases 的签名自动远程更新**。

[GitHub Actions 自动构建](https://github.com/dyh912/leagueRift/actions/workflows/build-windows.yml) · [隐私边界](#本地运行与隐私边界) · [常见问题](#常见问题) · [参与贡献](CONTRIBUTING.md) · [反馈问题](https://github.com/dyh912/leagueRift/issues)

</div>

---

## 实机界面展示

> 以下全部画面均截取自 **Windows 实机运行的 LeagueRift `v1.2.1` 桌面客户端**（直连真实英雄联盟客户端 LCU / SGP 与 OP.GG 实时数据）。

### 📊 概览仪表盘 · 身份卡、段位走势与头像铝箔宝石

自动识别本机英雄联盟客户端，呈现召唤师身份画像、单双排 / 灵活组排段位与历史曲线、近 20 场分路胜率、常用英雄徽章收藏，以及悬垂于头像正下方的 **无边框 Rex 铝箔成就主宝石**。

<div align="center">
  <img src="assets/screenshot-overview.png" alt="LeagueRift 概览仪表盘实机界面" width="100%" />
</div>

<br />

### ⚔️ 实时对局十人速览 · 战绩、开黑关系、遭遇提醒与打野倾向

选人、加载与对局阶段自动并发预取双方十名玩家的近期战绩、历史最高段位、开黑小队分组、历史相遇标记、前 14 分钟打野路线偏好与智能状态标签；离局时也可对任意历史对局一键发起「模拟分析」。

<div align="center">
  <img src="assets/screenshot-ongoing.png" alt="LeagueRift 实时对局十人分析实机界面" width="100%" />
</div>

<br />

### 📘 OP.GG 英雄榜与一键符文出装工作台

无需进入选人即可随时浏览 **OP.GG 实时英雄梯度榜**（支持经典排位、极地大乱斗与斗魂竞技场，按分路 / 段位 / 地区 / 版本筛选与搜索）；点选任意英雄即可进入完整出装工作台，**一键应用推荐符文页、召唤师技能与装备方案**，并查看技能加点与优劣势对线数据。

<div align="center">
  <img src="assets/screenshot-opgg-build.png" alt="LeagueRift OP.GG 符文出装与对线工作台实机界面" width="100%" />
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshot-opgg.png" alt="OP.GG 实时英雄梯度榜" width="100%" />
      <br />
      <sub><b>OP.GG 实时英雄榜</b> · 多模式 / 分路 / 地区 / 版本即时筛选</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshot-search.png" alt="跨区召唤师搜索与好友侧栏" width="100%" />
      <br />
      <sub><b>跨区玩家搜索与好友侧栏</b> · 合区对照、近期访问置顶与快捷观战</sub>
    </td>
  </tr>
</table>

<br />

### 📜 深度战绩与完整单局复盘

支持全模式筛选、分页浏览、红蓝方胜率环与场均评分总览；展开任意对局即可查阅十人完整数据表、符文详情（对齐 League Akari 紧凑悬浮提示）、关键事件、装备构建、经济时间线、打野路线偏好与本机回放一键播放。

<div align="center">
  <img src="assets/screenshot-match-detail.png" alt="LeagueRift 深度战绩与完整单局详情实机界面" width="100%" />
</div>

<br />

### 🧠 AI 赛后复盘 · 零幻觉本地诊断与死亡账本

单局详情内置 **「AI 复盘」** 面板：无需联网即可基于真实时间线自动提取 **10 / 14 分钟对线期补刀与经济差**、**确定性复盘诊断（零幻觉 · 本地规则引擎）** 与 **死亡账本 × 龙/塔资源关联**，给出可执行的下局改进建议；配置 BYOK API Key 后还可一键生成 **AI 深度点评** 与 **语音朗读总结**。

<div align="center">
  <img src="assets/screenshot-ai-review.png" alt="LeagueRift AI 赛后复盘与确定性诊断实机界面" width="88%" />
</div>

<br />

### 💎 裂谷成就系统 · 7 阶无边框 Rex 铝箔宝石殿堂

内置专属本地成就成长体系，划分 **青铜阶 → 白银阶 → 黄金阶 → 铂金阶 → 钻石阶 → 大师阶 → 王阶** 7 大阶位，打造无边框多面体 Rex 铝箔全息流光宝石，自动联动本机真实战绩、小本本标记与日常探索进度，支持自由佩戴专属主宝石、精选勋章与称号。

<div align="center">
  <img src="assets/screenshot-achievements.png" alt="LeagueRift 裂谷成就系统殿堂实机界面" width="100%" />
</div>

<br />

### 🎯 单人 BP 模拟 & ⚡ 实用工具箱（自动化 / 标记 / MCP / AI 教练）

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshot-bp.png" alt="单人 BP 模拟与客户端同步" width="100%" />
      <br />
      <sub><b>单人 BP 模拟</b> · 标准征召 / 全局 BP 演练与自定义房间同步</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshot-tools.png" alt="Rust 原生对局自动化与工具箱" width="100%" />
      <br />
      <sub><b>实用工具栏</b> · Rust 原生对局自动化、玩家标记库、本机 MCP 与 AI 教练</sub>
    </td>
  </tr>
</table>

---

## 下载与安装

### 方式一：直接下载预编译 Windows 安装包（推荐）

前往 [GitHub Releases](https://github.com/dyh912/leagueRift/releases/latest) 下载最新版安装程序：

1. 下载 `LeagueRift_1.2.2_x64-setup.exe`（约 12.6 MB，纯 Rust + React 轻量打包，后续版本可直接在应用内一键自动远程更新）。
2. 可选：对照同页 `SHA256SUMS.txt` 校验文件完整性：
   ```powershell
   Get-FileHash .\LeagueRift_1.2.2_x64-setup.exe -Algorithm SHA256
   ```
3. 双击安装运行；由于当前未购买商业 Authenticode 代码签名证书，Windows SmartScreen 首次运行时可能会弹出提示，点击「更多信息 → 仍要运行」即可。

### 方式二：通过 GitHub Actions 云端自行构建 `.exe`

本仓库已内置完整的 Windows 自动化构建流水线 [`.github/workflows/build-windows.yml`](.github/workflows/build-windows.yml)：

- **自动发版**：推送任意 `v*` 标签（如 `v1.2.1`）后，GitHub Actions 会在 `windows-latest` Runner 上自动执行 `npm ci → check → lint → desktop:build`，生成 NSIS 安装包与 `SHA256SUMS.txt` 并发布至 GitHub Releases。
- **手动触发**：你也可以 Fork 本仓库后，在 **Actions → Build Windows Installer (.exe) → Run workflow** 中一键触发云端编译，无需本机配置 Rust 环境即可直接下载 Artifact 中的 `.exe` 安装包。

---

## 第一次打开，先试试这四件事

1. **接入英雄联盟客户端，查看「概览」与「成就殿堂」**
   启动英雄联盟客户端（或直接在 LeagueRift 启动页拉起 WeGame / TCLS / Riot Client），应用会自动连接本机 LCU 与 SGP，呈现段位走势、近 20 场分路表现、常用英雄与头像下方的铝箔成就宝石；点击成就卡片右上角 **「扩展 ↗」** 即可浏览全部 7 阶全息宝石并自定义佩戴称号。

2. **打开「对局 → OPGG 助手」，随时查榜配装**
   即使不在选人阶段，也可以在 OP.GG 英雄榜中按位置、段位、地区与版本查询 T1 强势英雄；进入选人后自动跟随当前所选英雄，一键写入推荐符文页、召唤师技能与装备方案。

3. **进入「战绩」，复盘对局或跨区查人**
   点击任意战绩行展开十人详细数据、打野前 14 分钟路线偏好与时间线，或点击右上角分析图标体验十人「模拟对局分析」；切换到 **「搜索玩家」** 页签可按大区（含联盟一至五区合区映射）精确搜索 Riot ID / PUUID，并在左侧随时筛选本机好友或发起观战。

4. **探索「BP 模拟」与「工具栏」**
   体验 5v5 标准征召 / 全局 BP（Fearless Draft）演练，或在工具栏按需启用 Rust 原生**对局自动化**（自动接受、自动预选/禁选，默认全部关闭）、维护本机 SQLite **玩家标记库**、配置 **BYOK AI 教练**，或开启 **本机 MCP 服务** 接入 Claude Desktop / Cursor 等外部 AI 客户端。

---

## 核心功能一览

| 模块 | 核心能力 |
| :--- | :--- |
| **📊 概览仪表盘** | 召唤师身份分析、单双排 / 灵活组排段位卡与历史趋势抽屉、近 20 场分路表现、常用英雄徽章收藏 |
| **💎 裂谷成就系统** | 7 阶无边框 Rex 铝箔全息宝石（青铜 → 王阶）、头像正下方悬垂挂载、本机战绩与小本本自动结算、勋章与称号佩戴 |
| **⚔️ 实时对局分析** | 自动感知大厅 / 选人 / 加载 / 游戏中阶段；十人并发预取与窗口缓存、开黑小队识别、历史相遇提醒、智能评分与标签 |
| **📘 OP.GG 工作台** | 离局实时英雄梯度榜 + 选人自动跟随；覆盖经典排位 / 大乱斗 / 斗魂竞技场；一键写入符文、召唤师技能与推荐出装 |
| **📜 深度战绩与回放** | 全模式分页筛选、红蓝方胜率环、十人完整数据表、Akari 风格技能/符文悬浮提示、前 14 分钟打野路线分析、本机回放播放 |
| **🔍 跨区搜索与好友** | 双栏搜索工作区、国服合区双向映射、多候选分批返回与取消、近期访问持久置顶（20 条）、本机好友筛选与快捷观战 |
| **🎯 单人 BP 模拟** | 支持常规征召与全局 BP（Fearless Draft）单人阵容演练，覆盖 BO1 / BO3 / BO5、步骤撤销与自定义房间同步 |
| **⚡ 对局自动化** | Rust 原生监听 LCU 事件（最小化到托盘仍可用）；支持自动接受、自动预选/禁选、延迟配置、自动跳过自定义房与一键暂停 |
| **🏷 玩家标记管理** | 基于本机 SQLite 的玩家备注与标签库，后续对局再次相遇自动浮现高亮提醒 |
| **🧠 AI 教练（BYOK）** | 自带 API Key 连接任意 OpenAI 兼容接口（OpenAI / DeepSeek / 本地 Ollama 等），生成结构化赛后复盘与实时对局提示 |
| **🔌 本机 MCP 服务** | 内建标准 Model Context Protocol 本地服务（默认关闭，仅监听 `127.0.0.1` + 独立令牌），让外部 AI 安全读取本机战绩与对局 |
| **🎨 隐私与缓存治理** | 一键隐藏本机账号身份（适合录屏与直播）、游戏静态素材磁盘缓存管理、应用偏好导入导出备份 |

---

## 本地运行与隐私边界

LeagueRift 坚持 **纯本地、零强登录、隐私最小化** 设计：

- **纯 Rust 原生本机桥接**：基于 Tauri 2 + Rust 原生实现，无需后台常驻 Node.js 服务进程，安装包仅 ~12.5 MB，内存占用低。
- **不收集账号凭据**：LCU 端口与本地令牌仅在本机进程内存中与英雄联盟客户端通信，绝不上传至任何第三方服务器。
- **本地持久化存储**：遭遇记录、玩家标记、成就佩戴配置、战绩详情与静态素材缓存全部保存在本机应用数据目录，可在设置中随时一键清理。
- **可选能力严格隔离**：对局自动化默认全部关闭；AI 教练采用 BYOK 模式直连用户自行配置的模型接口；本机 MCP 服务默认关闭且强制独立 Bearer 令牌鉴权。

---

## 常见问题

<details>
<summary><b>1. 安装或运行时 Windows 提示「已保护你的电脑」（SmartScreen）怎么办？</b></summary>

本开源项目目前未购买商业 Authenticode 代码签名证书，Windows Defender SmartScreen 对新发布的未签名 `.exe` 会给出常规提示。你可以核对 Release 页的 `SHA256SUMS.txt`、检查公开的 GitHub Actions 构建记录，或按下方步骤自行从源码编译；确认无误后点击「更多信息 → 仍要运行」即可。
</details>

<details>
<summary><b>2. 启动后没有自动识别到英雄联盟客户端？</b></summary>

请确认英雄联盟客户端已完成登录并进入大厅界面；若以管理员权限运行了 WeGame / 英雄联盟客户端，请同样以管理员权限运行 LeagueRift，或在概览页点击「重新检测连接」。
</details>

<details>
<summary><b>3. 为什么打开「战绩」或「对局」时部分跨区玩家看不到历史战绩？</b></summary>

国服跨区战绩依赖本机客户端的 SGP 鉴权令牌，且受限于目标玩家的隐私生涯设置或官方接口限频；若目标账号开启了生涯隐藏或跨区暂不可达，界面会明确标注状态而不会展示错误或伪造数据。
</details>

<details>
<summary><b>4. 如何关闭到系统托盘或彻底退出？</b></summary>

点击窗口右上角关闭按钮时，可在弹窗中选择「最小化到托盘」或「直接退出」，并随时在「设置 → 通用」中调整默认关闭策略。
</details>

---

## 本地开发与构建

### 环境要求

- **操作系统**：Windows 10 / 11（x64）
- **Node.js**：20.x 或更高版本（推荐 22 LTS）
- **Rust**：Stable 工具链（`x86_64-pc-windows-msvc`）+ Visual Studio 2022 C++ Build Tools
- **WebView2**：Windows 11 默认内置（Windows 10 需安装 Microsoft Edge WebView2 Runtime）

### 安装与开发运行

```powershell
# 克隆仓库
git clone https://github.com/dyh912/leagueRift.git
cd leagueRift

# 安装依赖
npm install

# 仅启动前端开发预览（浏览器模式）
npm run dev

# 启动完整 Tauri Windows 桌面端（开发模式，直连本机 LCU）
npm run desktop:dev
```

### 校验与生产打包

```powershell
# TypeScript 类型检查与 ESLint 规范检查
npm run check
npm run lint

# 构建前端生产产物
npm run build

# 构建 Windows x64 NSIS 桌面安装包 (.exe)
npm run desktop:build
```

打包完成后，安装程序输出在 `apps/desktop/src-tauri/target/release/bundle/nsis/LeagueRift_<version>_x64-setup.exe`。

---

## 技术架构

```text
leagueRift/
├── .github/
│   ├── workflows/build-windows.yml  # GitHub Actions Windows x64 EXE 自动构建与 Release 发布
│   └── ISSUE_TEMPLATE/              # Bug 反馈与功能建议模板
├── apps/
│   ├── client/                      # React 19 + TypeScript + Vite 7 模块化前端界面
│   └── desktop/                     # Tauri 2 + Rust 桌面壳层、LCU/SGP/OP.GG 桥接、自动化、MCP 与 AI 教练
├── packages/
│   ├── domain/                      # 共享领域模型（成就体系、单人 BP 模拟规则引擎）
│   └── game-bridge/                 # 本机游戏客户端桥接接口与跨区搜索契约
└── assets/                          # Logo 与实机高清界面截图
```

- **前端层**：React 19 · TypeScript 5.9 · Vite 7 · 独立模块化 CSS 与统一 `UiSelect` 交互规范
- **桌面核心**：Tauri 2 · Rust 2024 · Tokio · Reqwest · Rusqlite · Windows Native API
- **客户端协议**：本地 LCU WebSocket / HTTPS · SGP 战绩与跨区检索 · OP.GG 实时梯度/出装 API · CommunityDragon / DataDragon 本地磁盘缓存

---

## 免责声明与开源协议

- LeagueRift 未获得 Riot Games 的官方认可，也不代表 Riot Games 或任何参与制作或管理《英雄联盟》的官方人员的观点或意见。《英雄联盟》及 Riot Games 为 Riot Games, Inc. 的商标或注册商标。
- 本项目基于 [MIT License](LICENSE) 开源发布，欢迎 Star、Fork、反馈建议或提交 Pull Request（详见 [贡献指南](CONTRIBUTING.md) 与 [安全策略](SECURITY.md)）。

<div align="center">
  <sub>Made with ❤️ for League of Legends players · <a href="LICENSE">MIT License</a></sub>
</div>
