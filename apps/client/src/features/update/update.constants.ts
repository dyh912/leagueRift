export const LEAGUERIFT_UPDATE_TARGET = "windows-x86_64";
export const LEAGUERIFT_UPDATE_ARCH = "x86_64";
export const UPDATE_ARTIFACT_EXTENSIONS = [".nsis.zip", ".exe"] as const;
export const AUTO_CHECK_DELAY_MS = 8_000;
export const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const UPDATE_REQUEST_TIMEOUT_MS = 15_000;

export function isSupportedWindowsUpdateArtifact(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && !url.hash
      && UPDATE_ARTIFACT_EXTENSIONS.some((extension) => url.pathname.toLowerCase().endsWith(extension));
  } catch { return false; }
}
