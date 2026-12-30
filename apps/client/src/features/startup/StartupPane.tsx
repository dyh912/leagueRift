import { useState } from "react";
import type {
  ClientInstallation,
  ClientInstallationKind,
  GameClientState,
} from "@leaguerift/game-bridge";
import packageJson from "../../../package.json";
import "./StartupPane.css";

const launchKinds: ClientInstallationKind[] = ["tcls", "wegame", "riot"];
const fallbackInstallations: Record<ClientInstallationKind, ClientInstallation> = {
  tcls: { kind: "tcls", name: "TCLS 客户端", available: false },
  wegame: { kind: "wegame", name: "WeGame", available: false },
  riot: { kind: "riot", name: "Riot Client", available: false },
};

const launcherIcons: Record<ClientInstallationKind, string> = {
  tcls: "/launcher-icons/league.png",
  wegame: "/launcher-icons/wegame.png",
  riot: "/launcher-icons/riotclient.png",
};

type LaunchStatus = "launching" | "sent" | "failed";

interface LaunchFeedback {
  kind: ClientInstallationKind;
  status: LaunchStatus;
  message: string;
}

export function StartupPane({
  client,
  desktop,
  error,
  onLaunch,
}: {
  client: GameClientState;
  desktop: boolean;
  error?: string;
  onLaunch: (kind: ClientInstallationKind) => Promise<boolean> | boolean;
}) {
  const [launchFeedback, setLaunchFeedback] = useState<LaunchFeedback | null>(null);
  const installations = new Map(
    (client.installations ?? []).map((item) => [item.kind, item]),
  );
  const launchEntries = launchKinds.map((kind) => installations.get(kind) ?? fallbackInstallations[kind]);
  const launcherStatus = (entry: ClientInstallation) => {
    if (entry.path) return entry.path;
    if (!desktop) return "桌面端检测路径";
    return "未检测到路径";
  };
  const isLaunching = launchFeedback?.status === "launching";
  const handleLaunch = async (entry: ClientInstallation) => {
    if (!desktop || !entry.available || isLaunching) return;
    setLaunchFeedback({ kind: entry.kind, status: "launching", message: `正在启动 ${entry.name}` });
    let ok = false;
    try {
      ok = await Promise.resolve(onLaunch(entry.kind));
    } catch {
      ok = false;
    }
    if (ok) {
      setLaunchFeedback({ kind: entry.kind, status: "sent", message: `${entry.name} 启动命令已发送` });
      window.setTimeout(() => {
        setLaunchFeedback((current) => (
          current?.kind === entry.kind && current.status === "sent" ? null : current
        ));
      }, 3600);
      return;
    }
    setLaunchFeedback({ kind: entry.kind, status: "failed", message: `${entry.name} 启动失败，请检查路径或权限` });
  };

  return <section className="league-startup-pane" aria-label="LeagueRift 启动面板">
    <div className="league-startup-center">
      <div className="league-startup-logo">
        <img src="/leaguerift-icon.png" alt="LeagueRift"/>
      </div>
      <strong>LeagueRift</strong>
      <span>v{packageJson.version}</span>
      {error && <small className="league-startup-error">{error}</small>}
      {launchFeedback && <small className={`league-startup-launch-message ${launchFeedback.status}`}>
        {launchFeedback.message}
      </small>}

      <div className="league-startup-launchers">
        {launchEntries.map((entry) => {
          const disabled = !desktop || !entry.available || isLaunching;
          const activeLaunch = launchFeedback?.kind === entry.kind ? launchFeedback.status : undefined;
          const pathText = launcherStatus(entry);
          return <button
            type="button"
            className={`league-startup-launcher ${entry.available ? "available" : "unavailable"}${activeLaunch ? ` ${activeLaunch}` : ""}`}
            disabled={disabled}
            onClick={() => void handleLaunch(entry)}
            title={entry.path ?? `${entry.name} ${pathText}`}
            aria-label={`${entry.name}：${pathText}`}
            aria-busy={activeLaunch === "launching" ? "true" : undefined}
            key={entry.kind}
          >
            <span className="league-startup-launcher-icon" aria-hidden="true">
              <img src={launcherIcons[entry.kind]} alt="" />
            </span>
            <span className="league-startup-launcher-copy">
              <strong>{entry.name}</strong>
              <small>{activeLaunch === "launching" ? "正在启动..." : pathText}</small>
            </span>
            <i aria-hidden="true">›</i>
          </button>;
        })}
      </div>
    </div>
  </section>;
}
