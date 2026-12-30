# 贡献指南 · Contributing to LeagueRift

感谢你关注并参与 **LeagueRift** 开源项目！无论是反馈问题、改进界面体验、优化 LCU / SGP 本机桥接，还是完善文档，我们都非常欢迎。

## 本地开发环境

在开始开发前，请确认本机已安装：

- **Windows 10 / 11 (x64)**
- **Node.js 20+** 与 npm
- **Rust 工具链**（`rustup` + `stable-x86_64-pc-windows-msvc`）
- **Visual Studio 2022 Build Tools**（勾选「使用 C++ 的桌面开发」）
- **WebView2 Runtime**（Windows 11 默认内置）

### 启动项目

```powershell
# 1. 安装前端与工作区依赖
npm install

# 2. 启动 Tauri 桌面开发模式（自动拉起 Vite 前端热更新）
npm run desktop:dev
```

## 项目目录说明

```text
leagueRift/
├── apps/
│   ├── client/          # React 19 + TypeScript + Vite 前端界面
│   └── desktop/         # Tauri 2 + Rust 原生桌面壳层与 LCU / SGP / MCP / AI 教练引擎
├── packages/
│   ├── domain/          # 共享领域模型与单人 BP 规则引擎
│   └── game-bridge/     # 本机客户端桥接契约与数据类型定义
└── assets/              # README 图标与展示资源
```

## 提交 Pull Request 规范

1. **Fork 本仓库**，从 `main` 拉取清晰命名的特性分支（例如 `feat/match-filter` 或 `fix/lcu-reconnect`）。
2. **保持改动聚焦**：一次 PR 只解决一个明确问题或实现一项完整功能，避免混入无关格式化改动。
3. **代码与边界约束**：
   - 本仓库定位为纯本机开源桌面助手，**不引入**需要强制登录、云端账号依赖或上传用户隐私数据的逻辑。
   - 新增与修改的代码注释统一使用简体中文，保持模块职责清晰。
   - 严禁提交 `.env`、个人 API Key、LCU 凭据、抓包日志或任何私密密钥。
4. **提交前本地校验**：

```powershell
npm run check
npm run lint
npm run build
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
```

5. 推送分支并提交 PR，在描述中简述修改背景、改动点与本地自测情况。

## 反馈 Bug 与建议

- 遇到异常请先搜索已有 [Issues](https://github.com/dyh912/leagueRift/issues)，避免重复提交。
- 提交 Bug 时请尽量附上：Windows 版本、LeagueRift 版本、客户端区服、复现步骤与截图。
- 请勿在公开 Issue 中粘贴包含本机 LCU Token、SGP Token 或 AI API Key 的原始日志。
