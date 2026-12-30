import type { MatchDetail } from "@leaguerift/game-bridge";

type Json = Record<string, unknown>;

export type TimelineMapInfo = {
  src: string;
  label: string;
  className: string;
  coordinateMax: number;
};

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function number(value: unknown): number {
  if (value === "" || value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function timelineMapInfo(detail: MatchDetail): TimelineMapInfo | undefined {
  const game = object(detail.game);
  const mapId = number(game.mapId);
  const queueId = number(game.queueId) || number(game.gameQueueConfigId);
  const gameMode = text(game.gameMode).toUpperCase();

  if (gameMode === "CHERRY" || mapId === 30) return undefined;
  if (queueId === 2400 || gameMode === "KIWI" || gameMode === "ARAM" || mapId === 12) {
    return {
      src: "/akari-jungle/maps/howling-abyss-mapId-12.png",
      label: "海克斯大乱斗地图",
      className: "timeline-map-howling-abyss",
      coordinateMax: 15000,
    };
  }
  if (mapId === 11 || gameMode === "CLASSIC") {
    return {
      src: "/akari-jungle/maps/summoners-rift-mapId-11.png",
      label: "召唤师峡谷地图",
      className: "timeline-map-summoners-rift",
      coordinateMax: 15000,
    };
  }

  return undefined;
}

export function timelineMapPoint(value: unknown, mapInfo: TimelineMapInfo): { left: string; top: string } | undefined {
  const container = object(value);
  const nestedPosition = object(container.position);
  const position = Object.keys(nestedPosition).length ? nestedPosition : container;
  const x = number(position.x);
  const y = number(position.y);
  if (!x && !y) return undefined;
  const clamp = (nextValue: number) => Math.min(96, Math.max(4, nextValue));
  return {
    left: `${clamp(x / mapInfo.coordinateMax * 100)}%`,
    top: `${clamp(100 - y / mapInfo.coordinateMax * 100)}%`,
  };
}
