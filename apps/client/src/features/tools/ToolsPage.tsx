import { AiCoachToolPanel } from "../ai-coach/AiCoachToolPanel";
import { AutomationToolPanel } from "../automation/AutomationToolPanel";
import { McpBridgeToolPanel } from "../mcp-bridge/McpBridgeToolPanel";
import { SavedPlayersManagerPanel } from "../saved-players/SavedPlayersManagerPanel";
import "./ToolsPage.css";

export function ToolsPage({ onNotice }: { onNotice: (message: string) => void }) {
  return <section className="tools-page" aria-labelledby="tools-page-title">
    <header className="tools-page-header">
      <div>
        <span className="tools-page-eyebrow">LEAGUERIFT TOOLS</span>
        <h1 id="tools-page-title">工具</h1>
        <p>对局自动化、玩家标记管理、本机 MCP 与 AI 教练。</p>
      </div>
      <span className="tools-page-count">4 个工具</span>
    </header>

    <div className="tools-page-grid">
      <article className="tools-page-card" aria-label="对局自动化">
        <div className="tools-page-card-icon" aria-hidden="true">⚡</div>
        <div className="tools-page-card-main"><AutomationToolPanel onNotice={onNotice}/></div>
      </article>
      <article className="tools-page-card" aria-label="玩家标记管理">
        <div className="tools-page-card-icon" aria-hidden="true">🏷</div>
        <div className="tools-page-card-main"><SavedPlayersManagerPanel onNotice={onNotice}/></div>
      </article>
      <article className="tools-page-card" aria-label="本机 LCU / SGP MCP 服务">
        <div className="tools-page-card-icon" aria-hidden="true">🔌</div>
        <div className="tools-page-card-main"><McpBridgeToolPanel onNotice={onNotice}/></div>
      </article>
      <article className="tools-page-card" aria-label="AI 赛后复盘与实时语音教练">
        <div className="tools-page-card-icon" aria-hidden="true">🧠</div>
        <div className="tools-page-card-main"><AiCoachToolPanel onNotice={onNotice}/></div>
      </article>
    </div>
  </section>;
}
