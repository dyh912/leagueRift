import { useEffect, useRef, useState, type MouseEvent } from "react";
import { navigationItems, type AppPage } from "../app/navigation";
import { profileIcon } from "../game-data";
import { LeagueRiftIcon } from "../ui/LeagueRiftIcon";

export function AppSidebar({
  page,
  leagueConnected,
  maskIdentity = false,
  accountName,
  accountTagLine,
  accountProfileIconId,
  clientPhase,
  onNavigate,
  onOpenSettings,
  onConnect,
  onRestartLeagueUx,
  onDisconnectLeague,
}: {
  page: AppPage;
  leagueConnected: boolean;
  maskIdentity?: boolean;
  accountName?: string;
  accountTagLine?: string;
  accountProfileIconId?: number;
  clientPhase: string;
  onNavigate: (page: AppPage) => void;
  onOpenSettings: () => void;
  onConnect: () => void;
  onRestartLeagueUx: () => void;
  onDisconnectLeague: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const riotId = accountName ? `${accountName}${accountTagLine ? `#${accountTagLine}` : ""}` : "未连接英雄联盟客户端";

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  function openAccountMenu(event: MouseEvent) {
    event.preventDefault();
    setMenuOpen(true);
  }

  function runMenuAction(action: () => void) {
    setMenuOpen(false);
    action();
  }

  return <aside className="sidebar">
    <div className="brand">
      <span className="brand-mark"><img src="/leaguerift-icon.png" alt=""/></span>
      <div><strong>LeagueRift</strong></div>
    </div>
    <nav className="nav-list" aria-label="功能导航">
      {navigationItems.map((item) => {
        const locked = Boolean(item.requiresLeague && !leagueConnected);
        return <button
          type="button"
          key={item.id}
          className={`nav-item ${page === item.id ? "active" : ""}`}
          disabled={locked}
          aria-disabled={locked}
          onClick={() => {
            if (!locked) onNavigate(item.id);
          }}
          title={locked ? "请先登录并接入英雄联盟客户端" : item.description}
          style={locked ? { opacity: .48, cursor: "not-allowed" } : undefined}
        >
          <span className="nav-icon"><LeagueRiftIcon name={item.icon} /></span>
          <span>{item.label}</span>
          {locked && <i className="nav-status-dot"/>}
        </button>;
      })}
    </nav>
    <div className="sidebar-bottom">
      <button
        type="button"
        className="nav-item sidebar-settings-button"
        onClick={onOpenSettings}
        title="打开应用设置"
      >
        <span className="nav-icon"><LeagueRiftIcon name="settings" /></span>
        <span>设置</span>
      </button>
      <div className="client-account-card" ref={menuRef}>
        <button
          type="button"
          className={`client-account-button ${leagueConnected ? "online" : ""}`}
          onClick={onConnect}
          onContextMenu={openAccountMenu}
          title="左键连接 / 刷新，右键打开账号操作"
        >
          <span className="client-account-avatar">
            {accountProfileIconId && !maskIdentity
              ? <img src={profileIcon(accountProfileIconId)} alt="英雄联盟头像"/>
              : <span>{maskIdentity ? "L" : accountName?.slice(0, 1).toUpperCase() || "L"}</span>}
            <i className={`status-dot ${leagueConnected ? "online" : ""}`}/>
          </span>
          <span className="client-account-copy">
            <strong>{maskIdentity ? "我的账号" : riotId}</strong>
            <span>{maskIdentity ? "已隐藏" : "本机模式"} · {clientPhaseText(clientPhase)}</span>
          </span>
        </button>
        {menuOpen && <div className="client-account-menu">
          <button type="button" onClick={() => runMenuAction(onRestartLeagueUx)}>重启 UX</button>
          <button type="button" onClick={() => runMenuAction(onDisconnectLeague)}>断开</button>
        </div>}
      </div>
    </div>
  </aside>;
}

function clientPhaseText(phase: string) {
  return {
    unavailable: "不可用",
    offline: "客户端未启动",
    launching: "客户端启动中",
    authenticating: "客户端登录中",
    ready: "客户端在线",
    "champ-select": "英雄选择",
    "game-start": "游戏加载中",
    "in-game": "游戏中",
  }[phase] ?? phase;
}
