export interface DiagnosticsRequestMetric {
  source: "bridge" | "lcu" | "sgp";
  category: string;
  durationMs: number;
  success: boolean;
  status?: number;
  cacheHit: boolean;
  deduped: boolean;
  payloadBytes?: number;
  at: number;
}

const samples: DiagnosticsRequestMetric[] = [];

/** 按固定前缀分类统计；绝不保留完整 URL、ID、请求体或凭据。 */
export function bridgeRequestCategory(key: string): string {
  if (key.startsWith("match-history:") || key.startsWith("friend-history:") || key.startsWith("current-game-summary")) return "bridge.summary";
  if (key.startsWith("match-core:")) return "bridge.details";
  if (key.startsWith("match-timeline:")) return "bridge.timeline";
  if (key.startsWith("opgg-")) return "opgg.hero";
  if (key.startsWith("wegame-")) return "wegame.session";
  return "bridge.other";
}

export function recordBridgeRequest(key: string, durationMs: number, success: boolean, cacheHit = false): void {
  samples.push({ source: "bridge", category: bridgeRequestCategory(key), durationMs, success, cacheHit, deduped: false, at: Date.now() });
  if (samples.length > 256) samples.shift();
}

export function getBridgeRequestMetrics(): DiagnosticsRequestMetric[] {
  return samples.slice();
}
