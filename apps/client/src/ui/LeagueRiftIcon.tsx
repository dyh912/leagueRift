export type LeagueRiftIconName =
  | "overview"
  | "ongoing"
  | "matches"
  | "tournaments"
  | "voice"
  | "tools"
  | "shop"
  | "settings"
  | "basic"
  | "feature-center"
  | "ongoing-game"
  | "match-history"
  | "tournament"
  | "voice-chat"
  | "window-floating"
  | "window-minimize"
  | "window-maximize"
  | "window-restore"
  | "window-close"
  | "data-network"
  | "storage-cache"
  | "privacy-security"
  | "advanced-debug"
  | "about";

export function LeagueRiftIcon({ name, size = 18, strokeWidth = 1.7 }: {
  name: LeagueRiftIconName;
  size?: number;
  strokeWidth?: number;
}) {
  return <svg
    aria-hidden="true"
    focusable="false"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ display: "block", flex: "0 0 auto" }}
  >
    {iconPaths(name)}
  </svg>;
}

function iconPaths(name: LeagueRiftIconName) {
  switch (name) {
    case "overview":
      return <>
        <path d="m4.25 10.5 7.75-6.25 7.75 6.25v7.9a1.6 1.6 0 0 1-1.6 1.6H5.85a1.6 1.6 0 0 1-1.6-1.6z" />
        <path d="M9.25 20v-5.2h5.5V20" />
      </>;
    case "ongoing":
    case "ongoing-game":
      return <>
        <path d="m5.25 5.25 13.5 13.5M18.75 5.25 5.25 18.75" />
        <path d="m5.25 5.25 3.2.45m-3.2-.45.45 3.2m13.05-3.2-3.2.45m3.2-.45-.45 3.2m-13.05 13.05.45-3.2m-.45 3.2 3.2-.45m10.05.45-.45-3.2m.45 3.2-3.2-.45" />
      </>;
    case "matches":
    case "match-history":
      return <>
        <path d="M4.5 19.25h15" />
        <path d="M6.25 19V10.5M12 19V5M17.75 19v-6.25" />
      </>;
    case "tournaments":
    case "tournament":
      return <>
        <path d="M8 4.25h8v4.4a4 4 0 0 1-8 0z" />
        <path d="M8 6H5.25v1.5A3.25 3.25 0 0 0 8.5 10.75M16 6h2.75v1.5a3.25 3.25 0 0 1-3.25 3.25M12 12.75v4.25M8.5 19.75h7M9.5 17h5" />
      </>;
    case "voice":
    case "voice-chat":
      return <>
        <path d="M9 5.75a3 3 0 0 1 6 0v4.75a3 3 0 0 1-6 0z" />
        <path d="M6.5 10.5a5.5 5.5 0 0 0 11 0M12 16v3.25M9 19.25h6" />
      </>;
    case "tools":
      return <>
        <path d="M14.7 5.2a4.4 4.4 0 0 0-5.6 5.6l-4.2 4.2a2 2 0 1 0 2.8 2.8l4.2-4.2a4.4 4.4 0 0 0 5.6-5.6l-2.6 2.6-2.8-.7-.7-2.8z" />
      </>;
    case "shop":
      return <>
        <path d="M5.5 9.25h13l-1.1 9.5a1.5 1.5 0 0 1-1.5 1.25H8.1a1.5 1.5 0 0 1-1.5-1.25z" />
        <path d="M9 9.25V7.5a3 3 0 0 1 6 0v1.75" />
      </>;
    case "settings":
      return <>
        <circle cx="12" cy="12" r="3.75" />
        <path d="M12 3.75v1.8m0 12.9v1.8M3.75 12h1.8m12.9 0h1.8M6.17 6.17l1.27 1.27m9.12 9.12 1.27 1.27m0-10.39-1.27 1.27M7.44 16.56l-1.27 1.27" />
      </>;
    case "basic":
      return <>
        <path d="M4.25 7h15.5M4.25 12h15.5M4.25 17h15.5" />
        <circle cx="9" cy="7" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="11" cy="17" r="1.5" fill="currentColor" stroke="none" />
      </>;
    case "feature-center":
      return <>
        <rect x="4.5" y="4.5" width="6" height="6" rx="1" />
        <rect x="13.5" y="4.5" width="6" height="6" rx="1" />
        <rect x="4.5" y="13.5" width="6" height="6" rx="1" />
        <rect x="13.5" y="13.5" width="6" height="6" rx="1" />
      </>;
    case "window-floating":
      return <>
        <rect x="4" y="6" width="12" height="12" rx="1.75" />
        <path d="M8 6V4.75A1.75 1.75 0 0 1 9.75 3h8.5A1.75 1.75 0 0 1 20 4.75v8.5A1.75 1.75 0 0 1 18.25 15H16" />
        <path d="M7 9h6" />
      </>;
    case "window-minimize":
      return <path d="M5 17.25h14" />;
    case "window-maximize":
      return <rect x="5" y="5" width="14" height="14" rx="1.25" />;
    case "window-restore":
      return <>
        <path d="M8 8h11v11H8z" />
        <path d="M16 8V5H5v11h3" />
      </>;
    case "window-close":
      return <path d="m6 6 12 12M18 6 6 18" />;
    case "data-network":
      return <>
        <path d="m7.25 7.5 9.5 3.25M7.25 16.5l9.5-3.25" />
        <circle cx="5.25" cy="7" r="2.25" />
        <circle cx="18.75" cy="12" r="2.25" />
        <circle cx="5.25" cy="17" r="2.25" />
      </>;
    case "storage-cache":
      return <>
        <ellipse cx="12" cy="5.75" rx="6.75" ry="2.5" />
        <path d="M5.25 5.75v6.25c0 1.38 3.02 2.5 6.75 2.5s6.75-1.12 6.75-2.5V5.75M5.25 12v6.25c0 1.38 3.02 2.5 6.75 2.5s6.75-1.12 6.75-2.5V12" />
      </>;
    case "privacy-security":
      return <>
        <path d="M12 3.75 19 6.5v5.1c0 4.25-2.85 7.25-7 8.65-4.15-1.4-7-4.4-7-8.65V6.5z" />
        <path d="M9.5 11.75h5M10.25 11.75v-1a1.75 1.75 0 0 1 3.5 0v1M10.25 11.75v2.5h3.5v-2.5" />
      </>;
    case "advanced-debug":
      return <>
        <rect x="4" y="5" width="16" height="14" rx="2" />
        <path d="m8 9 2.5 2L8 13M13 13h3" />
      </>;
    case "about":
      return <>
        <circle cx="12" cy="12" r="8.25" />
        <path d="M12 10.75v5M12 7.75v.5" />
      </>;
  }
}
